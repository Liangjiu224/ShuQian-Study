import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StageTransitionSignal, TransitionStage } from '../components/PageTransitionPane';
import { SpringPillBg } from '../components/SpringPillBg';
import { useLongPressCardSort } from '../components/useLongPressCardSort';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  FileCode2,
  FileDown,
  FileImage,
  FileText,
  GitBranch,
  Globe,
  Loader2,
  MoreHorizontal,
  Network,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  Volume2,
  X,
  Zap,
} from '../components/ShuQianIcons';
import { AutoGrowComposer } from '../components/AutoGrowComposer';
import { AutoGrowField } from '../components/AutoGrowField';
import { KnowledgeMapModal } from '../components/KnowledgeMapModal';
import { LearningPlanGraph } from '../components/LearningPlanGraph';
import { MemoryRecallPill } from '../components/MemoryRecallPill';
import { QuickHintsBar } from '../components/QuickHintsBar';
import { MathInline, RichBlock, type RichBlockProps } from '../components/RichBlock';
import { SelectionToolbar, type SelectionMenuState } from '../components/SelectionToolbar';
import { SideBranchDrawer } from '../components/SideBranchDrawer';
import { SmoothAccordion, SmoothCollapse } from '../components/SmoothCollapse';
import { AnimatedPresenceState, useAnimatedPresence } from '../components/useAnimatedPresence';
import { TurnActionBar } from '../components/TurnActionBar';
import { TurnCheckGroup } from '../components/TurnCheckGroup';
import { VerifyModal } from '../components/VerifyModal';
import { VoiceOnboardingCard } from '../components/VoiceOnboardingCard';
import { completeChatOnce, streamChatCompletion, type ChatMessage } from '../core/ai/client';
import { extractJsonObject, parseTeachingOutput } from '../core/ai/jsonl-parser';
import {
  exportExploreEntryToMarkdown,
  extractTurnPlainText,
  sanitizeFileName,
} from '../core/export/markdown-export';
import { getDict } from '../core/i18n/translations';
import { isMobileNative } from '../core/platform';
import { triggerFileDownload } from '../core/store/backup';
import { extractMaterialContent } from '../core/ingest/extractor';
import { createId } from '../core/ingest/queue';
import { fetchWebArticle } from '../core/ingest/url-reader';
import { useBackLayer } from '../core/navigation/back-stack';
import { createInitialReviewSchedule } from '../core/pedagogy/mastery';
import {
  buildMemoryContextWithRecall,
  deriveLocalHandoffNote,
  distillTurnMemoriesWithAi,
  extractLocalMemorySignals,
  safeTruncateWithMath,
} from '../core/pedagogy/memory';
import {
  buildConceptExtensionsPrompt, buildExploreCoPlanPrompt, buildExploreConceptPrompt,
  buildExploreLessonTeachPrompt, buildExploreRoadmapGenPrompt, buildSideBranchPrompt,
  computeCoPlanProgress,
} from '../core/pedagogy/prompts';
import {
  computeSmartEntryScrollTop,
  resolveEffectiveTeachingDepth,
  shouldScrollToBottomOnEntry,
  sortTasksByPinnedAndRecent,
} from '../core/pedagogy/scroll-policy';
import {
  extractCleanSelectionData,
  getLangDisplayName,
  inferStudyContextLang,
  isForeignLanguageStudy,
  normalizeSpeechSettings,
  speechController,
  useSpeechState,
} from '../core/speech/tts';
import { useStore } from '../core/store/store';
import { computePageTransitionTiming, normalizeAppearance } from '../core/theme/themes';
import type {
  CheckBlock,
  ConceptExtension, ConceptNode, ExplorationMode, ExplorationTopic, ForeignTargetLang,
  HintsBlock, MemoryRecallSummary, ProviderConfig,
  RoadmapLesson, RoadmapStage, SideBranch, TeachingTurn,
} from '../core/types';

export interface ExplorePageProps {
  initialTopicId?: string | null;
  initialMode?: ExplorationMode;
  initialLessonId?: string;
  initialGoal?: string;
  onOpenSettings: () => void;
  onOpenModels?: () => void;
  onOpenConceptCard?: (term?: string) => void;
  onActiveTopicChange?: (active: boolean) => void;
  closeTopicSignal?: number;
}

const EXAMPLE_NOTE_CHIPS = [
  '完全零基础，先从基础语法与结构逐行带我读懂',
  '我想彻底弄懂这段代码并学会自己写出来',
  '帮我提炼这份案例背后的核心概念与方法',
  '我有一定基础，重点拆解其中的难点与设计思路',
];

const EXAMPLE_ACCEPT_TYPES =
  'image/*,.pdf,.docx,.txt,.md,.java,.py,.js,.ts,.tsx,.jsx,.c,.cpp,.h,.cs,.go,.rs,.html,.css,.sql,.json';

function inferExampleTitle(titleInput: string, sourceName: string, content: string): string {
  if (titleInput.trim()) return titleInput.trim();
  if (sourceName) {
    const base = sourceName.replace(/\.[^.]+$/, '').trim();
    if (base && base !== '粘贴实例') return `从「${base}」实例入手学`;
  }
  const firstLine = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length >= 4);
  if (firstLine) {
    const compact = firstLine.replace(/[{};()]/g, ' ').replace(/\s+/g, ' ').trim();
    return `实例研学：${compact.slice(0, 22)}${compact.length > 22 ? '…' : ''}`;
  }
  return '从真实实例入手学习';
}

const inspirations = ['GDScript 语法入门', '稻草人谬误', '日语基础语法', '博弈论与囚徒困境'];
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
const stack: React.CSSProperties = { display: 'grid', gap: 12 };
const muted: React.CSSProperties = { color: 'var(--ink-2)', lineHeight: 1.65, margin: 0 };
const primary = 'wl-btn wl-btn-primary';
const soft = 'wl-btn wl-btn-soft wl-btn-sm';
const ghost = 'wl-btn wl-btn-ghost wl-btn-sm';

function canAsk(provider: ProviderConfig) {
  return Boolean(provider.apiKey.trim()) || /localhost|127\.0\.0\.1/.test(provider.baseUrl);
}

function newLesson(title: string, brief: string, dependsOn?: string[]): RoadmapLesson {
  return {
    id: createId('lesson'),
    title,
    brief,
    status: 'not_started',
    ...(dependsOn?.length ? { dependsOn } : {}),
    turns: [],
    branches: [],
  };
}

function newNode(title: string, prompt: string, parentId?: string): ConceptNode {
  return { id: createId('node'), title, prompt, parentId, createdAt: Date.now(), turns: [], branches: [], extensions: [] };
}

function mapById<T extends { id: string }>(items: T[], id: string, edit: (item: T) => T) {
  return items.map(item => item.id === id ? edit(item) : item);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
}

function field(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function readRoadmap(raw: string) {
  const data = extractJsonObject<Record<string, unknown> | null>(raw);
  const rawIdToRealId = new Map<string, string>();
  const pendingDeps: Array<{ lesson: RoadmapLesson; rawDeps: string[] }> = [];

  const stages: RoadmapStage[] = records(data?.stages).flatMap(stage => {
    const title = field(stage.title);
    const lessons = records(stage.lessons)
      .filter(item => field(item.title))
      .map(item => {
        const ls = newLesson(field(item.title), field(item.brief));
        const rawId = field(item.id);
        if (rawId) rawIdToRealId.set(rawId, ls.id);
        const rawDeps = Array.isArray(item.dependsOn)
          ? item.dependsOn.filter((d): d is string => typeof d === 'string' && Boolean(d.trim())).map(d => d.trim())
          : [];
        if (rawDeps.length) pendingDeps.push({ lesson: ls, rawDeps });
        return ls;
      });
    return title && lessons.length ? [{ id: createId('stage'), title, goal: field(stage.goal), lessons }] : [];
  });

  // Resolve LLM short node IDs ("n1", "n2") to generated lesson IDs
  for (const { lesson, rawDeps } of pendingDeps) {
    const resolved = rawDeps
      .map(dep => rawIdToRealId.get(dep) || dep)
      .filter(depId => depId !== lesson.id);
    if (resolved.length) lesson.dependsOn = Array.from(new Set(resolved));
  }

  if (!stages.length) throw new Error('这次的路线还缺少可打开的微课，请再拟一次。');
  return { stages, title: field(data?.title), domain: field(data?.domain), overview: field(data?.overview) };
}

// Keep studied lessons and personal additions accessible when a revised plan changes their order or title.
function retainLessons(generated: RoadmapStage[], previous: RoadmapStage[]) {
  const remaining = previous.flatMap(stage => stage.lessons);
  const idRemap = new Map<string, string>();
  const stages = generated.map(stage => ({
    ...stage,
    lessons: stage.lessons.map(lesson => {
      const index = remaining.findIndex(old => old.title === lesson.title);
      if (index < 0) return lesson;
      const [old] = remaining.splice(index, 1);
      idRemap.set(lesson.id, old.id);
      return {
        ...old,
        brief: lesson.brief || old.brief,
        dependsOn: lesson.dependsOn ?? old.dependsOn,
      };
    }),
  }));
  if (idRemap.size > 0) {
    for (const st of stages) {
      for (const ls of st.lessons) {
        if (ls.dependsOn?.length) {
          ls.dependsOn = ls.dependsOn.map(dep => idRemap.get(dep) || dep);
        }
      }
    }
  }
  const kept = new Set(remaining.map(lesson => lesson.id));
  for (const stage of previous) {
    const lessons = stage.lessons.filter(lesson => kept.has(lesson.id) &&
      (stage.id.startsWith('custom_') || lesson.status !== 'not_started' || lesson.turns.length || lesson.branches.length));
    if (lessons.length) stages.push({ ...stage, lessons });
  }
  return stages;
}

function nodeTree(nodes: ConceptNode[]) {
  const rows: { node: ConceptNode; depth: number }[] = [];
  const children = new Map<string | undefined, ConceptNode[]>();
  for (const node of nodes) {
    const siblings = children.get(node.parentId) ?? [];
    siblings.push(node);
    children.set(node.parentId, siblings);
  }
  const visited = new Set<string>();
  function visit(node: ConceptNode, depth: number) {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    rows.push({ node, depth });
    children.get(node.id)?.forEach(child => visit(child, depth + 1));
  }
  children.get(undefined)?.forEach(root => visit(root, 0));
  nodes.forEach(node => visit(node, 0));
  return rows;
}

function KeyHint({ onOpenSettings, local = false }: Pick<ExplorePageProps, 'onOpenSettings'> & { local?: boolean }) {
  return <div className="wl-card" style={{ ...row, padding: '12px 16px' }}>
    <span>{local ? '当前使用本地接口，可以直接开始。连接云端 AI 时，可在设置中填写 API Key。' : '填好 API Key，就可以开启舒芊自由探索了。'}</span>
    <button className={soft} onClick={onOpenSettings}>打开 API 设置</button>
  </div>;
}

function Lobby({
  initialMode,
  initialGoal,
  onOpen,
  onOpenSettings,
  onOpenModels,
  onOpenConceptCard,
}: {
  initialMode?: ExplorationMode;
  initialGoal?: string;
  onOpen: (id: string) => void;
  onOpenSettings: () => void;
  onOpenModels?: () => void;
  onOpenConceptCard?: (term?: string) => void;
}) {
  const {
    db,
    loaded,
    addExploration,
    deleteExploration,
    togglePinExploration,
    reorderExplorations,
    updateSettings,
  } = useStore();
  const sortedLobbyExplorations = React.useMemo(
    () => sortTasksByPinnedAndRecent(db.explorations),
    [db.explorations]
  );
  const lobbySort = useLongPressCardSort({
    items: sortedLobbyExplorations,
    onCommitOrder: (orderedIds, pinSync) => reorderExplorations(orderedIds, pinSync),
  });
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const isClean4A = effAppearance.uiLayoutStyle === 'clean4a';
  const hideInspirations = Boolean(effAppearance.hideExploreInspirations);
  const t = getDict(effAppearance.language);
  const [goal, setGoal] = useState(initialGoal || '');
  const [goalNote, setGoalNote] = useState('');
  const [showGoalNoteInput, setShowGoalNoteInput] = useState(false);
  const [mode, setMode] = useState<ExplorationMode>(initialMode || 'roadmap');
  const [exampleTab, setExampleTab] = useState<'paste' | 'file' | 'url'>('paste');
  const [exampleUrl, setExampleUrl] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [fetchedUrlHint, setFetchedUrlHint] = useState('');
  const [exampleTitle, setExampleTitle] = useState('');
  const [exampleText, setExampleText] = useState('');
  const [exampleNote, setExampleNote] = useState('');
  const [exampleFiles, setExampleFiles] = useState<Array<{ name: string; size: number; mime: string; arrayBuffer: ArrayBuffer }>>([]);
  const [exampleDragOver, setExampleDragOver] = useState(false);
  const [extractingLabel, setExtractingLabel] = useState('');
  const [exampleError, setExampleError] = useState('');
  const exampleFileRef = useRef<HTMLInputElement | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [kmapOpen, setKmapOpen] = useState(false);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialGoal) setGoal(initialGoal);
  }, [initialGoal]);

  const ready = canAsk(db.settings.mainProvider);
  const canStartStandard = loaded && ready && Boolean(goal.trim());
  const canStartExample =
    loaded &&
    ready &&
    !extractingLabel &&
    !fetchingUrl &&
    (exampleTab === 'file' ? exampleFiles.length > 0 : Boolean(exampleText.trim()));

  const handleFetchExampleUrl = async () => {
    const raw = exampleUrl.trim();
    if (!raw || fetchingUrl) return;
    setExampleError('');
    setFetchedUrlHint('');
    setFetchingUrl(true);
    try {
      const article = await fetchWebArticle(raw);
      if (!exampleTitle.trim()) setExampleTitle(article.title);
      setExampleText(`【来源网页】${article.title}\n${article.url}\n\n${article.text}`);
      setFetchedUrlHint(`已抓取「${article.title}」（${(article.charCount / 1000).toFixed(1)}k 字），可直接生成实例路线共读。`);
    } catch (err) {
      setExampleError((err as Error)?.message || '抓取网页失败，请检查链接或直接复制正文粘贴。');
    } finally {
      setFetchingUrl(false);
    }
  };

  function start(planningPhase: ExplorationTopic['planningPhase']) {
    if (!canStartStandard) return;
    const title = goal.trim();
    const note = goalNote.trim() || undefined;
    const node = mode === 'concept' ? newNode(title, note ? `${title}（${note}）` : title) : undefined;
    const now = Date.now();
    const topic: ExplorationTopic = {
      id: createId('explore'),
      title,
      domain: '',
      initialGoal: title,
      userNote: note,
      mode,
      planningPhase,
      stages: [],
      coPlanTurns: [],
      conceptNodes: node ? [node] : [],
      activeNodeId: node?.id,
      createdAt: now,
      updatedAt: now,
    };
    addExploration(topic);
    onOpen(topic.id);
  }

  async function handleSelectExampleFile(files: FileList | null) {
    if (!files || files.length === 0) return;
    const picked = Array.from(files).slice(0, 12);
    setExampleError('');
    try {
      const loadedFiles = await Promise.all(
        picked.map(async (file) => ({
          name: file.name,
          size: file.size,
          mime: file.type || '',
          arrayBuffer: await file.arrayBuffer(),
        }))
      );
      setExampleFiles((prev) => {
        const seen = new Set(prev.map((f) => `${f.name}::${f.size}`));
        const next = [...prev];
        for (const f of loadedFiles) {
          const sig = `${f.name}::${f.size}`;
          if (!seen.has(sig) && next.length < 12) {
            seen.add(sig);
            next.push(f);
          }
        }
        return next;
      });
      if (!exampleTitle.trim() && loadedFiles[0]) {
        const base = loadedFiles[0].name.replace(/\.[^.]+$/, '');
        if (base) {
          setExampleTitle(
            loadedFiles.length > 1
              ? `从「${base}」等 ${loadedFiles.length} 份实例入手`
              : `从「${base}」实例入手学`
          );
        }
      }
    } catch {
      setExampleError('读取实例文件失败，请确认文件可读后重试。');
    }
  }

  async function startExample(planningPhase: ExplorationTopic['planningPhase']) {
    if (!canStartExample) return;
    setExampleError('');
    let content = exampleText.trim();
    let sourceName = exampleTitle.trim() || '粘贴实例';
    let images: string[] | undefined;

    if (exampleTab === 'file' && exampleFiles.length > 0) {
      setExtractingLabel(
        exampleFiles.length > 1
          ? `正在读取 ${exampleFiles.length} 份实例文件...`
          : '正在读取实例文件内容...'
      );
      try {
        const only = exampleFiles[0];
        const batchName =
          exampleFiles.length === 1
            ? only.name
            : `${only.name.replace(/\.[^.]+$/, '')} 等 ${exampleFiles.length} 份资料`;
        const extracted = await extractMaterialContent(
          {
            name: batchName,
            mime: only.mime,
            arrayBuffer: only.arrayBuffer,
            files: exampleFiles.map(({ name, mime, arrayBuffer }) => ({ name, mime, arrayBuffer })),
          },
          db.settings,
          (_pct, msg) => setExtractingLabel(msg)
        );
        content = extracted.rawText.trim();
        sourceName = batchName;
        if (extracted.images.length) images = extracted.images;
        if (!content) {
          throw new Error('未能从该组文件中提取出文字内容，请换清晰文件或直接粘贴实例文本。');
        }
      } catch (err) {
        setExtractingLabel('');
        setExampleError((err as Error)?.message || '读取实例文件失败，请重试。');
        return;
      }
      setExtractingLabel('');
    }

    const title = inferExampleTitle(exampleTitle, sourceName, content);
    const note = exampleNote.trim() || undefined;
    const now = Date.now();
    const topic: ExplorationTopic = {
      id: createId('explore'),
      title,
      domain: '实例研学',
      initialGoal: note ? `${title} —— ${note}` : `结合实例「${sourceName}」由浅入深掌握核心知识与写法`,
      userNote: note,
      exampleSourceName: sourceName,
      exampleContent: content,
      exampleImages: images,
      mode: 'example',
      planningPhase,
      stages: [],
      coPlanTurns: [],
      conceptNodes: [],
      createdAt: now,
      updatedAt: now,
    };
    addExploration(topic);
    onOpen(topic.id);
  }

  function formatTopicProgress(topic: ExplorationTopic): string {
    if (topic.mode === 'concept') {
      return `已探索 ${Math.max(1, topic.conceptNodes.length)} 个节点`;
    }
    const totalLessons = topic.stages.reduce((sum, st) => sum + st.lessons.length, 0);
    const doneLessons = topic.stages.reduce(
      (sum, st) => sum + st.lessons.filter((l) => l.status === 'completed').length,
      0
    );
    if (totalLessons > 0) return `已掌握 ${doneLessons} / ${totalLessons} 节`;
    return topic.planningPhase === 'co_plan' ? '共创路线中' : '刚开启探索';
  }

  const exampleComposerBlock = (
    <div style={{ ...stack, gap: 13, minWidth: 0, maxWidth: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div className="wl-nav-pills">
          <button
            type="button"
            className={`wl-nav-pill ${exampleTab === 'paste' ? 'active' : ''}`}
            onClick={() => setExampleTab('paste')}
          >
            <FileText size={14} />
            <span>粘贴代码 / 实例文本</span>
          </button>
          <button
            type="button"
            className={`wl-nav-pill ${exampleTab === 'file' ? 'active' : ''}`}
            onClick={() => setExampleTab('file')}
          >
            <FileImage size={14} />
            <span>上传实例文件 / 截图</span>
          </button>
          <button
            type="button"
            className={`wl-nav-pill ${exampleTab === 'url' ? 'active' : ''}`}
            onClick={() => setExampleTab('url')}
          >
            <Globe size={14} />
            <span>网页链接共读</span>
          </button>
        </div>
        <span style={{ fontSize: '0.82rem', color: 'var(--ink-2)' }}>
          适合拿一段 Java / Python 代码、外语文章或专业案例倒推学习底层知识
        </span>
      </div>

      <input
        className="wl-input"
        value={exampleTitle}
        onChange={(e) => setExampleTitle(e.target.value)}
        placeholder="给这次实例探索起个标题（选填，例如：看懂并学会写这段 Java 零钱兑换代码）"
      />

      {exampleTab === 'url' ? (
        <div style={{ ...stack, gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="wl-input"
              style={{ flex: '1 1 260px' }}
              value={exampleUrl}
              onChange={(e) => setExampleUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleFetchExampleUrl();
                }
              }}
              placeholder="粘贴技术博客、科普文章或文档链接（如 https://...）"
            />
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              disabled={fetchingUrl || !exampleUrl.trim()}
              onClick={() => void handleFetchExampleUrl()}
            >
              {fetchingUrl ? <Loader2 size={14} className="wl-pulse" /> : <Globe size={14} />}
              <span>{fetchingUrl ? '正在抓取正文…' : '抓取正文共读'}</span>
            </button>
          </div>
          {fetchedUrlHint && (
            <div style={{ fontSize: '0.84rem', color: 'var(--ok)', fontWeight: 600 }}>
              {fetchedUrlHint}
            </div>
          )}
          {exampleText && (
            <AutoGrowField
              id="wl-explore-url-preview"
              minRows={4}
              maxDesktopPx={220}
              maxMobilePx={160}
              modalTitle="编辑已抓取的网页正文"
              value={exampleText}
              onChange={setExampleText}
              placeholder="抓取后的网页正文将显示在这里，可按需删减无关段落…"
            />
          )}
        </div>
      ) : exampleTab === 'paste' ? (
        <AutoGrowField
          id="wl-explore-example-text"
          isCode
          minRows={6}
          maxDesktopPx={280}
          maxMobilePx={200}
          modalTitle="编辑代码、文章或案例内容"
          value={exampleText}
          onChange={setExampleText}
          placeholder={'把你想弄懂的完整代码、文章段落或真实案例直接粘贴到这里...\n\n例如：粘贴一段 Java / Python 代码，再在下方备注「完全零基础看不懂，想从基础语法学起并能自己写出来」'}
        />
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setExampleDragOver(true);
          }}
          onDragLeave={() => setExampleDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setExampleDragOver(false);
            void handleSelectExampleFile(e.dataTransfer.files);
          }}
          onClick={() => exampleFileRef.current?.click()}
          style={{
            border: `2px dashed ${exampleDragOver || exampleFiles.length > 0 ? 'var(--accent)' : 'var(--rule)'}`,
            background: exampleDragOver || exampleFiles.length > 0 ? 'var(--accent-soft)' : 'var(--card-bg-sub)',
            borderRadius: 15,
            padding: exampleFiles.length > 0 ? '16px 18px' : '24px 20px',
            textAlign: 'center',
            cursor: 'pointer',
            transition: 'all 0.18s ease',
          }}
        >
          <input
            ref={exampleFileRef}
            type="file"
            multiple
            accept={EXAMPLE_ACCEPT_TYPES}
            style={{ display: 'none' }}
            onChange={(e) => {
              void handleSelectExampleFile(e.target.files);
              e.target.value = '';
            }}
          />
          {exampleFiles.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle2 size={18} color="var(--ok)" />
                  <strong style={{ fontSize: '0.92rem' }}>已选 {exampleFiles.length} 份实例文件/图片</strong>
                </div>
                <button type="button" className="wl-btn wl-btn-soft wl-btn-xs" onClick={() => exampleFileRef.current?.click()}>
                  <Plus size={12} />
                  <span>继续添加</span>
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {exampleFiles.map((f, idx) => (
                  <span key={`${f.name}_${f.size}_${idx}`} className="wl-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>{f.name} ({(f.size / 1024).toFixed(1)} KB)</span>
                    <button
                      type="button"
                      aria-label={`移除 ${f.name}`}
                      onClick={() => setExampleFiles((prev) => prev.filter((_, i) => i !== idx))}
                      style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--ink-3)', display: 'inline-flex' }}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <>
              <UploadCloud size={26} color="var(--accent)" style={{ marginBottom: 8 }} />
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: 4 }}>
                把多份代码源文件、文章 PDF / Word 或实例截图拖到这里，或点击多选上传
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)' }}>
                支持多选 .java / .py / .js / .ts / .cpp / .txt / .md / .pdf / .docx 及 PNG / JPG
              </div>
            </>
          )}
        </div>
      )}

      <div
        style={{
          padding: '13px 15px',
          borderRadius: 14,
          background: 'var(--card-bg-sub)',
          border: '1.5px solid var(--rule-crisp)',
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
        }}
      >
        <strong style={{ fontSize: '0.92rem' }}>你的情况与学习需求备注（选填，越具体路线越贴合）</strong>
        <AutoGrowField
          id="wl-explore-example-note"
          minRows={3}
          modalTitle="编辑学习情况与需求备注"
          value={exampleNote}
          onChange={setExampleNote}
          placeholder="说说你目前的起点和想达成的目标，例如：我对 Java 完全零基础，这段代码里每个词都看不懂，希望能从最基础的语法讲起，一步步弄懂它并最终学会自己写出类似代码..."
        />
        <div className="wl-note-chip-row">
          {EXAMPLE_NOTE_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              className="wl-note-chip"
              onClick={() => setExampleNote((prev) => (prev.trim() ? `${prev.trim()}；${chip}` : chip))}
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      {extractingLabel && (
        <div style={{ ...row, fontSize: '0.88rem', color: 'var(--accent)', fontWeight: 600 }}>
          <Loader2 size={15} className="wl-pulse" />
          <span>{extractingLabel}</span>
        </div>
      )}
      {exampleError && (
        <div role="alert" style={{ fontSize: '0.88rem', color: 'var(--err)', fontWeight: 600 }}>
          {exampleError}
        </div>
      )}
    </div>
  );

  const startActionsBlock = (
    <div style={row}>
      {mode === 'example' ? (
        <>
          <button type="button" className={primary} disabled={!canStartExample} onClick={() => void startExample('co_plan')}>
            <Sparkles size={15} />
            <span>{isClean4A ? '开始引导选定实例路线' : 'AI 选择题引导摸底，定制实例路线'}</span>
          </button>
          <button type="button" className={soft} disabled={!canStartExample} onClick={() => void startExample('active')}>
            {isClean4A ? '直接生成计划图谱' : '跳过摸底，直接生成学习计划图谱'}
          </button>
        </>
      ) : mode === 'roadmap' ? (
        <>
          <button type="button" className={primary} disabled={!canStartStandard} onClick={() => start('co_plan')}>
            <Sparkles size={15} />
            <span>{isClean4A ? '开始引导选定计划' : '开始 AI 引导摸底（点选定计划）'}</span>
          </button>
          <button type="button" className={soft} disabled={!canStartStandard} onClick={() => start('active')}>
            {isClean4A ? '直接生成计划图谱' : '跳过摸底，直接生成计划图谱'}
          </button>
        </>
      ) : (
        <button type="button" className={primary} disabled={!canStartStandard} onClick={() => start('active')}>
          开始概念探索
        </button>
      )}
    </div>
  );

  const renderFootprintsSection = () => (
    <section>
      <div className="wl-section-head" style={isClean4A ? { margin: '20px 0 12px' } : undefined}>
        <h2>我的探索足迹</h2>
        {(db.explorations.length > 0 || db.mentalModels.length > 0) && (
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm"
            onClick={() => setKmapOpen(true)}
            title="把探索主题与思维模型按领域织成一张可点击的知识地图"
          >
            <Network size={14} />
            <span>全局知识地图</span>
            <span className="wl-mono-num" style={{ fontSize: '0.78rem', opacity: 0.8 }}>
              {db.explorations.length + db.mentalModels.length}
            </span>
          </button>
        )}
      </div>
      {!db.explorations.length && (
        <p style={muted}>开启一个主题或实例后，可以在这里接着上次读到的地方继续。</p>
      )}
      <div className={isClean4A ? 'wl-material-grid wl-grid-4a-2col' : 'wl-material-grid'}>
        {lobbySort.displayItems.map((topic) => {
          const summaryText = topic.overview || topic.initialGoal;
          return (
            <article
              key={topic.id}
              {...lobbySort.getCardProps(topic.id)}
              className={isClean4A ? 'wl-material-card wl-card-4a' : 'wl-material-card'}
              onClick={() => onOpen(topic.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {topic.pinned && <span className="wl-tag accent">置顶</span>}
                  <span className="wl-tag accent">
                    {topic.mode === 'concept' ? '概念漫游' : topic.mode === 'example' ? '实例研学' : '系统路线'}
                  </span>
                  {topic.domain && <span className={isClean4A ? 'wl-tag ok' : 'wl-tag'}>{topic.domain}</span>}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                  <button
                    type="button"
                    className={`wl-icon-hit ${topic.pinned ? 'is-pinned' : ''}`}
                    title={topic.pinned ? '取消置顶' : '置顶此探索'}
                    aria-label={topic.pinned ? '取消置顶' : '置顶此探索'}
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePinExploration(topic.id);
                    }}
                  >
                    <Pin size={16} />
                  </button>
                  {deleting === topic.id && (
                    <button
                      type="button"
                      className="wl-icon-hit"
                      style={{ width: 'auto', padding: '0 8px', fontSize: 12, color: 'var(--ink-2)' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleting(null);
                      }}
                    >
                      取消
                    </button>
                  )}
                  <button
                    type="button"
                    className="wl-icon-hit"
                    title={deleting === topic.id ? '确认删除探索' : '删除探索'}
                    aria-label="删除探索"
                    style={{
                      color: deleting === topic.id ? 'var(--err)' : undefined,
                      width: deleting === topic.id ? 'auto' : undefined,
                      padding: deleting === topic.id ? '0 8px' : undefined,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (deleting !== topic.id) {
                        setDeleting(topic.id);
                        return;
                      }
                      deleteExploration(topic.id);
                      setDeleting(null);
                    }}
                  >
                    {deleting === topic.id ? '确认删除' : <Trash2 size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ fontWeight: 700, fontSize: '1.0rem', lineHeight: 1.4 }}>{topic.title}</div>
              {summaryText && (
                <div
                  className={isClean4A ? 'wl-truncate-1' : undefined}
                  title={summaryText}
                  style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}
                >
                  {summaryText}
                </div>
              )}

              <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4, fontSize: 12.5 }}>
                <span style={{ color: 'var(--ink-3)' }}>{formatTopicProgress(topic)}</span>
                <span style={{ color: 'var(--accent)', fontWeight: 700 }}>继续探索 →</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );

  const knowledgeModal = (
    <KnowledgeMapModal
      open={kmapOpen}
      onClose={() => setKmapOpen(false)}
      onOpenExploreTopic={(topicId) => onOpen(topicId)}
      onOpenModels={onOpenModels}
    />
  );

  if (isClean4A) {
    return (
      <main className="wl-scroll-page">
        <div className="wl-container">
          <section className="wl-card wl-card-4a" style={{ ...stack, gap: 12, minWidth: 0, overflowX: 'hidden' }}>
            <div className="wl-mode-pills-4a" role="group" aria-label="探索方式">
              {(
                [
                  {
                    value: 'roadmap' as const,
                    label: '系统路线',
                    title: '确定想学的学科或技能，分阶段搭建计划图谱',
                  },
                  {
                    value: 'concept' as const,
                    label: '概念漫游',
                    title: '从一个陌生词聊起，顺着好奇心自由延申',
                  },
                  {
                    value: 'example' as const,
                    label: '从真实实例入手',
                    title: '上传代码/案例文件，按实例由浅入深拆解',
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={mode === item.value}
                  title={item.title}
                  className={`wl-mode-pill-4a ${mode === item.value ? 'active' : ''}`}
                  onClick={() => setMode(item.value)}
                >
                  {mode === item.value && (
                    <SpringPillBg layoutId="wl-mode-explore-start" className="wl-mode-pill-bg" />
                  )}
                  <span>{item.label}</span>
                </button>
              ))}
              {onOpenConceptCard && (
                <button
                  type="button"
                  className="wl-mode-pill-4a wl-mode-pill-flash"
                  title="输入陌生新词，15 秒生成三句白话 + 结构图 + 前置概念卡"
                  onClick={() => onOpenConceptCard(goal.trim())}
                >
                  <Zap size={13} />
                  <span>15 秒新词卡</span>
                </button>
              )}
            </div>

            {mode === 'example' ? (
              exampleComposerBlock
            ) : (
              <>
                <AutoGrowField
                  id="wl-explore-goal"
                  minRows={1}
                  submitOnEnter
                  modalTitle="编辑探索主题或问题"
                  value={goal}
                  onChange={setGoal}
                  onSubmit={() => {
                    if (canStartStandard) start(mode === 'roadmap' ? 'co_plan' : 'active');
                  }}
                  placeholder="写一个想学的主题或问题（如：线性代数特征值、日语助词）"
                />

                {mode === 'roadmap' && (
                  <SmoothAccordion variant="inline" summary="+ 补充基础说明或偏好（选填，点击展开）">
                    <AutoGrowField
                      id="wl-explore-goal-note"
                      minRows={1}
                      modalTitle="编辑学习基础说明或偏好"
                      value={goalNote}
                      onChange={setGoalNote}
                      placeholder="例如：完全零基础，想结合代码例子慢慢理解…"
                    />
                  </SmoothAccordion>
                )}

                {!hideInspirations && (
                  <SmoothAccordion variant="inline" summary="+ 灵感示例（点选快速填入）">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="wl-concept-chips" aria-label="探索灵感">
                        {inspirations.map((title) => (
                          <button key={title} type="button" className="wl-concept-chip" onClick={() => setGoal(title)}>
                            {title}
                          </button>
                        ))}
                      </div>
                      <div>
                        <button
                          type="button"
                          className="wl-btn wl-btn-ghost wl-btn-xs"
                          style={{ fontSize: '0.76rem', color: 'var(--ink-3)', padding: '2px 8px' }}
                          onClick={() =>
                            updateSettings((prev) => ({
                              ...prev,
                              appearance: {
                                ...normalizeAppearance(prev.appearance),
                                hideExploreInspirations: true,
                              },
                            }))
                          }
                        >
                          <X size={12} />
                          <span>永久隐藏这些示例</span>
                        </button>
                      </div>
                    </div>
                  </SmoothAccordion>
                )}
              </>
            )}

            {!db.settings.mainProvider.apiKey.trim() && <KeyHint onOpenSettings={onOpenSettings} local={ready} />}

            {startActionsBlock}
          </section>

          {renderFootprintsSection()}
          {knowledgeModal}
        </div>
      </main>
    );
  }

  return <main className="wl-scroll-page"><div className="wl-container">
    <header className="wl-hero"><div>
      <h1>{t.exploreHeroTitle}</h1>
      <p>{t.exploreHeroDesc}</p>
    </div></header>
    <section className="wl-card" style={{ ...stack, gap: 16, padding: 'clamp(16px, 3vw, 30px)', minWidth: 0, overflowX: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '1.15rem' }}>选择探索方式</h2>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {onOpenConceptCard && (
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              onClick={() => onOpenConceptCard(goal.trim())}
            >
              <Zap size={14} />
              <span>15 秒新词概念卡</span>
            </button>
          )}
          {(db.explorations.length > 0 || db.mentalModels.length > 0) && (
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={() => setKmapOpen(true)}
            >
              <Network size={14} />
              <span>全局知识地图</span>
            </button>
          )}
        </div>
      </div>

      <div className="wl-level-grid" role="group" aria-label="探索方式"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' }}>
        {(
          [
            {
              value: 'roadmap' as const,
              icon: <BookOpen size={17} color="var(--accent)" />,
              title: '系统路线探索',
              desc: '确定想学的学科或技能，分阶段搭建计划图谱',
            },
            {
              value: 'concept' as const,
              icon: <Compass size={17} color="var(--accent)" />,
              title: '单一概念漫游',
              desc: '从一个陌生词聊起，顺着好奇心自由延申',
            },
            {
              value: 'example' as const,
              icon: <FileCode2 size={17} color="var(--accent)" />,
              title: '从真实实例入手',
              desc: '上传代码/案例文件，按实例由浅入深拆解',
            },
          ] as const
        ).map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={mode === item.value}
            className={`wl-level-option ${mode === item.value ? 'selected' : ''}`}
            onClick={() => setMode(item.value)}
          >
            <strong style={row}>
              {item.icon}
              <span>{item.title}</span>
            </strong>
            <span style={muted}>{item.desc}</span>
          </button>
        ))}
      </div>

      {mode === 'example' ? (
        exampleComposerBlock
      ) : (
        <>
          <AutoGrowField
            id="wl-explore-goal"
            minRows={1}
            submitOnEnter
            modalTitle="编辑探索主题或问题"
            value={goal}
            onChange={setGoal}
            onSubmit={() => {
              if (canStartStandard) start(mode === 'roadmap' ? 'co_plan' : 'active');
            }}
            placeholder="写一句你想学或好奇的想法就行（如：想学 GDScript 在 Godot 做游戏、零基础学日语、稻草人谬误…）"
          />
          {!hideInspirations && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>灵感示例（点选快速填入）</span>
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-xs"
                  style={{ fontSize: '0.76rem', color: 'var(--ink-3)', padding: '2px 8px' }}
                  onClick={() =>
                    updateSettings((prev) => ({
                      ...prev,
                      appearance: {
                        ...normalizeAppearance(prev.appearance),
                        hideExploreInspirations: true,
                      },
                    }))
                  }
                  title="永久隐藏这些默认示例（之后如需恢复，可在设置 → 外观与主题中重新打开）"
                >
                  <X size={12} />
                  <span>永久隐藏这些示例</span>
                </button>
              </div>
              <div className="wl-concept-chips" aria-label="探索灵感">
                {inspirations.map((title) => (
                  <button key={title} type="button" className="wl-concept-chip" onClick={() => setGoal(title)}>
                    {title}
                  </button>
                ))}
              </div>
            </div>
          )}
          {mode === 'roadmap' && !showGoalNoteInput && (
            <div>
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-xs"
                style={{ fontSize: '0.78rem', color: 'var(--ink-2)' }}
                onClick={() => setShowGoalNoteInput(true)}
              >
                <Plus size={12} />
                <span>补充当前基础或偏好（选填）</span>
              </button>
            </div>
          )}
          {mode === 'roadmap' && (
            <SmoothCollapse open={showGoalNoteInput}>
              <AutoGrowField
                id="wl-explore-goal-note-classic"
                minRows={1}
                modalTitle="编辑当前基础或偏好"
                value={goalNote}
                onChange={setGoalNote}
                placeholder="如有明确基础或偏好可顺手填一句（选填）"
              />
            </SmoothCollapse>
          )}
        </>
      )}

      {!db.settings.mainProvider.apiKey.trim() && <KeyHint onOpenSettings={onOpenSettings} local={ready} />}

      {startActionsBlock}
    </section>
    {renderFootprintsSection()}
    {knowledgeModal}
  </div></main>;
}

type Lane = 'main' | 'branch' | 'roadmap' | 'extensions';

// Each mounted reading location owns its requests. Abort listeners close their own turn
// synchronously, even when a provider ignores the signal and returns a late response.
function useRoomRequests() {
  const controllers = useRef(new Map<Lane, AbortController>());
  const [busy, setBusy] = useState<Partial<Record<Lane, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<Lane, string>>>({});
  useLayoutEffect(() => {
    const active = controllers.current;
    return () => {
      const pending = [...active.values()];
      active.clear();
      pending.forEach(controller => controller.abort());
    };
  }, []);

  async function run(lane: Lane, label: string, task: (signal: AbortSignal) => Promise<void>) {
    if (controllers.current.has(lane)) return;
    const controller = new AbortController();
    controllers.current.set(lane, controller);
    setBusy(prev => ({ ...prev, [lane]: label }));
    setErrors(prev => ({ ...prev, [lane]: undefined }));
    try {
      await task(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setErrors(prev => ({ ...prev, [lane]: errorMessage(error) }));
    } finally {
      if (controllers.current.get(lane) === controller) {
        controllers.current.delete(lane);
        setBusy(prev => ({ ...prev, [lane]: undefined }));
      }
    }
  }

  function stop(lane: Lane) {
    const controller = controllers.current.get(lane);
    if (!controller) return;
    controllers.current.delete(lane);
    controller.abort();
    setBusy(prev => ({ ...prev, [lane]: undefined }));
  }
  return { run, stop, busy, errors };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '这次没有收到回复，请再试一次。';
}

type Dialogue = Pick<RoadmapLesson, 'turns' | 'branches' | 'feynmanAttempts' | 'transferQuizzes' | 'handoffNote'>;
type Progress = 'learning' | 'completed';
interface RoomProps {
  topic: ExplorationTopic;
  stage?: RoadmapStage;
  lesson?: RoadmapLesson;
  node?: ConceptNode;
  roomView: 'plan' | 'teach';
  roomViewBackTarget?: 'plan' | 'teach';
  onChangeRoomView: (view: 'plan' | 'teach', recordBackFrom?: 'plan' | 'teach') => void;
  onConsumeRoomViewBack?: () => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

function Room({ topic, stage, lesson, node, roomView, roomViewBackTarget, onChangeRoomView, onConsumeRoomViewBack, onBack, onOpenSettings }: RoomProps) {
  const { db, updateExploration, updateSettings, addMentalModel, deleteMentalModel, upsertMemories } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const allowRoomMotion = effAppearance.ambientMotion !== false && !reducedMotion;
  const isMobileView =
    isMobileNative() ||
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 760px)').matches));
  const roomTiming = computePageTransitionTiming(effAppearance.transitionMs, allowRoomMotion, isMobileView);
  const [roomViewSwitchNonce, setRoomViewSwitchNonce] = useState(0);
  const prevRoomViewRef = useRef(roomView);
  useLayoutEffect(() => {
    if (prevRoomViewRef.current !== roomView) {
      prevRoomViewRef.current = roomView;
      setRoomViewSwitchNonce((n) => n + 1);
    }
  }, [roomView]);
  const roomViewSignalRef = useRef<StageTransitionSignal>({
    dir: roomView === 'plan' ? 'backward' : 'forward',
    kind: 'tab',
  });
  roomViewSignalRef.current = {
    dir: roomView === 'plan' ? 'backward' : 'forward',
    kind: 'tab',
  };
  const t = getDict(db.settings.appearance.language);
  const language = db.settings.appearance.language;
  const { run, stop, busy, errors } = useRoomRequests();
  const provider = db.settings.mainProvider;
  const profile = db.settings.studentProfile;
  const ready = canAsk(provider);
  const isStaged = topic.mode === 'roadmap' || topic.mode === 'example';
  const planning = isStaged && topic.planningPhase === 'co_plan';
  const entry = lesson ?? node;
  const turns = planning ? topic.coPlanTurns : entry?.turns ?? [];
  const coPlanProgress = computeCoPlanProgress(topic.coPlanTurns, Boolean(busy.main));
  const coPlanReadyRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!planning || !coPlanProgress.readyToGenerate || busy.main) return;
    const raf = window.requestAnimationFrame(() => {
      const scroller = scroll.current;
      if (scroller) {
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [planning, coPlanProgress.readyToGenerate, busy.main, turns.length]);
  const [entered, setEntered] = useState(false);
  const [draft, setDraft] = useState('');
  const [custom, setCustom] = useState('');
  const [showExampleRef, setShowExampleRef] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [drawer, setDrawer] = useState(() => window.innerWidth > 1080);
  const [branchFloating, setBranchFloating] = useState(false);
  const [branchWidth, setBranchWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('shuqian_branch_width') || '356');
      return Number.isFinite(saved) ? Math.min(680, Math.max(320, saved)) : 356;
    } catch {
      return 356;
    }
  });
  const [activeBranch, setActiveBranch] = useState<string | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyTab, setVerifyTab] = useState<'feynman' | 'quiz'>('feynman');
  const [handoffDismissed, setHandoffDismissed] = useState(false);
  const [selection, setSelection] = useState<SelectionMenuState | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const lastTurn = useRef<HTMLElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const entryScrollDoneRef = useRef<string>('');
  const [scrollNav, setScrollNav] = useState({ top: false, bottom: false });

  const syncScrollNav = () => {
    const el = scroll.current;
    if (!el) return;
    const top = el.scrollTop > 180;
    const bottom = el.scrollHeight - el.clientHeight - el.scrollTop > 180;
    setScrollNav((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  };
  const highlightName = React.useId().replace(/[^a-z0-9-]/gi, '');
  const markName = 'wl-explore-mark-' + highlightName;
  const [markedQuotes, setMarkedQuotes] = useState<Record<string, string[]>>({});
  const lessons = topic.stages.flatMap(s => s.lessons);
  const next = lesson ? lessons[lessons.findIndex(item => item.id === lesson.id) + 1] : undefined;
  const savedTitles = db.mentalModels.map(model => model.title);
  const speechState = useSpeechState();
  const effSpeech = normalizeSpeechSettings(db.settings.speech);
  const inferredLang = inferStudyContextLang(
    topic.title,
    topic.domain,
    topic.initialGoal,
    stage?.title,
    lesson?.title,
    node?.title
  );
  const foreignLang: ForeignTargetLang | undefined =
    topic.targetLang === 'none'
      ? undefined
      : topic.targetLang || (isForeignLanguageStudy(inferredLang) ? inferredLang : undefined);

  const setRoomView = (nextView: 'plan' | 'teach') => {
    onChangeRoomView(nextView, roomView !== nextView ? roomView : undefined);
  };

  useBackLayer(Boolean(selection), () => setSelection(null), 35);
  useBackLayer(mobileMoreOpen, () => setMobileMoreOpen(false), 30);
  useBackLayer(drawer && branchFloating, () => setDrawer(false), 25);
  useBackLayer(mobileSidebarOpen, () => setMobileSidebarOpen(false), 22);
  const mobileSidebarPresence = useAnimatedPresence(mobileSidebarOpen, '--motion-sheet-ms', 320);
  const mobileMorePresence = useAnimatedPresence(mobileMoreOpen && !planning, '--motion-popover-ms', 200);
  useBackLayer(
    drawer && !branchFloating && typeof window !== 'undefined' && window.innerWidth <= 1080,
    () => setDrawer(false),
    20
  );
  useBackLayer(
    isStaged && !planning && Boolean(roomViewBackTarget),
    () => {
      onConsumeRoomViewBack?.();
    },
    15
  );

  const handleResizeBranchWidth = (nextWidth: number) => {
    setBranchWidth(nextWidth);
    try {
      localStorage.setItem('shuqian_branch_width', String(nextWidth));
    } catch {
      // Ignore storage failure
    }
  };

  const effectiveDepth = resolveEffectiveTeachingDepth(
    db.settings.teachingDepth,
    'explore',
    topic.depthOverride
  );

  const toggleExploreDepth = () => {
    const nextDepth: 'deep' | 'compact' = effectiveDepth === 'deep' ? 'compact' : 'deep';
    updateExploration(topic.id, (curr) => ({ ...curr, depthOverride: nextDepth }));
  };

  useEffect(() => {
    setHandoffDismissed(false);
  }, [entry?.id]);

  // B2: Smart entry scroll position on lesson / concept entry switch
  const entryScrollKey = `${topic.id}:${planning ? 'plan' : entry?.id || 'none'}:${roomView}`;
  useEffect(() => {
    if (planning || roomView !== 'teach' || !entry) return;
    if (entryScrollDoneRef.current === entryScrollKey) return;
    entryScrollDoneRef.current = entryScrollKey;
    const isCompleted = Boolean(lesson ? lesson.status === 'completed' : node?.completed);
    const jumpBottom = shouldScrollToBottomOnEntry({
      completed: isCompleted,
      turns: entry.turns,
    });
    const applyPos = () => {
      const el = scroll.current;
      if (!el) return;
      const lastEl = lastTurn.current;
      const lastTop = lastEl ? lastEl.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop : undefined;
      el.scrollTop = computeSmartEntryScrollTop({
        jumpBottom,
        containerHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
        lastTurnTop: lastTop,
        lastTurnHeight: lastEl?.offsetHeight,
        hasUnansweredCheck: Boolean(lastEl?.querySelector('[data-unanswered-check="1"]')),
      });
      syncScrollNav();
    };
    const raf1 = requestAnimationFrame(() => requestAnimationFrame(applyPos));
    const timer = window.setTimeout(applyPos, 110);
    return () => {
      cancelAnimationFrame(raf1);
      window.clearTimeout(timer);
    };
  }, [entryScrollKey, planning, roomView]);

  const dynamicHints = React.useMemo(() => {
    if (planning || !entry) return [];
    const lastCompletedAi = [...entry.turns]
      .reverse()
      .find(turn => turn.role === 'assistant' && !turn.streaming && turn.blocks.length > 0);
    const hintsBlock = lastCompletedAi?.blocks.find((b): b is HintsBlock => b.t === 'hints');
    if (hintsBlock && hintsBlock.items.length > 0) return hintsBlock.items;
    return ['换个生活比喻讲讲', '给我一个小例子验证', '讲下一步'];
  }, [planning, entry]);

  const exploreVerifyContext = React.useMemo(() => {
    if (!entry) return '';
    const pieces = [
      lesson?.brief ? `本节目标：${lesson.brief}` : node?.prompt ? `探索问题：${node.prompt}` : '',
      ...entry.turns
        .filter(t => t.role === 'assistant' && !t.streaming)
        .slice(-5)
        .flatMap(t =>
          t.blocks.map(b => {
            if (b.t === 'text') return b.md;
            if (b.t === 'view' && (b.kind === 'draw' || b.kind === 'steps')) return `${b.title}：${b.alt}`;
            if (b.t === 'view' && b.kind === 'formula') return `${b.tex}：${b.read}`;
            if (b.t === 'mastery_ready') return b.summary;
            return '';
          })
        ),
    ];
    return pieces.filter(Boolean).join('\n');
  }, [entry, lesson?.brief, node?.prompt]);

  function editTopic(edit: (current: ExplorationTopic) => ExplorationTopic) {
    const updatedAt = Date.now();
    updateExploration(topic.id, current => ({ ...edit(current), updatedAt }));
  }

  function editEntry(edit: (current: Dialogue) => Partial<Dialogue>, progress?: Progress) {
    if (lesson) {
      editTopic(current => ({ ...current, stages: current.stages.map(s => s.lessons.some(l => l.id === lesson.id) ? ({
        ...s, lessons: mapById(s.lessons, lesson.id, l => ({
          ...l, ...edit(l), status: l.status === 'completed' ? l.status : progress ?? l.status,
        })),
      }) : s) }));
    } else if (node) {
      editTopic(current => ({ ...current, conceptNodes: mapById(current.conceptNodes, node.id, n => ({
        ...n, ...edit(n), completed: progress === 'completed' || n.completed,
      })) }));
    }
  }

  function editTurns(edit: (history: TeachingTurn[]) => TeachingTurn[], branchId?: string, progress?: Progress) {
    if (branchId) {
      editEntry(current => ({ branches: mapById(current.branches, branchId, b => ({ ...b, turns: edit(b.turns) })) }));
    } else if (planning) {
      editTopic(current => ({ ...current, coPlanTurns: edit(current.coPlanTurns) }));
    } else {
      editEntry(current => ({ turns: edit(current.turns) }), progress);
    }
  }

  function stream(
    messages: ChatMessage[],
    userText?: string,
    branchId?: string,
    memoryRecall?: MemoryRecallSummary
  ) {
    if (!ready) return onOpenSettings();
    void run(branchId ? 'branch' : 'main', branchId || 'main', async signal => {
      const now = Date.now();
      const answer: TeachingTurn = {
        id: createId('turn'),
        role: 'assistant',
        createdAt: now,
        blocks: [],
        ...(memoryRecall ? { memoryRecall } : {}),
        streaming: true,
      };
      const question: TeachingTurn = { id: createId('turn'), role: 'user', createdAt: now, blocks: [], userText };
      editTurns(history => [...history, ...(userText ? [question] : []), answer], branchId, 'learning');

      function close(error: string) {
        editTurns(history => mapById(history, answer.id, turn => ({ ...turn, streaming: false, error })), branchId);
      }
      function write(rawText: string, streaming: boolean) {
        if (signal.aborted) return;
        let blocks = parseTeachingOutput(rawText, streaming);
        if (planning && !branchId) {
          blocks = blocks
            .map((b) =>
              b.t === 'mastery_ready' ? { t: 'text' as const, md: b.summary } : b
            )
            .filter((b) => b.t === 'text' || b.t === 'check');
        }
        if (!streaming && !blocks.length) return close('这次没有收到讲解，可以再问一次。');
        const mastered = blocks.some(block => block.t === 'mastery_ready');
        editTurns(history => mapById(history, answer.id, turn => ({ ...turn, blocks, rawText, streaming })),
          branchId, mastered ? 'completed' : undefined);
        if (!streaming && !branchId && !planning && entry) {
          editEntry(current => ({
            handoffNote: deriveLocalHandoffNote(
              mapById(current.turns, answer.id, turn => ({ ...turn, blocks, rawText, streaming: false })),
              entry.title
            ),
          }));
        }
        if (!streaming && !branchId && !planning && entry && db.settings.memory?.enabled !== false) {
          const subjectName = topic.domain || topic.title || '自由探索';
          const sourceRef = {
            sourceExploreTopicId: topic.id,
            sourceLessonId: entry.id,
            sourceLabel: `${topic.title} · ${entry.title}`,
          };
          if (mastered) {
            upsertMemories(
              extractLocalMemorySignals({
                subject: subjectName,
                conceptNames: [entry.title],
                outcome: 'mastered',
                detail: `已在自由探索「${topic.title}」中掌握「${entry.title}」`,
                sourceRef,
              })
            );
          }
          if (mastered || (userText && (userText.includes('补充想法/疑问：') || userText.includes('把握度：')))) {
            const aiSummary = blocks
              .map((b) => (b.t === 'text' ? b.md : b.t === 'mastery_ready' ? b.summary : ''))
              .filter(Boolean)
              .join('\n');
            void distillTurnMemoriesWithAi({
              provider,
              subject: subjectName,
              topicTitle: `${topic.title} · ${entry.title}`,
              recentTranscript: `学习者：${userText || ''}\n导师：${aiSummary}`,
              existingMemories: db.learnerMemories,
              sourceRef,
            }).then((signals) => {
              if (signals.length) upsertMemories(signals);
            });
          }
        }
      }
      const pause = () => close('讲解已暂停，可从这里接着问。');
      signal.addEventListener('abort', pause, { once: true });
      try {
        const full = await streamChatCompletion({ provider, messages, signal, onDelta: raw => write(raw, true) });
        write(full, false);
      } catch (error) {
        if (!signal.aborted) close(errorMessage(error));
      } finally {
        signal.removeEventListener('abort', pause);
      }
    });
  }

  function teach(message: string, showUser = true) {
    const userMessage = message.trim();
    if (!userMessage || busy.main || busy.roadmap) return;
    const { context: memoryContext, recall } = buildMemoryContextWithRecall(
      db.learnerMemories,
      topic.domain || topic.title,
      db.settings.memory?.enabled !== false
    );
    let messages: ChatMessage[];
    if (planning) {
      const existingPlan = topic.stages.map(s => s.title + '：' + s.lessons.map(l => l.title).join('、')).join('\n');
      messages = buildExploreCoPlanPrompt({ topic, profile, language, memoryContext,
        userMessage: existingPlan ? '我目前的路线如下：\n' + existingPlan + '\n\n' + userMessage : userMessage });
    }
    else if (stage && lesson) messages = buildExploreLessonTeachPrompt({ topic, stage, lesson, profile, userMessage, language, memoryContext, teachingDepth: effectiveDepth });
    else if (node) messages = buildExploreConceptPrompt({ topic, node, profile, userMessage, language, memoryContext, teachingDepth: effectiveDepth });
    else return;
    stream(messages, showUser ? userMessage : undefined, undefined, !planning ? recall : undefined);
  }

  function handleExportExploreMd() {
    if (!entry || !turns.length) return;
    const md = exportExploreEntryToMarkdown({
      topicTitle: topic.title,
      entryTitle: entry.title,
      brief: lesson?.brief || node?.prompt,
      turns,
    });
    const filename = `${sanitizeFileName(entry.title || topic.title)}.md`;
    triggerFileDownload(filename, md, 'text/markdown;charset=utf-8');
    navigator.clipboard?.writeText(md).catch(() => {});
  }

  function handleRegenerateTurn(tIdx: number, rephrase = false) {
    if (!ready || busy.main || busy.roadmap) return;
    if (rephrase) {
      teach('刚才这一段我还是觉得有点抽象，请换一个更接地气的生活比喻重新讲一遍，必要时配张清晰图卡。', true);
      return;
    }
    const prevUserIdx = (() => {
      for (let i = tIdx - 1; i >= 0; i--) {
        if (turns[i]?.role === 'user') return i;
      }
      return -1;
    })();
    const userPrompt =
      prevUserIdx >= 0
        ? (turns[prevUserIdx].userText || '').trim()
        : lesson
          ? '请带我开始这一节。'
          : '我想弄懂「' + node?.title + '」。';
    if (!userPrompt) return;
    const cutIdx = prevUserIdx >= 0 ? prevUserIdx : tIdx;
    const trimmedTurns = turns.slice(0, cutIdx);
    const { context: memoryContext, recall } = buildMemoryContextWithRecall(
      db.learnerMemories,
      topic.domain || topic.title,
      db.settings.memory?.enabled !== false
    );
    let messages: ChatMessage[];
    if (planning) {
      const existingPlan = topic.stages.map(s => s.title + '：' + s.lessons.map(l => l.title).join('、')).join('\n');
      messages = buildExploreCoPlanPrompt({
        topic: { ...topic, coPlanTurns: trimmedTurns },
        profile,
        language,
        memoryContext,
        userMessage: existingPlan ? '我目前的路线如下：\n' + existingPlan + '\n\n' + userPrompt : userPrompt,
      });
    } else if (stage && lesson) {
      messages = buildExploreLessonTeachPrompt({
        topic,
        stage,
        lesson: { ...lesson, turns: trimmedTurns },
        profile,
        userMessage: userPrompt,
        language,
        memoryContext,
        teachingDepth: effectiveDepth,
      });
    } else if (node) {
      messages = buildExploreConceptPrompt({
        topic,
        node: { ...node, turns: trimmedTurns },
        profile,
        userMessage: userPrompt,
        language,
        memoryContext,
        teachingDepth: effectiveDepth,
      });
    } else {
      return;
    }
    editTurns(() => trimmedTurns);
    stream(messages, prevUserIdx >= 0 ? userPrompt : undefined, undefined, !planning ? recall : undefined);
  }

  function handleEditExploreUserTurn(tIdx: number) {
    if (busy.main || busy.roadmap) return;
    const target = turns[tIdx];
    if (!target || target.role !== 'user') return;
    setDraft(target.userText || '');
    editTurns((h) => h.slice(0, tIdx));
  }

  function generateRoadmap() {
    if (!ready) return onOpenSettings();
    void run('roadmap', 'roadmap', async signal => {
      const goal = [topic.initialGoal];
      if (node) goal.push('已探索的概念：' + topic.conceptNodes.map(n => n.title).join('、'), '当前兴趣：' + node.prompt);
      if (topic.stages.length) goal.push('上一版路线：' + topic.stages.map(s => s.title + '（' + s.lessons.map(l => l.title).join('、') + '）').join('；'));
      const messages = buildExploreRoadmapGenPrompt({ topic: { ...topic, initialGoal: goal.join('\n') }, profile, language });
      const raw = await completeChatOnce({ provider, messages, jsonMode: true, signal });
      if (signal.aborted) return;
      const result = readRoadmap(raw);
      editTopic(current => {
        const stages = retainLessons(result.stages, current.stages);
        return {
          ...current,
          mode: current.mode === 'example' ? 'example' : 'roadmap',
          planningPhase: 'active',
          stages,
          activeLessonId: stages[0].lessons[0].id,
          title: result.title || current.title,
          overview: result.overview || current.overview,
          domain: result.domain || current.domain,
        };
      });
      setRoomView('plan');
    });
  }

  function suggestExtensions() {
    if (!node) return;
    if (!ready) return onOpenSettings();
    void run('extensions', 'extensions', async signal => {
      const exploredTitles = topic.conceptNodes.map(n => n.title);
      const previousTitles = node.extensions.map(e => e.title);
      const messages = buildConceptExtensionsPrompt({
        conceptTitle: node.title, topicTitle: topic.title, exploredTitles: [...exploredTitles, ...previousTitles], profile, language,
      });
      const raw = await completeChatOnce({ provider, messages, jsonMode: true, signal });
      if (signal.aborted) return;
      const data = extractJsonObject<Record<string, unknown> | null>(raw);
      const used = new Set([...exploredTitles, ...previousTitles]);
      const extensions: ConceptExtension[] = [];
      for (const item of records(data?.extensions)) {
        const title = field(item.title), angle = field(item.angle), description = field(item.description);
        if (!title || !angle || !description || used.has(title)) continue;
        extensions.push({ id: createId('extension'), title, angle, description });
        used.add(title);
        if (extensions.length === 4) break;
      }
      if (extensions.length < 3) throw new Error('这次还没凑齐三个新的方向，可以再换一批。');
      editTopic(current => ({
        ...current, domain: node.parentId && current.domain ? current.domain : field(data?.domain) || current.domain,
        conceptNodes: mapById(current.conceptNodes, node.id, n => ({ ...n, extensions })),
      }));
    });
  }

  // Start once on entry, after commit. StrictMode can dispose its first mount before any request starts.
  const enter = useRef(() => {});
  useLayoutEffect(() => {
    enter.current = () => {
      if (topic.mode === 'concept' && !node) {
        const root = newNode(topic.title, topic.initialGoal);
        editTopic(current => current.conceptNodes.length ? current : { ...current, conceptNodes: [root], activeNodeId: root.id });
        return;
      }
      if (!ready) return;
      if (planning && !turns.length) {
        const firstPrompt = lessons.length
          ? '我想调整现有的学习路线。'
          : topic.exampleContent
            ? `我想结合我提供的实例「${topic.exampleSourceName || topic.title}」来学习${topic.userNote ? `（我的情况与需求：${topic.userNote}）` : ''}，请先聊聊最适合我的切入方向。`
            : '我想探索「' + topic.initialGoal + '」，我们先聊聊从哪里开始。';
        teach(firstPrompt, false);
      }
      if (!planning && isStaged && !lessons.length) generateRoadmap();
      if (node && !turns.length) teach(node.prompt === node.title ? '我想弄懂「' + node.title + '」。' : node.prompt, false);
      if (node && !node.extensions.length) suggestExtensions();
    };
  });
  useLayoutEffect(() => {
    setEntered(true);
    const timer = window.setTimeout(() => enter.current(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Keep the learner's reading scroll position undisturbed during and after AI streaming.

  useEffect(() => {
    if (!entry) return;
    let dragging = false;
    let settleTimer: number | undefined;

    function readFinalSelection() {
      if (dragging) return;
      const selected = window.getSelection();
      const range = selected?.rangeCount ? selected.getRangeAt(0) : undefined;
      const extracted = extractCleanSelectionData(selected);
      const root = range?.commonAncestorContainer;
      const el = root instanceof Element ? root : root?.parentElement;
      const article = el?.closest<HTMLElement>('[data-turn-id]');
      if (!range || !extracted || extracted.text.length < 1 || !article || !transcript.current?.contains(article)) {
        setSelection(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setSelection(null);
        return;
      }
      setSelection({
        text: extracted.text,
        speakText: extracted.speakText,
        speakKana: extracted.speakKana,
        isForeign: extracted.isForeign,
        x: rect.left + rect.width / 2,
        y: rect.top,
        bottom: rect.bottom,
        source: 'turn',
        sourceId: article.dataset.turnId,
      });
    }

    function onPointerDown(e: MouseEvent) {
      if ((e.target instanceof Element ? e.target : null)?.closest('.wl-selection-toolbar')) return;
      dragging = true;
      window.clearTimeout(settleTimer);
      setSelection(null);
    }

    function onPointerUp(e: MouseEvent) {
      if ((e.target instanceof Element ? e.target : null)?.closest('.wl-selection-toolbar')) return;
      dragging = false;
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(readFinalSelection, 16);
    }

    function onKeyUp(e: KeyboardEvent) {
      if (!e.shiftKey && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(readFinalSelection, 16);
    }

    function onSelectionChange() {
      // Never pop up or chase the cursor while dragging; hide if collapsed, or show after touch long-press settle
      if (dragging) return;
      const text = window.getSelection()?.toString().trim() || '';
      if (!text) {
        setSelection(null);
        return;
      }
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(readFinalSelection, 280);
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('mouseup', onPointerUp);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      window.clearTimeout(settleTimer);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('mouseup', onPointerUp);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('selectionchange', onSelectionChange);
      window.CSS?.highlights?.delete(markName);
    };
  }, [entry?.id, markName]);

  function highlight(sel: SelectionMenuState) {
    const selected = window.getSelection();
    if (selected?.rangeCount && typeof Highlight !== 'undefined' && window.CSS?.highlights) {
      const marks = CSS.highlights.get(markName) ?? new Highlight();
      marks.add(selected.getRangeAt(0).cloneRange());
      CSS.highlights.set(markName, marks);
    } else if (sel.sourceId) {
      const id = sel.sourceId;
      setMarkedQuotes(prev => ({ ...prev, [id]: [...new Set([...(prev[id] ?? []), sel.text])] }));
    }
    selected?.removeAllRanges();
    setSelection(null);
  }

  function askBranch(branch: SideBranch, userMessage: string, showUser = true) {
    if (!entry || !userMessage.trim()) return;
    const anchor = turns.find(t => t.id === branch.anchorTurnId);
    const contextSnippet = [topic.title, entry.title, lesson?.brief || node?.prompt, anchor?.userText,
      ...(anchor?.blocks.flatMap(b => b.t === 'text' ? [b.md] : []) ?? [])].join('\n');
    stream(buildSideBranchPrompt({ contextSnippet, branch, profile, userMessage, language }), showUser ? userMessage : undefined, branch.id);
  }

  function openBranch(sel: SelectionMenuState) {
    if (!entry) return;
    if (!ready) return onOpenSettings();
    stop('branch');
    const branch: SideBranch = { id: createId('branch'), title: sel.text.slice(0, 32), anchorText: sel.text,
      anchorSource: sel.source, anchorTurnId: sel.sourceId, createdAt: Date.now(), turns: [] };
    editEntry(current => ({ branches: [branch, ...current.branches] }));
    setActiveBranch(branch.id);
    setDrawer(true);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    if (db.settings.memory?.enabled !== false && sel.text.trim().length <= 24) {
      upsertMemories(
        extractLocalMemorySignals({
          subject: topic.domain || topic.title || '自由探索',
          conceptNames: [sel.text.trim()],
          outcome: 'weak',
          detail: `在自由探索「${entry.title}」中划词追问「${sel.text.trim()}」`,
          sourceRef: {
            sourceExploreTopicId: topic.id,
            sourceLessonId: entry.id,
            sourceLabel: `${topic.title} · ${entry.title}`,
          },
        })
      );
    }
    askBranch(branch, '请结合当前讲解，解释我划出的这段话。', false);
  }

  function selectLesson(id: string) {
    // Keep the learner smoothly in 「教学」 view when switching chapters in the sidebar (never jump back to 「学习计划」!)
    setRoomView('teach');
    setMobileSidebarOpen(false);
    editTopic(current => ({ ...current, activeLessonId: id }));
  }

  function addLesson(explicitTitle?: string) {
    const title = (typeof explicitTitle === 'string' ? explicitTitle : custom).trim();
    if (!title) return;
    const lastId = lessons.at(-1)?.id;
    const addition = newLesson(title, title, lastId ? [lastId] : undefined);
    const personal: RoadmapStage = { id: createId('custom'), title: '我追加的微课', goal: '', lessons: [addition] };
    editTopic(current => {
      const existing = current.stages.find(s => s.id.startsWith('custom_'));
      const stages = existing ? mapById(current.stages, existing.id, s => ({ ...s, lessons: [...s.lessons, addition] }))
        : [...current.stages, personal];
      return { ...current, stages, activeLessonId: addition.id };
    });
    if (typeof explicitTitle !== 'string') setCustom('');
  }

  function toggleLessonMastered(lessonId: string) {
    editTopic(current => ({
      ...current,
      stages: current.stages.map(s => ({
        ...s,
        lessons: mapById(s.lessons, lessonId, l =>
          l.status === 'completed'
            ? { ...l, status: 'not_started', skipped: false }
            : { ...l, status: 'completed', skipped: true }
        ),
      })),
    }));
  }

  function extend(extension: ConceptExtension) {
    if (!node) return;
    const child = newNode(extension.title, extension.description, node.id);
    editTopic(current => {
      const existing = current.conceptNodes.find(n => n.parentId === node.id && n.title === child.title);
      return existing ? { ...current, activeNodeId: existing.id }
        : { ...current, conceptNodes: [...current.conceptNodes, child], activeNodeId: child.id };
    });
  }

  const saveModel: RichBlockProps['onSaveModel'] = payload => {
    const existing = db.mentalModels.find(m => m.title === payload.title);
    if (existing) {
      deleteMentalModel(existing.id);
      return;
    }
    addMentalModel({
      ...payload,
      id: createId('model'),
      subject: topic.domain || topic.title,
      sourceExploreTopicId: topic.id,
      sourceStageId: stage?.id,
      sourceLessonId: entry?.id,
      createdAt: Date.now(),
      reviewSchedule: createInitialReviewSchedule(),
    });
  };

  function toggleBookmarkStage(targetStage: RoadmapStage) {
    const existing = db.mentalModels.find(
      (m) => m.kind === 'explore-stage' && m.sourceExploreTopicId === topic.id && m.sourceStageId === targetStage.id
    );
    if (existing) {
      deleteMentalModel(existing.id);
      return;
    }
    addMentalModel({
      id: createId('model'),
      title: `${topic.title} · ${targetStage.title}`,
      subject: topic.domain || '自由探索',
      summary: targetStage.goal || `包含 ${targetStage.lessons.length} 节微课的学习阶段`,
      kind: 'explore-stage',
      stageGoal: targetStage.goal,
      stageLessons: targetStage.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        brief: l.brief,
        status: l.status,
      })),
      sourceExploreTopicId: topic.id,
      sourceStageId: targetStage.id,
      sourceLessonId: targetStage.lessons[0]?.id,
      createdAt: Date.now(),
      reviewSchedule: createInitialReviewSchedule(),
    });
  }

  const savedEntryCard = entry
    ? db.mentalModels.find(
        (m) =>
          m.kind === 'explore-lesson' &&
          m.sourceExploreTopicId === topic.id &&
          m.sourceLessonId === entry.id
      )
    : undefined;

  function toggleBookmarkEntry() {
    if (!entry) return;
    if (savedEntryCard) {
      deleteMentalModel(savedEntryCard.id);
      return;
    }
    const latestMastery = [...entry.turns]
      .reverse()
      .flatMap((turn) => (Array.isArray(turn.blocks) ? turn.blocks : []))
      .find((b) => b.t === 'mastery_ready');
    const takeaway =
      latestMastery && latestMastery.t === 'mastery_ready' ? latestMastery.summary : undefined;
    addMentalModel({
      id: createId('model'),
      title: `${topic.title} · ${entry.title}`,
      subject: topic.domain || '自由探索',
      summary: lesson?.brief || node?.prompt || entry.title,
      kind: 'explore-lesson',
      keyTakeaway: takeaway,
      sourceExploreTopicId: topic.id,
      sourceStageId: stage?.id,
      sourceLessonId: entry.id,
      createdAt: Date.now(),
      reviewSchedule: createInitialReviewSchedule(),
    });
  }

  function submit() {
    if (!draft.trim() || busy.main || busy.roadmap || !ready) return;
    teach(draft);
    setDraft('');
  }

  if (!entered) return null;

  const header = <header className="wl-study-topbar">
    <div className="wl-study-topbar-left">
      <button className={`${ghost} wl-study-back-btn`} onClick={onBack} style={{ flexShrink: 0 }} title={t.backToLobby}>
        <ArrowLeft size={15} />
        <span className="wl-hide-mobile-label">{t.backToLobby}</span>
      </button>
      {!planning && (topic.mode === 'concept' || roomView === 'teach') && (
        <button
          type="button"
          className="wl-btn wl-btn-soft wl-btn-sm wl-mobile-only-btn"
          style={{ flexShrink: 0 }}
          onClick={() => setMobileSidebarOpen((v) => !v)}
        >
          <BookOpen size={13} />
          <span>{topic.mode === 'concept' ? '足迹' : '章节'}</span>
        </button>
      )}
      <strong className="wl-study-topbar-title" title={topic.title}>{topic.title}</strong>
      {!planning && <span className="wl-tag wl-hide-mobile-label" style={{ flexShrink: 0 }}>{topic.domain || '自由探索'}</span>}
    </div>

    <div className="wl-study-topbar-actions">
      {planning ? <>
        {lessons.length > 0 && <button className={ghost}
          onClick={() => { editTopic(current => ({ ...current, planningPhase: 'active' })); setRoomView('plan'); }}>回到已有计划</button>}
        <button className={coPlanProgress.readyToGenerate ? primary : soft} disabled={!!busy.roadmap || !!busy.main || !ready}
          onClick={generateRoadmap}>
          {busy.roadmap
            ? '正在生成计划图谱…'
            : coPlanProgress.readyToGenerate
              ? '按这份画像生成可视化学习计划'
              : '跳过摸底 · 直接生成'}
        </button>
      </> : <>
        {isStaged && lessons.length > 0 && (
          <div className="wl-seg-group" role="tablist" aria-label="计划与教学视图切换" style={{ padding: 3 }}>
            <button
              type="button"
              role="tab"
              aria-selected={roomView === 'plan'}
              className={`wl-seg-btn ${roomView === 'plan' ? 'active' : ''}`}
              style={{ padding: '4px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={() => setRoomView('plan')}
            >
              {roomView === 'plan' && <SpringPillBg layoutId="wl-seg-explore-room-view" />}
              <Network size={13} />
              <span>学习计划</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={roomView === 'teach'}
              className={`wl-seg-btn ${roomView === 'teach' ? 'active' : ''}`}
              style={{ padding: '4px 12px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={() => setRoomView('teach')}
            >
              {roomView === 'teach' && <SpringPillBg layoutId="wl-seg-explore-room-view" />}
              <BookOpen size={13} />
              <span>教学</span>
            </button>
          </div>
        )}
        {foreignLang && (
          <button
            type="button"
            className={soft}
            onClick={() => {
              if (foreignLang === 'ja-JP') {
                const cur = effSpeech.furiganaPosition || 'inline';
                const nextPos = cur === 'inline' ? 'under' : cur === 'under' ? 'over' : 'inline';
                updateSettings(prev => ({
                  ...prev,
                  speech: { ...normalizeSpeechSettings(prev.speech), furiganaPosition: nextPos },
                }));
              } else {
                onOpenSettings();
              }
            }}
            title={
              foreignLang === 'ja-JP'
                ? '点击循环切换日语假名样式（括号行内 / 汉字下方 / 汉字上方）'
                : '前往配置外语朗读人声'
            }
          >
            <Volume2 size={13} />
            <span>
              {foreignLang === 'ja-JP'
                ? `假名：${(effSpeech.furiganaPosition || 'inline') === 'inline' ? '括号行内' : effSpeech.furiganaPosition === 'over' ? '汉字上方' : '汉字下方'}`
                : `${getLangDisplayName(foreignLang)}词句朗读`}
            </span>
          </button>
        )}
        {!planning && (topic.mode === 'concept' || roomView === 'teach') && (
          <button
            type="button"
            className={effectiveDepth === 'deep' ? soft : ghost}
            onClick={toggleExploreDepth}
            title={
              effectiveDepth === 'deep'
                ? '当前为「深度科普漫游」（连贯讲透渊源、减少选择题打断），点击切为「小步互动」'
                : '当前为「小步互动」（每步快问快答），点击切回「深度科普漫游」'
            }
          >
            <Sparkles size={13} />
            <span>{effectiveDepth === 'deep' ? '深讲漫游' : '小步互动'}</span>
          </button>
        )}
        {topic.mode === 'concept' ? <button className={soft} disabled={!!busy.roadmap || !ready}
          onClick={generateRoadmap}>{busy.roadmap ? '正在生成计划图谱…' : '升级为学习计划'}</button>
          : <button className={ghost} onClick={() => editTopic(current => ({ ...current, planningPhase: 'co_plan' }))} title="重新摸底并调整学习计划">调计划</button>}
        {entry && roomView === 'teach' && lesson && (
          <button
            type="button"
            className={lesson.status === 'completed' ? soft : ghost}
            onClick={() => toggleLessonMastered(lesson.id)}
            title={lesson.status === 'completed' ? '本节已标记完成（点击可恢复学习中）' : '标记学完本节并更新学习计划进度'}
          >
            <CheckCircle2 size={14} color={lesson.status === 'completed' ? 'var(--ok)' : undefined} />
            <span>{lesson.status === 'completed' ? '本节已完成' : '学完本节'}</span>
          </button>
        )}
        {entry && roomView === 'teach' && (
          <button
            type="button"
            className={savedEntryCard ? soft : ghost}
            onClick={toggleBookmarkEntry}
            title={savedEntryCard ? '已收藏到思维模型库（点击取消）' : '收藏本节到思维模型库以便定期复习'}
          >
            {savedEntryCard ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
            <span>{savedEntryCard ? '已收进模型库' : '收藏本节'}</span>
          </button>
        )}
        {entry && roomView === 'teach' && turns.length > 0 && (
          <button
            type="button"
            className="wl-btn wl-btn-ok wl-btn-sm"
            onClick={() => {
              setVerifyTab('feynman');
              setVerifyOpen(true);
            }}
            title="用自己的话复述或做一道迁移变式微测来检验巩固"
          >
            <Award size={14} />
            <span>检验巩固</span>
          </button>
        )}
        {entry && roomView === 'teach' && turns.length > 0 && (
          <button
            type="button"
            className={ghost}
            onClick={handleExportExploreMd}
            title="导出本节讲解为 Markdown 笔记"
          >
            <FileDown size={14} />
            <span>导出笔记</span>
          </button>
        )}
        {entry && roomView === 'teach' && <button className={ghost} aria-expanded={drawer} onClick={() => setDrawer(!drawer)}><GitBranch size={15} />{t.sideBranchBtn}</button>}
      </>}
    </div>

    <div className="wl-study-topbar-mobile-right">
      {planning ? (
        <button
          type="button"
          className={`wl-btn ${coPlanProgress.readyToGenerate ? 'wl-btn-primary' : 'wl-btn-soft'} wl-btn-sm`}
          disabled={!!busy.roadmap || !!busy.main || !ready}
          onClick={generateRoadmap}
        >
          {busy.roadmap ? '生成中…' : coPlanProgress.readyToGenerate ? '生成计划' : '跳过摸底'}
        </button>
      ) : (
        <>
          {isStaged && lessons.length > 0 && (
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              onClick={() => setRoomView(roomView === 'plan' ? 'teach' : 'plan')}
            >
              {roomView === 'plan' ? <BookOpen size={13} /> : <Network size={13} />}
              <span>{roomView === 'plan' ? '教学' : '计划'}</span>
            </button>
          )}
          {entry && roomView === 'teach' && (
            <button
              type="button"
              className={`wl-btn wl-btn-sm ${drawer ? 'wl-btn-soft' : 'wl-btn-ghost'}`}
              aria-expanded={drawer}
              onClick={() => setDrawer(!drawer)}
            >
              <GitBranch size={14} />
              <span>侧栏{entry.branches.length > 0 ? `(${entry.branches.length})` : ''}</span>
            </button>
          )}
          <button
            type="button"
            className={`wl-win-btn wl-mobile-more-trigger ${mobileMoreOpen ? 'active' : ''}`}
            aria-label="更多探索操作"
            aria-expanded={mobileMoreOpen}
            onClick={() => setMobileMoreOpen(v => !v)}
          >
            <MoreHorizontal size={17} />
          </button>
        </>
      )}
    </div>

    {mobileMorePresence.mounted && !planning && (
      <>
        <div
          className="wl-mobile-more-backdrop"
          data-motion-state={mobileMorePresence.state}
          aria-hidden="true"
          onClick={() => setMobileMoreOpen(false)}
        />
        <div
          className="wl-mobile-more-menu"
          data-motion-state={mobileMorePresence.state}
          role="menu"
          aria-label="更多探索操作"
        >
          {topic.mode === 'concept' ? (
            <button
              type="button"
              role="menuitem"
              className="wl-mobile-more-item"
              disabled={!!busy.roadmap || !ready}
              onClick={() => {
                setMobileMoreOpen(false);
                generateRoadmap();
              }}
            >
              <Network size={15} />
              <span>升级为学习计划</span>
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="wl-mobile-more-item"
              onClick={() => {
                setMobileMoreOpen(false);
                editTopic(current => ({ ...current, planningPhase: 'co_plan' }));
              }}
            >
              <Network size={15} />
              <span>重新摸底调整学习计划</span>
            </button>
          )}
          {(topic.mode === 'concept' || roomView === 'teach') && (
            <button
              type="button"
              role="menuitem"
              className="wl-mobile-more-item"
              onClick={() => {
                toggleExploreDepth();
                setMobileMoreOpen(false);
              }}
            >
              <Sparkles size={15} />
              <span>{effectiveDepth === 'deep' ? '节奏：深度科普（点切小步）' : '节奏：小步互动（点切科普）'}</span>
            </button>
          )}
          {entry && roomView === 'teach' && lesson && (
            <button
              type="button"
              role="menuitem"
              className="wl-mobile-more-item"
              onClick={() => {
                toggleLessonMastered(lesson.id);
                setMobileMoreOpen(false);
              }}
            >
              <CheckCircle2 size={15} color={lesson.status === 'completed' ? 'var(--ok)' : undefined} />
              <span>{lesson.status === 'completed' ? '本节已完成（点击恢复）' : '标记学完本节'}</span>
            </button>
          )}
          {entry && roomView === 'teach' && (
            <button
              type="button"
              role="menuitem"
              className="wl-mobile-more-item"
              onClick={() => {
                toggleBookmarkEntry();
                setMobileMoreOpen(false);
              }}
            >
              {savedEntryCard ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
              <span>{savedEntryCard ? '已收进模型库（点击取消）' : '收藏本节到模型库'}</span>
            </button>
          )}
          {entry && roomView === 'teach' && turns.length > 0 && (
            <>
              <button
                type="button"
                role="menuitem"
                className="wl-mobile-more-item"
                onClick={() => {
                  setMobileMoreOpen(false);
                  handleExportExploreMd();
                }}
              >
                <FileDown size={15} />
                <span>导出本节 Markdown 笔记</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wl-mobile-more-item"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setVerifyTab('feynman');
                  setVerifyOpen(true);
                }}
              >
                <Award size={15} />
                <span>检验巩固（费曼/变式）</span>
              </button>
            </>
          )}
          {foreignLang === 'ja-JP' && (
            <button
              type="button"
              role="menuitem"
              className="wl-mobile-more-item"
              onClick={() => {
                const cur = effSpeech.furiganaPosition || 'inline';
                const nextPos = cur === 'inline' ? 'under' : cur === 'under' ? 'over' : 'inline';
                updateSettings(prev => ({
                  ...prev,
                  speech: { ...normalizeSpeechSettings(prev.speech), furiganaPosition: nextPos },
                }));
                setMobileMoreOpen(false);
              }}
            >
              <Volume2 size={15} />
              <span>切换假名样式（当前：{(effSpeech.furiganaPosition || 'inline') === 'inline' ? '括号行内' : effSpeech.furiganaPosition === 'over' ? '汉字上方' : '汉字下方'}）</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="wl-mobile-more-item"
            onClick={() => {
              setMobileMoreOpen(false);
              onOpenSettings();
            }}
          >
            <Volume2 size={15} />
            <span>语音与接口设置</span>
          </button>
        </div>
      </>
    )}
  </header>;

  const renderSidebar = (isMobileDrawer: boolean, motionState?: AnimatedPresenceState) => (
    <aside
      className={`wl-explore-sidebar ${isMobileDrawer ? 'is-mobile-open' : ''}`}
      data-motion-state={isMobileDrawer ? motionState : undefined}
      aria-label={node ? '概念足迹' : '学习路线'}
    >
    <div className="wl-pane-header">
      <strong>{topic.mode === 'concept' ? '探索足迹' : topic.mode === 'example' ? '实例学习路线' : '学习路线'}</strong>
      <button
        type="button"
        className="wl-win-btn wl-mobile-only-btn"
        aria-label="收起目录"
        onClick={() => setMobileSidebarOpen(false)}
      >
        <X size={15} />
      </button>
    </div>
    <div className="wl-question-scroll">
      {topic.exampleContent && (
        <div className="wl-example-ref-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <strong style={{ fontSize: '0.86rem', display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
              <FileCode2 size={14} color="var(--accent)" style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                参考实例 · {topic.exampleSourceName || '原实例'}
              </span>
            </strong>
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-xs"
              style={{ padding: '2px 8px' }}
              onClick={() => setShowExampleRef((v) => !v)}
            >
              {showExampleRef ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              <span>{showExampleRef ? '收起' : '展开'}</span>
            </button>
          </div>
          {topic.userNote && (
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
              <strong>我的需求：</strong>{topic.userNote}
            </div>
          )}
          <SmoothCollapse open={showExampleRef}>
            <pre className="wl-example-code">{topic.exampleContent}</pre>
          </SmoothCollapse>
        </div>
      )}
      {topic.mode === 'concept' ? <nav aria-label="已探索的概念" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {nodeTree(topic.conceptNodes).map(({ node: item, depth }) => (
          <button
            key={item.id}
            type="button"
            className={`wl-sidebar-item ${item.id === node?.id ? 'active' : ''}`}
            aria-current={item.id === node?.id ? 'page' : undefined}
            style={{ width: `calc(100% - ${Math.min(depth, 4) * 10}px)`, marginInlineStart: Math.min(depth, 4) * 10 }}
            onClick={() => {
              editTopic(current => ({ ...current, activeNodeId: item.id }));
              setMobileSidebarOpen(false);
            }}
          >
            <span className="wl-sidebar-item-title">
              {depth > 0 && <span aria-hidden="true" style={{ marginRight: 4 }}>↳</span>}
              {item.title}
            </span>
          </button>
        ))}
      </nav> : <>
        {topic.overview && <p style={{ ...muted, fontSize: '0.88rem', marginBottom: 14 }}>{topic.overview}</p>}
        {topic.stages.map(s => {
          const stageSaved = db.mentalModels.some(
            (m) => m.kind === 'explore-stage' && m.sourceExploreTopicId === topic.id && m.sourceStageId === s.id
          );
          return (
          <section key={s.id} style={{ marginBottom: 18 }}>
            <div className="wl-stage-head-row" style={{ marginBottom: 4 }}>
              <h3 style={{ fontSize: '0.96rem', margin: 0, lineHeight: 1.45, wordBreak: 'break-word', flex: 1, minWidth: 0 }}>{s.title}</h3>
              <button
                type="button"
                className={`wl-stage-bookmark-btn ${stageSaved ? 'saved' : ''}`}
                onClick={() => toggleBookmarkStage(s)}
                title={stageSaved ? '已将此阶段收进思维模型库（点击取消）' : '收藏本阶段到思维模型库'}
              >
                {stageSaved ? <BookmarkCheck size={12} /> : <Bookmark size={12} />}
                <span>{stageSaved ? '已收藏' : '收藏阶段'}</span>
              </button>
            </div>
            {s.goal && <p style={{ ...muted, fontSize: '0.83rem', marginBottom: 8 }}>{s.goal}</p>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {s.lessons.map(l => (
                <button
                  key={l.id}
                  type="button"
                  className={`wl-sidebar-item ${l.id === lesson?.id ? 'active' : ''}`}
                  aria-current={l.id === lesson?.id ? 'step' : undefined}
                  onClick={() => selectLesson(l.id)}
                >
                  <span className="wl-sidebar-item-title">{l.title}</span>
                  <span className={`wl-sidebar-item-status ${l.status === 'completed' ? 'done' : l.status === 'learning' ? 'learning' : ''}`}>
                    {l.status === 'completed' ? '✓ 已完成' : l.status === 'learning' ? '进行中' : '未开始'}
                  </span>
                </button>
              ))}
            </div>
          </section>
          );
        })}
        {lessons.length > 0 && <div style={{ ...stack, marginTop: 20 }}>
          <label htmlFor="wl-extra-lesson" style={{ fontSize: '0.88rem', fontWeight: 600 }}>想在路线上添一节？</label>
          <AutoGrowField
            id="wl-extra-lesson"
            minRows={1}
            submitOnEnter
            modalTitle="写下想学的微课"
            value={custom}
            placeholder="写下想学的微课"
            onChange={setCustom}
            onSubmit={() => addLesson()}
          />
          <button type="button" className={soft} disabled={!custom.trim()} onClick={() => addLesson()}>追加微课</button>
        </div>}
      </>}
    </div>
  </aside>
  );

  const extensions = node && <section className="wl-ext-section" aria-label="延申探索" style={stack}>
    <h3 style={{ fontSize: '1.05rem', marginBottom: 0 }}>由此延申探索 · 全凭兴趣选择</h3>
    {busy.extensions && <p role="status" style={muted}>正在寻找相邻的概念…</p>}
    {errors.extensions && <p role="alert">{errors.extensions}</p>}
    <div className="wl-ext-grid">{node.extensions.map(item => <button key={item.id} className="wl-ext-card"
      disabled={!ready} onClick={() => extend(item)}>
      <span className="wl-tag accent" style={{ alignSelf: 'flex-start' }}>{item.angle}</span>
      <strong>{item.title}</strong><span className="wl-ext-desc" style={muted}>{item.description}</span>
    </button>)}</div>
    <div className="wl-ext-actions" style={row}>
      <button className="wl-btn wl-btn-soft wl-btn-sm" disabled={!ready || !!busy.extensions} onClick={suggestExtensions}>换一批延申方向</button>
      <button className="wl-btn wl-btn-ghost wl-btn-sm" onClick={onBack}>暂不延申，回到探索大厅</button>
    </div>
  </section>;

  const teaching = <section className="wl-teach-pane" style={{ flex: 1 }} aria-label={planning ? '路线共创对话' : '探索讲解'}>
    <div className="wl-teach-scroll-host">
      <div className="wl-teach-scroll" ref={scroll} onScroll={() => {
      syncScrollNav();
      if (selection) setSelection(null);
    }}>
      <div className="wl-teach-inner" ref={transcript}>
        <div><h2 style={{ margin: '0 0 8px', fontSize: '1.25rem' }}>{planning ? 'AI 引导摸底 · 一起定制学习计划' : entry?.title || (topic.mode === 'concept' ? topic.title : '拟定学习计划')}</h2>
          <p style={muted}>{planning ? '通过 3 轮轻松点选与微试探定位你的真实起点与卡点，不提前讲课、专为你定制路线。' : lesson?.brief || (node?.prompt !== node?.title && node?.prompt)}</p></div>
        {planning && (
          <nav className="wl-coplan-stepper" aria-label="路线定制步骤">
            {[
              { id: 1 as const, label: '概貌定锚' },
              { id: 2 as const, label: '边界试探' },
              { id: 3 as const, label: '阻力校准' },
              { id: 4 as const, label: '专属画像' },
            ].map((item, idx) => {
              const isDone = coPlanProgress.step > item.id || (item.id === 4 && Boolean(busy.roadmap));
              const isActive = coPlanProgress.step === item.id;
              return (
                <React.Fragment key={item.id}>
                  <span
                    className={`wl-coplan-step ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                    aria-current={isActive ? 'step' : undefined}
                  >
                    {isDone ? <CheckCircle2 size={13} /> : <span className="wl-mono-num wl-coplan-step-num">0{item.id}</span>}
                    <span>{item.label}</span>
                  </span>
                  {idx < 3 && <ChevronRight size={13} className="wl-coplan-step-arrow" aria-hidden="true" />}
                </React.Fragment>
              );
            })}
          </nav>
        )}
        {!ready && <KeyHint onOpenSettings={onOpenSettings} />}
        {!planning && foreignLang && <VoiceOnboardingCard lang={foreignLang} onOpenSettings={onOpenSettings} />}
        {!planning && !handoffDismissed && entry?.handoffNote && turns.length >= 2 && !busy.main && (
          <div className="wl-handoff-strip" role="note">
            <div className="wl-handoff-text">
              <strong>上次学到：</strong>
              <span><MathInline text={safeTruncateWithMath(entry.handoffNote.summary, 64)} foreignLang={foreignLang} /></span>
              <span className="wl-handoff-sep">·</span>
              <span className="wl-handoff-next">下一步：<MathInline text={safeTruncateWithMath(entry.handoffNote.nextFocus, 48)} foreignLang={foreignLang} /></span>
            </div>
            <button
              type="button"
              className="wl-win-btn"
              style={{ width: 22, height: 22, flexShrink: 0 }}
              onClick={() => setHandoffDismissed(true)}
              title="收起续学提示"
            >
              <X size={12} />
            </button>
          </div>
        )}
        {!planning && !entry && isStaged && (busy.roadmap
          ? <p role="status" className="wl-pulse">正在根据你的摸底结果构建可视化依赖图谱…</p>
          : <button className={primary} disabled={!ready} onClick={generateRoadmap}>生成可视化学习计划</button>)}
        {!turns.length && entry && <div><button className={soft} disabled={!ready || !!busy.main}
          onClick={() => teach(lesson ? '请带我开始这一节。' : '我想弄懂「' + node?.title + '」。', false)}>
          {lesson ? '开始这一节' : '开始概念讲解'}</button></div>}
        {(() => {
          const lastAiTurnId = [...turns].reverse().find(t => t.role === 'assistant')?.id;
          return turns.map((turn, tIdx) => {
          if (turn.role === 'user') {
            return (
              <div key={turn.id} className="wl-chat-msg-wrap is-user">
                <div className="wl-turn-user" data-turn-id={turn.id}>
                  <MathInline text={turn.userText || ''} foreignLang={foreignLang} />
                  {markedQuotes[turn.id]?.map(quote => <mark className="wl-focus-mark" key={quote}>{quote}</mark>)}
                </div>
                {!planning && (
                  <TurnActionBar
                    role="user"
                    copyText={turn.userText || ''}
                    disabled={!!busy.main || !!busy.roadmap}
                    onEditResend={() => handleEditExploreUserTurn(tIdx)}
                  />
                )}
              </div>
            );
          }
          const nextUserTurn = turns.slice(tIdx + 1).find(t => t.role === 'user');
          const isAnswered = Boolean(nextUserTurn);
          const nonCheckBlocks = turn.blocks.filter(b => b.t !== 'check');
          const checkBlocks = turn.blocks.filter((b): b is CheckBlock => b.t === 'check');
          return (
            <article key={turn.id} className="wl-turn-ai" data-turn-id={turn.id} ref={turn.id === lastAiTurnId ? lastTurn : undefined}>
              {turn.memoryRecall && (
                <MemoryRecallPill
                  recall={turn.memoryRecall}
                  reExplainDisabled={Boolean(busy.main || busy.roadmap || !ready)}
                  onReExplainConcept={
                    !planning
                      ? (concept) =>
                          teach(
                            `关于「${concept}」这块基础我其实还没完全掌握，请不要跳过，帮我补充细讲清楚。`,
                            true
                          )
                      : undefined
                  }
                />
              )}
              {turn.blocks.length === 0 && turn.streaming && <span className="wl-pulse" role="status">正在落笔…</span>}
              {nonCheckBlocks.map((block, i) => (
                <RichBlock
                  key={i}
                  block={block}
                  contextLang={foreignLang}
                  disabled={Boolean(turn.streaming)}
                  onSaveModel={entry ? saveModel : undefined}
                  savedTitles={savedTitles}
                  onOpenVerify={entry ? () => { setVerifyTab('feynman'); setVerifyOpen(true); } : undefined}
                  onPracticeSimilar={entry ? () => { setVerifyTab('quiz'); setVerifyOpen(true); } : undefined}
                  onNextStep={next ? () => selectLesson(next.id) : undefined}
                  nextStepLabel={next ? `继续下一节 · ${next.title}` : undefined}
                  onViewPlan={isStaged && lessons.length > 0 ? () => setRoomView('plan') : undefined}
                  viewPlanLabel="查看学习计划进度"
                  masteryHeading={lesson ? `已学完本节 · 「${lesson.title}」` : '本概念的核心机制已经清晰掌握啦'}
                />
              ))}
              {checkBlocks.length > 0 && (
                <TurnCheckGroup
                  turnId={turn.id}
                  checks={checkBlocks}
                  isAnswered={isAnswered}
                  answeredUserText={nextUserTurn?.userText}
                  disabled={Boolean(turn.streaming) || !ready || !!busy.main || !!busy.roadmap}
                  contextLang={foreignLang}
                  onSubmitAnswers={ready && !busy.main && !busy.roadmap ? teach : undefined}
                />
              )}
              {markedQuotes[turn.id]?.map(quote => <mark className="wl-focus-mark" key={quote}>{quote}</mark>)}
              {turn.error && <div role="status" style={muted}>{turn.error}
                {turn.id === turns.at(-1)?.id && <button className={ghost} disabled={!ready || !!busy.main || !!busy.roadmap}
                  onClick={() => teach('请从刚才的地方接着讲。')}>继续讲解</button>}</div>}
              {!turn.streaming && !planning && turn.blocks.length > 0 && (
                <TurnActionBar
                  role="assistant"
                  copyText={extractTurnPlainText(turn)}
                  disabled={!ready || !!busy.main || !!busy.roadmap}
                  onRegenerate={() => handleRegenerateTurn(tIdx, false)}
                  onRephrase={() => handleRegenerateTurn(tIdx, true)}
                />
              )}
            </article>
          );
        });
        })()}
        {planning && coPlanProgress.readyToGenerate && !busy.main && (
          <section ref={coPlanReadyRef} className="wl-coplan-ready-card wl-card" aria-live="polite">
            <div className="wl-coplan-ready-copy">
              <strong style={{ fontSize: '0.98rem' }}>专属学习画像已就绪 · 立即按此方向生成可视化学习计划</strong>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
                我们将避开你已稳固的基础，直击刚刚探出的核心盲点与真实场景为你搭建阶段依赖图谱。
              </span>
            </div>
            <button
              type="button"
              className="wl-btn wl-btn-primary wl-coplan-ready-cta"
              disabled={!!busy.roadmap || !ready}
              onClick={generateRoadmap}
            >
              <Network size={15} />
              <span>{busy.roadmap ? '正在生成计划图谱…' : '按这份画像生成可视化学习计划'}</span>
              <ArrowRight size={14} />
            </button>
          </section>
        )}
        {lesson?.status === 'completed' && !turns.some(t => t.blocks.some(b => b.t === 'mastery_ready')) && (
          <section className="wl-mastery-card wl-chapter-done-card" aria-live="polite">
            <div>
              <strong>已学完本节 · 「{lesson.title}」</strong>
              <p style={{ margin: '5px 0 0', fontSize: '0.86rem', color: 'var(--ink-2)', lineHeight: 1.6 }}>
                已为你同步点亮学习计划进度（{lessons.filter(l => l.status === 'completed').length} / {lessons.length}）。接下来想查看当前在「学习计划」中的进度，还是直接继续学习？
              </p>
            </div>
            <div className="wl-mastery-actions">
              <button
                type="button"
                className="wl-btn wl-btn-ok wl-btn-sm"
                onClick={() => {
                  setVerifyTab('feynman');
                  setVerifyOpen(true);
                }}
              >
                <Award size={14} />
                <span>费曼复述 / 变式微测</span>
              </button>
              {next && (
                <button type="button" className="wl-btn wl-btn-primary wl-btn-sm" onClick={() => selectLesson(next.id)}>
                  继续下一节 · {next.title}
                </button>
              )}
              <button type="button" className="wl-btn wl-btn-soft wl-btn-sm" onClick={() => setRoomView('plan')}>
                <Network size={14} />
                <span>{next ? '查看学习计划进度' : '查看完整学习计划图谱'}</span>
              </button>
            </div>
          </section>
        )}
        {extensions}
      </div>
    </div>
    {(scrollNav.top || scrollNav.bottom) && (
      <div className="wl-scroll-jump-stack" aria-label="快捷滚动定位">
        {scrollNav.top && (
          <button
            type="button"
            className="wl-scroll-jump-btn"
            title="回到顶部回顾"
            aria-label="回到顶部"
            onClick={() => scroll.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <ArrowUp size={15} />
          </button>
        )}
        {scrollNav.bottom && (
          <button
            type="button"
            className="wl-scroll-jump-btn"
            title="直达底部继续"
            aria-label="直达底部"
            onClick={() => {
              const el = scroll.current;
              if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
            }}
          >
            <ArrowDown size={15} />
          </button>
        )}
      </div>
    )}
    </div>
    {(planning || entry) && (
      <div className="wl-composer-wrap">
        {!planning && dynamicHints.length > 0 && (
          <QuickHintsBar hints={dynamicHints} disabled={!!busy.main || !ready} onSelect={(q) => teach(q)} />
        )}
        <AutoGrowComposer
          enableExpandModal
          value={draft}
          onChange={setDraft}
          onSubmit={submit}
          ariaLabel="写下你的想法或追问"
          placeholder={planning ? '也可以直接说说你的真实卡点或经历…' : '写下你的想法，或问一句还没弄懂的地方…'}
          canSend={ready && !busy.roadmap && Boolean(draft.trim())}
          streaming={Boolean(busy.main)}
          onStop={() => stop('main')}
          stopTitle="暂停讲解"
          sendTitle="发送"
        />
      </div>
    )}
  </section>;

  return <main className="wl-study-shell">
    {header}
    {(speechState.notice || speechState.error) && (
      <div className={`wl-speech-banner ${speechState.error ? 'is-error' : ''}`} role="status">
        <Volume2 size={14} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1 }}>{speechState.error || speechState.notice}</span>
        <button type="button" className="wl-btn wl-btn-soft wl-btn-sm" onClick={onOpenSettings}>
          前往语音设置
        </button>
        <button type="button" className="wl-win-btn" onClick={() => speechController.clearNotice()} title="关闭提示">
          <X size={14} />
        </button>
      </div>
    )}
    {errors.roadmap && <div className="wl-pane-header" role="alert">{errors.roadmap}</div>}
    {planning ? teaching : (
      <div className="wl-subview-stage">
        {(() => {
          const showingPlan = isStaged && lessons.length > 0 && roomView === 'plan';
          return (
            <TransitionStage
              stageKey={showingPlan ? 'explore-view-plan' : 'explore-view-teach'}
              className={
                showingPlan
                  ? 'wl-subview-pane wl-room-view-plan wl-room-view-switch'
                  : `wl-subview-pane wl-explore-workspace wl-room-teach-enter${drawer && entry && !branchFloating ? '' : ' no-branch'}`
              }
              style={showingPlan ? undefined : ({ '--branch-w': `${branchWidth}px` } as React.CSSProperties)}
              dir={showingPlan ? 'backward' : 'forward'}
              kind="tab"
              latestSignalRef={roomViewSignalRef}
              animated={allowRoomMotion && roomViewSwitchNonce > 0}
              exitAnimated={allowRoomMotion}
              enterMs={Math.round(roomTiming.enterSec * 1000)}
              exitMs={Math.round(roomTiming.exitSec * 1000)}
              travelPx={roomTiming.distancePx}
            >
              {showingPlan ? (
                <LearningPlanGraph
                  topic={topic}
                  activeLessonId={lesson?.id}
                  onEnterLesson={(lessonId) => {
                    selectLesson(lessonId);
                    setRoomView('teach');
                  }}
                  onToggleMastered={toggleLessonMastered}
                  onAddLesson={(newTitle) => addLesson(newTitle)}
                />
              ) : (
                <>
      {mobileSidebarPresence.mounted && typeof document !== 'undefined'
        ? createPortal(
            <>
              <div
                className="wl-mobile-drawer-backdrop"
                data-motion-state={mobileSidebarPresence.state}
                aria-hidden="true"
                onClick={() => setMobileSidebarOpen(false)}
              />
              {renderSidebar(true, mobileSidebarPresence.state)}
            </>,
            document.body
          )
        : renderSidebar(false)}
      {teaching}
      <SideBranchDrawer
        open={Boolean(drawer && entry)}
        branches={entry?.branches || []}
        activeBranchId={activeBranch}
        contextLang={foreignLang}
        floating={branchFloating}
        onToggleFloating={() => setBranchFloating(v => !v)}
        dockWidth={branchWidth}
        defaultDockWidth={356}
        onResizeDockWidth={handleResizeBranchWidth}
        onSelectBranch={setActiveBranch}
        onCloseDrawer={() => setDrawer(false)}
        onDeleteBranch={id => {
          if (!entry) return;
          if (busy.branch === id) stop('branch');
          editEntry(current => ({ branches: current.branches.filter(b => b.id !== id) }));
          if (activeBranch === id) setActiveBranch(null);
        }}
        onToggleResolved={id => {
          if (!entry) return;
          editEntry(current => ({ branches: mapById(current.branches, id, b => ({ ...b, resolved: !b.resolved })) }));
        }}
        onSendInBranch={(id, message) => {
          if (!entry) return;
          const branch = entry.branches.find(b => b.id === id);
          if (branch) askBranch(branch, message);
        }}
        onStopStreaming={() => stop('branch')}
        streamingBranchId={busy.branch}
      />
      <SelectionToolbar
        selection={selection}
        onAskSide={openBranch}
        onHighlight={highlight}
        onDismiss={() => {
          setSelection(null);
          window.getSelection()?.removeAllRanges();
        }}
        onSpeak={(sel) => {
          const speakTarget = sel.speakText || sel.text;
          const inferredLang =
            foreignLang ||
            (/[\u3040-\u309F\u30A0-\u30FF]/.test(sel.speakKana || speakTarget)
              ? 'ja-JP'
              : /[\uAC00-\uD7AF]/.test(speakTarget)
                ? 'ko-KR'
                : /[\u0400-\u04FF]/.test(speakTarget)
                  ? 'ru-RU'
                  : 'en-US');
          void speechController.speakForeignPhrase({
            id: `sel-explore-${Date.now()}`,
            text: speakTarget,
            kanaReading: sel.speakKana,
            lang: inferredLang,
            settings: db.settings.speech,
          });
          setSelection(null);
        }}
      />
      <style>{'::highlight(' + markName + ') { background-color: var(--marker); color: var(--ink); }'}</style>
                </>
              )}
            </TransitionStage>
          );
        })()}
      </div>
    )}
    {entry && (
      <VerifyModal
        open={verifyOpen}
        initialTab={verifyTab}
        exploreTarget={{
          topicId: topic.id,
          entryId: entry.id,
          title: entry.title,
          subject: topic.domain || topic.title || '自由探索',
          contextText: exploreVerifyContext,
          feynmanAttempts: entry.feynmanAttempts || [],
          transferQuizzes: entry.transferQuizzes || [],
          onSaveFeynman: (attempt, isUpdate) => {
            editEntry(
              (curr) => ({
                feynmanAttempts: isUpdate
                  ? (curr.feynmanAttempts || []).some((a) => a.id === attempt.id)
                    ? (curr.feynmanAttempts || []).map((a) => (a.id === attempt.id ? attempt : a))
                    : [...(curr.feynmanAttempts || []), attempt]
                  : [...(curr.feynmanAttempts || []), attempt],
              }),
              attempt.verdict === 'mastered' ? 'completed' : undefined
            );
          },
          onSaveQuiz: (quiz, isUpdate) => {
            editEntry(
              (curr) => ({
                transferQuizzes: isUpdate
                  ? (curr.transferQuizzes || []).map((q) => (q.id === quiz.id ? quiz : q))
                  : [...(curr.transferQuizzes || []), quiz],
              }),
              quiz.passed ? 'completed' : undefined
            );
          },
        }}
        onClose={() => setVerifyOpen(false)}
      />
    )}
  </main>;
}

export const ExplorePage: React.FC<ExplorePageProps> = ({
  initialTopicId,
  initialMode,
  initialLessonId,
  initialGoal,
  onOpenSettings,
  onOpenModels,
  onOpenConceptCard,
  onActiveTopicChange,
  closeTopicSignal,
}) => {
  const { db, updateExploration } = useStore();
  const [openId, setOpenId] = useState(initialTopicId ?? null);
  const [roomViews, setRoomViews] = useState<Record<string, 'plan' | 'teach'>>(() =>
    initialTopicId && initialLessonId ? { [initialTopicId]: 'teach' } : {}
  );
  const [roomViewBackMap, setRoomViewBackMap] = useState<Record<string, 'plan' | 'teach' | undefined>>({});
  useLayoutEffect(() => {
    if (initialTopicId) setOpenId(initialTopicId);
  }, [initialTopicId]);

  const prevCloseSignalRef = useRef(closeTopicSignal ?? 0);
  useEffect(() => {
    const nextSignal = closeTopicSignal ?? 0;
    if (nextSignal > prevCloseSignalRef.current) {
      prevCloseSignalRef.current = nextSignal;
      setOpenId(null);
    }
  }, [closeTopicSignal]);

  const topic = db.explorations.find(item => item.id === openId);
  useEffect(() => {
    onActiveTopicChange?.(Boolean(topic));
    return () => onActiveTopicChange?.(false);
  }, [Boolean(topic), onActiveTopicChange]);

  const appliedInitialJumpRef = useRef('');
  useEffect(() => {
    if (!initialTopicId || !initialLessonId) return;
    const jumpSig = `${initialTopicId}::${initialLessonId}`;
    if (appliedInitialJumpRef.current === jumpSig) return;
    const target = db.explorations.find((item) => item.id === initialTopicId);
    if (!target) return;
    const hasLesson = target.stages.some((s) => s.lessons.some((l) => l.id === initialLessonId));
    const hasNode = target.conceptNodes.some((n) => n.id === initialLessonId);
    if (hasLesson) {
      appliedInitialJumpRef.current = jumpSig;
      setRoomViews((prev) => ({ ...prev, [target.id]: 'teach' }));
      if (target.activeLessonId !== initialLessonId || target.planningPhase !== 'active') {
        updateExploration(target.id, (curr) => ({ ...curr, activeLessonId: initialLessonId, planningPhase: 'active' }));
      }
    } else if (hasNode) {
      appliedInitialJumpRef.current = jumpSig;
      if (target.activeNodeId !== initialLessonId) {
        updateExploration(target.id, (curr) => ({ ...curr, activeNodeId: initialLessonId }));
      }
    }
  }, [initialTopicId, initialLessonId, db.explorations, updateExploration]);

  const effAppearance = normalizeAppearance(db.settings.appearance);
  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const allowMotion = effAppearance.ambientMotion !== false && !reducedMotion;
  const isMobileView =
    isMobileNative() ||
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 760px)').matches));
  const subTiming = computePageTransitionTiming(effAppearance.transitionMs, allowMotion, isMobileView);
  const [lobbyRoomSwitchNonce, setLobbyRoomSwitchNonce] = useState(0);
  const prevInTopicRef = useRef(Boolean(topic));
  useLayoutEffect(() => {
    const inTopic = Boolean(topic);
    if (prevInTopicRef.current !== inTopic) {
      prevInTopicRef.current = inTopic;
      setLobbyRoomSwitchNonce((n) => n + 1);
    }
  }, [Boolean(topic)]);
  const lobbyRoomSignalRef = useRef<StageTransitionSignal>({
    dir: topic ? 'forward' : 'backward',
    kind: topic ? 'drill-in' : 'drill-out',
  });
  lobbyRoomSignalRef.current = {
    dir: topic ? 'forward' : 'backward',
    kind: topic ? 'drill-in' : 'drill-out',
  };
  const activeRoadmap = topic ? (topic.mode === 'roadmap' || topic.mode === 'example') && topic.planningPhase === 'active' : false;
  const stage = topic && activeRoadmap
    ? topic.stages.find(s => s.lessons.some(l => l.id === topic.activeLessonId))
      ?? topic.stages.find(s => s.lessons.length)
    : undefined;
  const lesson = stage?.lessons.find(l => l.id === topic?.activeLessonId) ?? stage?.lessons[0];
  const node = topic?.mode === 'concept'
    ? topic.conceptNodes.find(n => n.id === topic.activeNodeId) ?? topic.conceptNodes[0]
    : undefined;
  const allLessons = topic ? topic.stages.flatMap((s) => s.lessons) : [];
  const hasAnyTurns = allLessons.some((l) => l.turns.length > 0);
  const effectiveRoomView: 'plan' | 'teach' = topic
    ? roomViews[topic.id] ?? (activeRoadmap && allLessons.length > 0 && !hasAnyTurns ? 'plan' : 'teach')
    : 'teach';

  return (
    <div className="wl-subview-stage">
      <TransitionStage
        stageKey={!topic ? 'explore-lobby' : `explore-room:${topic.id}`}
        className="wl-subview-pane"
        dir={!topic ? 'backward' : 'forward'}
        kind={!topic ? 'drill-out' : 'drill-in'}
        latestSignalRef={lobbyRoomSignalRef}
        animated={allowMotion && lobbyRoomSwitchNonce > 0}
        exitAnimated={allowMotion}
        enterMs={Math.round(subTiming.enterSec * 1000)}
        exitMs={Math.round(subTiming.exitSec * 1000)}
        travelPx={subTiming.distancePx}
      >
        {!topic ? (
          <Lobby
            initialMode={initialMode}
            initialGoal={initialGoal}
            onOpen={setOpenId}
            onOpenSettings={onOpenSettings}
            onOpenModels={onOpenModels}
            onOpenConceptCard={onOpenConceptCard}
          />
        ) : (
          <Room
            key={[topic.id, topic.mode, topic.planningPhase, lesson?.id ?? node?.id].join('/')}
            topic={topic}
            stage={stage}
            lesson={lesson}
            node={node}
            roomView={effectiveRoomView}
            roomViewBackTarget={roomViewBackMap[topic.id]}
            onChangeRoomView={(nextView, recordBackFrom) => {
              setRoomViews((prev) => ({ ...prev, [topic.id]: nextView }));
              if (recordBackFrom && recordBackFrom !== nextView) {
                setRoomViewBackMap((prev) => ({ ...prev, [topic.id]: recordBackFrom }));
              }
            }}
            onConsumeRoomViewBack={() => {
              const target = roomViewBackMap[topic.id];
              if (!target) return;
              setRoomViews((prev) => ({ ...prev, [topic.id]: target }));
              setRoomViewBackMap((prev) => ({ ...prev, [topic.id]: undefined }));
            }}
            onBack={() => {
              setRoomViewBackMap((prev) => ({ ...prev, [topic.id]: undefined }));
              setOpenId(null);
            }}
            onOpenSettings={onOpenSettings}
          />
        )}
      </TransitionStage>
    </div>
  );
};
