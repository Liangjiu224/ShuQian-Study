import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SpringPillBg } from '../components/SpringPillBg';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  Bookmark,
  BookmarkCheck,
  BookMarked,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  FileDown,
  Image as ImageIcon,
  MessageSquareText,
  MoreHorizontal,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
  Zap,
} from '../components/ShuQianIcons';
import { AutoGrowComposer } from '../components/AutoGrowComposer';
import { MaterialReviewModal } from '../components/MaterialReviewModal';
import { MemoryRecallPill } from '../components/MemoryRecallPill';
import { QuickHintsBar } from '../components/QuickHintsBar';
import { MathInline, MathMarkdown, RichBlock } from '../components/RichBlock';
import { SelectionMenuState, SelectionToolbar } from '../components/SelectionToolbar';
import { SideBranchDrawer } from '../components/SideBranchDrawer';
import { SmoothCollapse } from '../components/SmoothCollapse';
import { useAnimatedPresence } from '../components/useAnimatedPresence';
import { TurnActionBar } from '../components/TurnActionBar';
import { TurnCheckGroup } from '../components/TurnCheckGroup';
import { VerifyModal } from '../components/VerifyModal';
import { VoiceOnboardingCard } from '../components/VoiceOnboardingCard';
import { streamChatCompletion } from '../core/ai/client';
import { parseTeachingOutput } from '../core/ai/jsonl-parser';
import {
  exportQuestionToMarkdown,
  extractTurnPlainText,
  sanitizeFileName,
} from '../core/export/markdown-export';
import { getDict } from '../core/i18n/translations';
import { createId } from '../core/ingest/queue';
import { useBackLayer } from '../core/navigation/back-stack';
import { triggerFileDownload } from '../core/store/backup';
import { createInitialReviewSchedule } from '../core/pedagogy/mastery';
import {
  evaluateMilestoneTrigger,
  getMaterialFinalReviewEligibility,
} from '../core/pedagogy/material-review';
import { isQuestionCompleted } from '../core/pedagogy/progress';
import {
  buildMemoryContextWithRecall,
  deriveLocalHandoffNote,
  distillTurnMemoriesWithAi,
  extractLocalMemorySignals,
  safeTruncateWithMath,
} from '../core/pedagogy/memory';
import { buildMainTeachingPrompt, buildSideBranchPrompt } from '../core/pedagogy/prompts';
import {
  computeSmartEntryScrollTop,
  resolveEffectiveTeachingDepth,
  shouldScrollToBottomOnEntry,
} from '../core/pedagogy/scroll-policy';
import {
  extractCleanSelectionData,
  inferStudyContextLang,
  isForeignLanguageStudy,
  speechController,
  useSpeechState,
} from '../core/speech/tts';
import { useStore } from '../core/store/store';
import {
  CheckBlock,
  DiagnosticResult,
  HintsBlock,
  MaterialReviewCheckpoint,
  MaterialReviewKind,
  MentalModelCard,
  QuestionItem,
  SideBranch,
  StudyMaterial,
  TeachingTurn,
} from '../core/types';

export const DEFAULT_STEM_WIDTH = 296;
const STEM_SNAP_STOPS = [260, 320, 400] as const;

/**
 * Clamps left pinned-question pane width and softly snaps near 260 / 320 / 400px (hold Alt to bypass snap).
 */
export function snapStemWidth(rawWidth: number, maxWidth: number, disableSnap = false): number {
  const safeMax = Math.max(240, maxWidth);
  const clamped = Math.min(safeMax, Math.max(220, Math.round(rawWidth)));
  if (disableSnap) return clamped;
  for (const stop of STEM_SNAP_STOPS) {
    if (stop <= safeMax && Math.abs(clamped - stop) <= 12) {
      return stop;
    }
  }
  return clamped;
}

interface StudyRoomPageProps {
  material: StudyMaterial;
  question: QuestionItem;
  onBackToMaterial: () => void;
  onSwitchQuestion: (questionId: string) => void;
  onOpenSettings: () => void;
}

export const StudyRoomPage: React.FC<StudyRoomPageProps> = ({
  material,
  question,
  onBackToMaterial,
  onSwitchQuestion,
  onOpenSettings,
}) => {
  const { db, updateSettings, updateMaterial, updateQuestion, addMentalModel, deleteMentalModel, upsertMemories } = useStore();

  const [inputText, setInputText] = useState('');
  const [stemOpen, setStemOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 900) return false;
    try {
      const saved = localStorage.getItem('shuqian_stem_open');
      return saved !== '0';
    } catch {
      return true;
    }
  });
  const [stemWidth, setStemWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('shuqian_stem_width') || String(DEFAULT_STEM_WIDTH));
      return Number.isFinite(saved) ? Math.min(540, Math.max(220, saved)) : DEFAULT_STEM_WIDTH;
    } catch {
      return DEFAULT_STEM_WIDTH;
    }
  });
  const [draggingStem, setDraggingStem] = useState(false);
  const [liveStemWidth, setLiveStemWidth] = useState<number>(stemWidth);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [branchOpen, setBranchOpen] = useState(
    () => (typeof window === 'undefined' || window.innerWidth > 1080) && question.branches.length > 0
  );
  const [branchFloating, setBranchFloating] = useState(false);
  const [branchWidth, setBranchWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('shuqian_branch_width') || '368');
      return Number.isFinite(saved) ? Math.min(680, Math.max(320, saved)) : 368;
    } catch {
      return 368;
    }
  });
  const [handoffDismissed, setHandoffDismissed] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'question' | 'branch'>('none');
  const [mobileStemExpanded, setMobileStemExpanded] = useState(false);
  const [mobileStemHeight, setMobileStemHeight] = useState(0);
  const questionPaneRef = useRef<HTMLElement | null>(null);
  const stemSwipeStartYRef = useRef<number | null>(null);
  const [modeToast, setModeToast] = useState('');
  const modeToastTimerRef = useRef<number | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<string | null>(
    question.branches[0]?.id ?? null
  );
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyTab, setVerifyTab] = useState<'feynman' | 'quiz'>('feynman');
  const [autoGenSimilar, setAutoGenSimilar] = useState(false);
  const [milestoneBanner, setMilestoneBanner] = useState<{
    open: boolean;
    completedCount: number;
    newlyCompletedCount: number;
    targetQuestions: QuestionItem[];
    pendingNextQId: string | null;
  }>({
    open: false,
    completedCount: 0,
    newlyCompletedCount: 0,
    targetQuestions: [],
    pendingNextQId: null,
  });
  const [reviewModal, setReviewModal] = useState<{
    open: boolean;
    kind: MaterialReviewKind;
    milestoneQuestions?: QuestionItem[];
    initialCheckpoint?: MaterialReviewCheckpoint | null;
    pendingNextQId?: string | null;
  }>({
    open: false,
    kind: 'milestone',
    milestoneQuestions: undefined,
    initialCheckpoint: null,
    pendingNextQId: null,
  });
  const milestoneEvery = db.settings.studyReview?.milestoneEvery ?? 4;
  const currentQuestionCompleted = isQuestionCompleted(question);
  const prevCompletedRef = useRef<{ qId: string; completed: boolean }>({
    qId: question.id,
    completed: currentQuestionCompleted,
  });
  const finalEligibility = useMemo(() => getMaterialFinalReviewEligibility(material), [material]);
  const [showOrigImage, setShowOrigImage] = useState(db.settings.showOriginalImageByDefault);

  useEffect(() => {
    const el = questionPaneRef.current;
    if (!el || mobileDrawer !== 'question') {
      setMobileStemHeight(0);
      return;
    }
    const measure = () => {
      const h = Math.round(el.getBoundingClientRect().height || el.offsetHeight || 0);
      if (h > 0) setMobileStemHeight(h);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mobileDrawer, mobileStemExpanded, showOrigImage, question.id]);
  const [selectionMenu, setSelectionMenu] = useState<SelectionMenuState | null>(null);
  const [diagConfusedQuote, setDiagConfusedQuote] = useState<string | undefined>(undefined);

  const [mainStreaming, setMainStreaming] = useState(false);
  const [thinkingHint, setThinkingHint] = useState(false);
  const [streamingBranchId, setStreamingBranchId] = useState<string | null>(null);

  const mainAbortRef = useRef<AbortController | null>(null);
  const branchAbortRef = useRef<AbortController | null>(null);
  const teachScrollRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastAiTurnRef = useRef<HTMLElement | null>(null);
  const teachEndRef = useRef<HTMLDivElement | null>(null);
  const manualResetRef = useRef(false);
  const autoZeroBaseTriggeredRef = useRef<string | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const latestStemWidthRef = useRef(stemWidth);
  latestStemWidthRef.current = stemWidth;
  const entryScrollDoneRef = useRef<string>('');
  const [scrollNav, setScrollNav] = useState({ top: false, bottom: false });

  const syncScrollNav = () => {
    const el = teachScrollRef.current;
    if (!el) return;
    const top = el.scrollTop > 180;
    const bottom = el.scrollHeight - el.clientHeight - el.scrollTop > 180;
    setScrollNav((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  };

  useEffect(() => {
    manualResetRef.current = false;
    autoZeroBaseTriggeredRef.current = null;
    setMobileDrawer('none');
    setMobileStemExpanded(false);
    setMobileMoreOpen(false);
    setHandoffDismissed(false);
    setMilestoneBanner((prev) => (prev.open ? { ...prev, open: false, pendingNextQId: null } : prev));
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setBranchOpen(false);
    }
  }, [question.id]);

  // Keep the bottom of the teaching stream cleanly scrolled above the milestone station when it opens
  useEffect(() => {
    if (!milestoneBanner.open) return;
    const raf = requestAnimationFrame(() => {
      const el = teachScrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [milestoneBanner.open]);

  // Trigger non-blocking Milestone Interleaved Mini-Review gently when current question transitions to completed
  useEffect(() => {
    if (prevCompletedRef.current.qId !== question.id) {
      prevCompletedRef.current = { qId: question.id, completed: currentQuestionCompleted };
      return;
    }
    if (!prevCompletedRef.current.completed && currentQuestionCompleted) {
      prevCompletedRef.current.completed = true;
      const trigger = evaluateMilestoneTrigger(material, milestoneEvery, db.learnerMemories);
      if (trigger.shouldPrompt) {
        setMilestoneBanner({
          open: true,
          completedCount: trigger.completedCount,
          newlyCompletedCount: trigger.newlyCompletedCount,
          targetQuestions: trigger.targetQuestions,
          pendingNextQId: null,
        });
      }
    }
  }, [question.id, currentQuestionCompleted, material, milestoneEvery, db.learnerMemories]);

  useBackLayer(Boolean(selectionMenu), () => setSelectionMenu(null), 35);
  useBackLayer(mobileMoreOpen, () => setMobileMoreOpen(false), 30);
  const mobileMorePresence = useAnimatedPresence(mobileMoreOpen, '--motion-popover-ms', 200);
  const desktopStemPresence = useAnimatedPresence(stemOpen, '--motion-sheet-ms', 320);
  useBackLayer(branchOpen && branchFloating, () => setBranchOpen(false), 25);
  useBackLayer(
    mobileDrawer === 'branch' || (branchOpen && !branchFloating),
    () => {
      setBranchOpen(false);
      setMobileDrawer('none');
    },
    20
  );
  useBackLayer(mobileDrawer === 'question', () => setMobileDrawer('none'), 18);

  // B2 + 3A: Smart entry scroll position (completed -> top for review; unfinished -> last AI turn / unanswered check)
  useEffect(() => {
    if (!question.diagnostic?.completed) return;
    if (entryScrollDoneRef.current === question.id) return;
    entryScrollDoneRef.current = question.id;
    const jumpBottom = shouldScrollToBottomOnEntry({
      completed: question.masteryStatus === 'mastered',
      turns: question.turns,
    });
    const applyPos = () => {
      const el = teachScrollRef.current;
      if (!el) return;
      const lastEl = lastAiTurnRef.current;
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
  }, [question.id, question.diagnostic?.completed]);

  useEffect(() => () => {
    mainAbortRef.current?.abort();
    branchAbortRef.current?.abort();
    dragCleanupRef.current?.();
    if (modeToastTimerRef.current) window.clearTimeout(modeToastTimerRef.current);
  }, []);

  const toggleStudyMode = () => {
    if (mainStreaming) return;
    const nextQuick = !material.autoQuickSolve;
    updateMaterial(material.id, { autoQuickSolve: nextQuick, autoZeroBase: false, modeChosen: true });
    if (question.diagnostic?.completed) {
      updateQuestion(material.id, question.id, (prev) => ({
        ...prev,
        diagnostic: prev.diagnostic
          ? { ...prev.diagnostic, level: nextQuick ? 'quick_solve' : 'guided_probe' }
          : prev.diagnostic,
      }));
    }
    setModeToast(nextQuick ? '已切换为「期末速通 · 解题套路」' : '已切换为「AI 引导 · 由浅入深」');
    if (modeToastTimerRef.current) window.clearTimeout(modeToastTimerRef.current);
    modeToastTimerRef.current = window.setTimeout(() => setModeToast(''), 2200);
  };

  // Desktop StudyRoom shortcuts: Left/Right step whiteboard, `/` focus composer, `Esc` close side branch
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typeof window !== 'undefined' && window.innerWidth <= 720) return;
      // Do not hijack shortcuts while any modal, lightbox, or global search is open
      if (document.querySelector('.wl-modal-backdrop, .wl-lightbox-backdrop, .wl-search-backdrop')) return;

      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      if (inEditable || e.key === 'Escape') return;

      if (e.key === '/') {
        const input = composerInputRef.current;
        if (input) {
          e.preventDefault();
          input.focus();
        }
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const detail = { delta: (e.key === 'ArrowLeft' ? -1 : 1) as -1 | 1, handled: false };
        window.dispatchEvent(new CustomEvent('shuqian:step-nav', { detail }));
        if (detail.handled) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [branchOpen]);

  // Preserve the user's current scroll position while & after AI generates board content
  // (never forcibly jump to bottom when generation finishes, so reading isn't interrupted).

  // Collect active focus quotes from the latest AI turn + user yellow highlights
  const activeHighlightQuotes = useMemo(() => {
    const quotes: string[] = [];
    for (const h of question.highlights) {
      if (h.source === 'question' && h.text) quotes.push(h.text);
    }
    const lastAi = [...question.turns].reverse().find((t) => t.role === 'assistant');
    if (lastAi && Array.isArray(lastAi.blocks)) {
      for (const b of lastAi.blocks) {
        if (b.t === 'focus' && b.quote) quotes.push(b.quote);
      }
    }
    return Array.from(new Set(quotes));
  }, [question.highlights, question.turns]);

  const dynamicHints = useMemo(() => {
    const lastCompletedAi = [...question.turns]
      .reverse()
      .find((t) => t.role === 'assistant' && !t.streaming && t.blocks.length > 0);
    const hintsBlock = lastCompletedAi?.blocks.find((b): b is HintsBlock => b.t === 'hints');
    if (hintsBlock && hintsBlock.items.length > 0) return hintsBlock.items;
    return ['这步懂了，讲下一步', '有点迷糊，换个生活比喻', '这一步为什么要这样做？'];
  }, [question.turns]);

  const handleResizeBranchWidth = (nextWidth: number) => {
    setBranchWidth(nextWidth);
    try {
      localStorage.setItem('shuqian_branch_width', String(nextWidth));
    } catch {
      // Ignore storage error
    }
  };

  const handleToggleStemOpen = (nextOpen?: boolean) => {
    setStemOpen((prev) => {
      const next = typeof nextOpen === 'boolean' ? nextOpen : !prev;
      if (typeof window === 'undefined' || window.innerWidth > 900) {
        try {
          localStorage.setItem('shuqian_stem_open', next ? '1' : '0');
        } catch {
          // Ignore storage error
        }
      }
      return next;
    });
  };

  const handleResizeStemWidth = (nextWidth: number) => {
    setStemWidth(nextWidth);
    try {
      localStorage.setItem('shuqian_stem_width', String(nextWidth));
    } catch {
      // Ignore storage error
    }
  };

  const startStemResize = (e: React.MouseEvent) => {
    e.preventDefault();
    dragCleanupRef.current?.();
    const startX = e.clientX;
    const startW = stemWidth;
    setDraggingStem(true);
    setLiveStemWidth(stemWidth);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    const onMove = (mv: MouseEvent) => {
      const maxW = Math.min(540, Math.round(window.innerWidth * 0.48));
      const next = snapStemWidth(startW + (mv.clientX - startX), maxW, mv.altKey);
      latestStemWidthRef.current = next;
      setLiveStemWidth(next);
      setStemWidth(next);
    };
    const cleanup = () => {
      setDraggingStem(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      handleResizeStemWidth(latestStemWidthRef.current);
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  };

  const savedModelTitles = useMemo(() => db.mentalModels.map((m) => m.title), [db.mentalModels]);
  const speechState = useSpeechState();
  const contextLang = useMemo(
    () =>
      inferStudyContextLang(
        material.subject,
        material.title,
        question.subjectTag,
        question.stem.slice(0, 120)
      ),
    [material.subject, material.title, question.subjectTag, question.stem]
  );
  const foreignLang = isForeignLanguageStudy(contextLang) ? contextLang : undefined;

  const hasApi =
    Boolean(db.settings.mainProvider.apiKey.trim()) ||
    db.settings.mainProvider.baseUrl.includes('127.0.0.1') ||
    db.settings.mainProvider.baseUrl.includes('localhost');

  const handleSaveModel = (payload: {
    title: string;
    summary: string;
    kind: 'draw' | 'steps' | 'formula';
    svg?: string;
    steps?: { say: string }[];
    formulaTex?: string;
    formulaParts?: { sym: string; means: string }[];
    formulaRead?: string;
  }) => {
    const existing = db.mentalModels.find((m) => m.title === payload.title);
    if (existing) {
      deleteMentalModel(existing.id);
      return;
    }
    const card: MentalModelCard = {
      id: createId('model'),
      title: payload.title,
      subject: question.subjectTag || material.subject || '综合',
      summary: payload.summary,
      kind: payload.kind,
      svg: payload.svg,
      steps: payload.steps,
      formulaTex: payload.formulaTex,
      formulaParts: payload.formulaParts,
      formulaRead: payload.formulaRead,
      sourceMaterialId: material.id,
      sourceQuestionId: question.id,
      createdAt: Date.now(),
      reviewSchedule: createInitialReviewSchedule(),
    };
    addMentalModel(card);
  };

  const savedQuestionCard = db.mentalModels.find(
    (m) => m.kind === 'question' && m.sourceMaterialId === material.id && m.sourceQuestionId === question.id
  );

  const handleToggleBookmarkQuestion = () => {
    if (savedQuestionCard) {
      deleteMentalModel(savedQuestionCard.id);
      return;
    }
    const latestMastery = [...question.turns]
      .reverse()
      .flatMap((turn) => (Array.isArray(turn.blocks) ? turn.blocks : []))
      .find((b) => b.t === 'mastery_ready');
    const takeaway =
      (latestMastery && latestMastery.t === 'mastery_ready' ? latestMastery.summary : '') ||
      question.hiddenScaffold?.keyInsight ||
      '';
    addMentalModel({
      id: createId('model'),
      title: `${question.indexLabel} · ${question.subjectTag || material.title}`,
      subject: question.subjectTag || material.subject || '综合',
      summary: takeaway || question.stem.slice(0, 120),
      kind: 'question',
      questionIndexLabel: question.indexLabel,
      questionStem: question.stem,
      questionOptions: question.options,
      keyTakeaway: takeaway || undefined,
      sourceMaterialId: material.id,
      sourceQuestionId: question.id,
      createdAt: Date.now(),
      reviewSchedule: createInitialReviewSchedule(),
    });
  };

  const runMainTurn = async (
    userPrompt: string,
    overrideQuestion?: QuestionItem,
    opts?: { hideUser?: boolean }
  ) => {
    if (!hasApi) {
      onOpenSettings();
      return;
    }
    const targetQ = overrideQuestion ?? question;
    if (mainAbortRef.current) return;

    const userTurnId = createId('tu');
    const aiTurnId = createId('ta');
    const now = Date.now();

    const userTurn: TeachingTurn = {
      id: userTurnId,
      role: 'user',
      createdAt: now,
      userText: userPrompt,
      hidden: opts?.hideUser || undefined,
      blocks: [],
    };
    const memoryEnabled = db.settings.memory?.enabled !== false;
    const { context: memoryContext, recall: memoryRecall } = buildMemoryContextWithRecall(
      db.learnerMemories,
      [material.subject, targetQ.subjectTag, targetQ.stem.slice(0, 120)].filter(Boolean).join(' '),
      memoryEnabled
    );

    const placeholderAi: TeachingTurn = {
      id: aiTurnId,
      role: 'assistant',
      createdAt: now + 1,
      blocks: [],
      memoryRecall,
      streaming: true,
    };

    updateQuestion(material.id, targetQ.id, (prev) => ({
      ...prev,
      masteryStatus: prev.masteryStatus === 'not_started' ? 'learning' : prev.masteryStatus,
      turns: [...prev.turns, userTurn, placeholderAi],
      updatedAt: now,
    }));

    const controller = new AbortController();
    mainAbortRef.current = controller;
    setMainStreaming(true);
    setThinkingHint(false);

    try {
      const messages = buildMainTeachingPrompt({
        question: targetQ,
        profile: db.settings.studentProfile,
        userMessage: userPrompt,
        materialUserNote: material.userNote,
        language: db.settings.appearance.language,
        memoryContext,
        teachingDepth: resolveEffectiveTeachingDepth(db.settings.teachingDepth, 'study'),
      });

      const full = await streamChatCompletion({
        provider: db.settings.mainProvider,
        messages,
        signal: controller.signal,
        onThinking: setThinkingHint,
        onDelta: (acc) => {
          if (controller.signal.aborted || mainAbortRef.current !== controller) return;
          const parsedBlocks = parseTeachingOutput(acc, true);
          updateQuestion(material.id, targetQ.id, (prev) => ({
            ...prev,
            turns: prev.turns.map((t) =>
              t.id === aiTurnId ? { ...t, blocks: parsedBlocks, rawText: acc, streaming: true } : t
            ),
          }));
        },
      });
      if (controller.signal.aborted || mainAbortRef.current !== controller) return;

      const finalBlocks = parseTeachingOutput(full, false);
      const reachedMastery = finalBlocks.some((b) => b.t === 'mastery_ready');
      updateQuestion(material.id, targetQ.id, (prev) => {
        const nextTurns = prev.turns.map((t) =>
          t.id === aiTurnId ? { ...t, blocks: finalBlocks, rawText: full, streaming: false } : t
        );
        return {
          ...prev,
          masteryStatus: reachedMastery && prev.masteryStatus !== 'mastered' ? 'verified' : prev.masteryStatus,
          turns: nextTurns,
          handoffNote: deriveLocalHandoffNote(nextTurns, targetQ.subjectTag || targetQ.indexLabel),
          updatedAt: Date.now(),
        };
      });

      // Silent continuous learner-memory distillation & reinforcement
      const memSourceRef = {
        sourceMaterialId: material.id,
        sourceQuestionId: targetQ.id,
        sourceLabel: `${material.title} · ${targetQ.indexLabel}`,
      };
      if (memoryEnabled) {
        const subjectName = material.subject || targetQ.subjectTag || '综合';
        if (reachedMastery) {
          upsertMemories(
            extractLocalMemorySignals({
              subject: subjectName,
              conceptNames: [targetQ.subjectTag, ...targetQ.prerequisites.map((p) => p.name)],
              outcome: 'mastered',
              detail: `能在「${targetQ.indexLabel}」中正确运用「${targetQ.subjectTag}」`,
              sourceRef: memSourceRef,
            })
          );
        } else if (userPrompt.includes('把握度：蒙的') || userPrompt.includes('把握度：有点模糊')) {
          upsertMemories(
            extractLocalMemorySignals({
              subject: subjectName,
              conceptNames: [targetQ.subjectTag],
              outcome: 'reinforce',
              sourceRef: memSourceRef,
            })
          );
        }

        const aiTurnNum = targetQ.turns.filter((t) => t.role === 'assistant').length + 1;
        const shouldDistillAi =
          reachedMastery ||
          userPrompt.includes('补充想法/疑问：') ||
          userPrompt.includes('把握度：') ||
          aiTurnNum % 2 === 0;
        if (shouldDistillAi) {
          const aiSummary = finalBlocks
            .map((b) => (b.t === 'text' ? b.md : b.t === 'check' ? b.prompt : b.t === 'mastery_ready' ? b.summary : ''))
            .filter(Boolean)
            .join('\n');
          void distillTurnMemoriesWithAi({
            provider: db.settings.mainProvider,
            subject: subjectName,
            topicTitle: `${material.title} · ${targetQ.indexLabel}`,
            recentTranscript: `题干：${targetQ.stem.slice(0, 180)}\n学生回复：${userPrompt}\n老师讲解：${aiSummary}`,
            existingMemories: db.learnerMemories,
            sourceRef: memSourceRef,
          }).then((signals) => {
            if (signals.length) upsertMemories(signals);
          });
        }
      }
    } catch (err) {
      const isAbort = (err as Error)?.name === 'AbortError' || controller.signal.aborted;
      const errMsg = isAbort ? undefined : (err as Error)?.message || '回复中断';
      updateQuestion(material.id, targetQ.id, (prev) => ({
        ...prev,
        turns: prev.turns.map((t) =>
          t.id === aiTurnId ? { ...t, streaming: false, error: errMsg } : t
        ),
      }));
    } finally {
      if (mainAbortRef.current === controller) {
        mainAbortRef.current = null;
        setMainStreaming(false);
        setThinkingHint(false);
      }
    }
  };

  const handleExportQuestionMd = () => {
    const md = exportQuestionToMarkdown({ materialTitle: material.title, question });
    const filename = `${sanitizeFileName(`${material.title}-${question.indexLabel}`)}.md`;
    triggerFileDownload(filename, md, 'text/markdown;charset=utf-8');
    navigator.clipboard?.writeText(md).catch(() => {});
  };

  const handleRegenerateMainTurn = (tIdx: number, rephrase = false) => {
    if (mainStreaming || mainAbortRef.current) return;
    if (rephrase) {
      void runMainTurn('这一步我还是觉得有点抽象，请换个更通俗的生活例子重新讲一下。');
      return;
    }
    let prevUserIdx = -1;
    for (let i = tIdx - 1; i >= 0; i--) {
      if (question.turns[i]?.role === 'user') {
        prevUserIdx = i;
        break;
      }
    }
    const prevUser = prevUserIdx >= 0 ? question.turns[prevUserIdx] : undefined;
    const promptText = prevUser?.userText || '请重新为我拆解这一步。';
    const cutIdx = prevUserIdx >= 0 ? prevUserIdx : tIdx;
    const trimmedTurns = question.turns.slice(0, cutIdx);
    const trimmedQ: QuestionItem = {
      ...question,
      turns: trimmedTurns,
    };
    updateQuestion(material.id, question.id, (prev) => ({
      ...prev,
      turns: prev.turns.slice(0, cutIdx),
      updatedAt: Date.now(),
    }));
    void runMainTurn(promptText, trimmedQ, { hideUser: prevUser?.hidden });
  };

  const handleEditMainUserTurn = (tIdx: number) => {
    if (mainStreaming || mainAbortRef.current) return;
    const target = question.turns[tIdx];
    if (!target || target.role !== 'user') return;
    setInputText(target.userText || '');
    updateQuestion(material.id, question.id, (prev) => ({
      ...prev,
      turns: prev.turns.slice(0, tIdx),
    }));
  };

  const handleCompleteDiagnostic = (diag: DiagnosticResult) => {
    const updatedQ: QuestionItem = {
      ...question,
      diagnostic: diag,
      masteryStatus: question.masteryStatus === 'not_started' ? 'learning' : question.masteryStatus,
      updatedAt: Date.now(),
    };
    updateQuestion(material.id, question.id, (prev) => ({
      ...prev,
      diagnostic: diag,
      masteryStatus: prev.masteryStatus === 'not_started' ? 'learning' : prev.masteryStatus,
      updatedAt: updatedQ.updatedAt,
    }));

    const unknownNames = question.prerequisites
      .filter((p) => diag.unfamiliarConceptIds?.includes(p.id) || diag.conceptStates[p.id] === 'unknown')
      .map((p) => p.name);

    const openingPrompt =
      diag.level === 'quick_solve'
        ? [
            '我想快速掌握这类题的解法。请直接说明看到什么特征用这招、分哪几步做、套进本题怎么解，以及最容易踩的 1 个坑。',
            diag.confusedQuote ? `原题里「${diag.confusedQuote}」这部分可以顺便点一下。` : '',
            diag.stuckNote ? `补充：${diag.stuckNote}` : '',
          ]
            .filter(Boolean)
            .join(' ')
        : diag.level === 'guided_probe'
          ? [
              '请用简明自然的话帮我点清这道题在问什么，并直接出 1 道轻量点选小问带我一步步看懂。',
              diag.confusedQuote ? `原题里「${diag.confusedQuote}」这部分我不太明白。` : '',
              diag.stuckNote ? `补充想法：${diag.stuckNote}` : '',
            ]
              .filter(Boolean)
              .join(' ')
          : diag.level === 'zero_base'
            ? [
                '这道题涉及的概念我还不太熟悉，请先用大白话拆清题意并出 1 道轻量小问带我看懂。',
                diag.confusedQuote ? `原题里「${diag.confusedQuote}」这部分我没读懂。` : '',
                diag.stuckNote ? `补充：${diag.stuckNote}` : '',
              ]
                .filter(Boolean)
                .join(' ')
            : diag.level === 'stuck_midway'
              ? [
                  `我做到中途卡住了${diag.stuckNote ? `（${diag.stuckNote}）` : ''}。`,
                  unknownNames.length ? `其中「${unknownNames.join('、')}」我还不熟悉。` : '',
                  diag.confusedQuote ? `原题里「${diag.confusedQuote}」不太确定怎么理解。` : '',
                  '请直接围绕我的卡点拆解。',
                ]
                  .filter(Boolean)
                  .join(' ')
              : [
                  '我对相关知识点有些印象，请先不要直接讲答案，先结合这道题提 1 个轻松小问帮我回忆一下。',
                  unknownNames.length ? `其中「${unknownNames.join('、')}」对我来说比较陌生。` : '',
                  diag.confusedQuote ? `原题里「${diag.confusedQuote}」不太确定含义。` : '',
                  diag.stuckNote ? `补充想法：${diag.stuckNote}` : '',
                ]
                  .filter(Boolean)
                  .join(' ');

    runMainTurn(openingPrompt, updatedQ, { hideUser: true });
  };

  // Auto-start unstarted questions directly using material mode (setTimeout 0 avoids React StrictMode mount self-abort)
  useEffect(() => {
    const autoLevel: 'quick_solve' | 'guided_probe' = material.autoQuickSolve
      ? 'quick_solve'
      : 'guided_probe';
    if (
      !hasApi ||
      manualResetRef.current ||
      question.diagnostic?.completed ||
      question.turns.length > 0 ||
      mainStreaming ||
      autoZeroBaseTriggeredRef.current === question.id
    ) {
      return;
    }
    const targetQId = question.id;
    const timer = window.setTimeout(() => {
      if (autoZeroBaseTriggeredRef.current === targetQId) return;
      autoZeroBaseTriggeredRef.current = targetQId;
      const conceptStates: Record<string, 'fuzzy'> = {};
      for (const p of question.prerequisites) {
        conceptStates[p.id] = 'fuzzy';
      }
      handleCompleteDiagnostic({
        completed: true,
        level: autoLevel,
        conceptStates,
        unfamiliarConceptIds: [],
        completedAt: Date.now(),
      });
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasApi, material.autoQuickSolve, question.id, question.diagnostic?.completed, question.turns.length, mainStreaming]);

  const runSideBranchTurn = async (branch: SideBranch, promptText: string) => {
    if (!hasApi) {
      onOpenSettings();
      return;
    }
    if (branchAbortRef.current) return;
    const uId = createId('bu');
    const aId = createId('ba');
    const now = Date.now();

    const turns: TeachingTurn[] = [
      { id: uId, role: 'user', createdAt: now, userText: promptText, blocks: [] },
      { id: aId, role: 'assistant', createdAt: now + 1, blocks: [], streaming: true },
    ];

    updateQuestion(material.id, question.id, (prev) => ({
      ...prev,
      branches: prev.branches.some((b) => b.id === branch.id)
        ? prev.branches.map((b) => (b.id === branch.id ? { ...b, turns: [...b.turns, ...turns] } : b))
        : [{ ...branch, turns }, ...prev.branches],
    }));

    const controller = new AbortController();
    branchAbortRef.current = controller;
    setStreamingBranchId(branch.id);

    try {
      const messages = buildSideBranchPrompt({
        question,
        branch,
        profile: db.settings.studentProfile,
        userMessage: promptText,
        language: db.settings.appearance.language,
      });

      const full = await streamChatCompletion({
        provider: db.settings.mainProvider,
        messages,
        signal: controller.signal,
        onDelta: (acc) => {
          if (controller.signal.aborted || branchAbortRef.current !== controller) return;
          const blocks = parseTeachingOutput(acc, true);
          updateQuestion(material.id, question.id, (prev) => ({
            ...prev,
            branches: prev.branches.map((b) =>
              b.id === branch.id
                ? {
                    ...b,
                    turns: b.turns.map((t) =>
                      t.id === aId ? { ...t, blocks, rawText: acc, streaming: true } : t
                    ),
                  }
                : b
            ),
          }));
        },
      });
      if (controller.signal.aborted || branchAbortRef.current !== controller) return;

      const finalBlocks = parseTeachingOutput(full, false);
      updateQuestion(material.id, question.id, (prev) => ({
        ...prev,
        branches: prev.branches.map((b) =>
          b.id === branch.id
            ? {
                ...b,
                turns: b.turns.map((t) =>
                  t.id === aId ? { ...t, blocks: finalBlocks, rawText: full, streaming: false } : t
                ),
              }
            : b
        ),
      }));
    } catch (err) {
      const isAbort = (err as Error)?.name === 'AbortError' || controller.signal.aborted;
      const msg = isAbort ? undefined : (err as Error)?.message || '侧栏回答中断';
      updateQuestion(material.id, question.id, (prev) => ({
        ...prev,
        branches: prev.branches.map((b) =>
          b.id === branch.id
            ? {
                ...b,
                turns: b.turns.map((t) =>
                  t.id === aId ? { ...t, streaming: false, error: msg } : t
                ),
              }
            : b
        ),
      }));
    } finally {
      if (branchAbortRef.current === controller) {
        branchAbortRef.current = null;
        setStreamingBranchId(null);
      }
    }
  };

  const openNewSideBranch = (
    anchorText: string,
    source: 'question' | 'turn',
    sourceId?: string,
    customPrompt?: string
  ) => {
    const cleaned = anchorText.trim().slice(0, 140);
    if (!cleaned) return;
    if (branchAbortRef.current) {
      setBranchOpen(true);
      setActiveBranchId(streamingBranchId);
      return;
    }
    const newBranch: SideBranch = {
      id: createId('br'),
      anchorText: cleaned,
      anchorSource: source,
      anchorTurnId: sourceId,
      title: cleaned.slice(0, 24),
      createdAt: Date.now(),
      turns: [],
    };
    setBranchOpen(true);
    setActiveBranchId(newBranch.id);
    if (window.innerWidth <= 768) {
      setMobileDrawer('branch');
    }
    setSelectionMenu(null);
    window.getSelection()?.removeAllRanges();
    if (db.settings.memory?.enabled !== false && cleaned.length <= 24) {
      upsertMemories(
        extractLocalMemorySignals({
          subject: material.subject || question.subjectTag || '综合',
          conceptNames: [cleaned],
          outcome: 'weak',
          detail: `曾在「${question.indexLabel}」中对「${cleaned}」发起划词追问`,
          sourceRef: {
            sourceMaterialId: material.id,
            sourceQuestionId: question.id,
            sourceLabel: `${material.title} · ${question.indexLabel}`,
          },
        })
      );
    }
    runSideBranchTurn(
      newBranch,
      customPrompt || `这里说的「${cleaned}」是什么意思？在这道题里起什么作用？`
    );
  };

  useEffect(() => {
    let touchTimer: number | undefined;
    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || !sel.toString().trim()) {
        setSelectionMenu(null);
        return;
      }
      // Support mobile/tablet long-press text selection reliably alongside desktop mouseup
      window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(() => {
        if (!sel.rangeCount) return;
        const range = sel.getRangeAt(0);
        const anchorNode = range.commonAncestorContainer;
        const el = anchorNode instanceof Element ? anchorNode : anchorNode.parentElement;
        const scopeEl = el?.closest<HTMLElement>('[data-sel-scope]');
        if (!scopeEl) return;
        const extracted = extractCleanSelectionData(sel);
        if (!extracted || extracted.text.length < 1 || extracted.text.length > 160) return;
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setSelectionMenu({
          text: extracted.text,
          speakText: extracted.speakText,
          speakKana: extracted.speakKana,
          isForeign: extracted.isForeign,
          x: rect.left + rect.width / 2,
          y: rect.top,
          bottom: rect.bottom,
          source: scopeEl.dataset.selScope === 'question' ? 'question' : 'turn',
          sourceId: scopeEl.dataset.turnId,
        });
      }, 280);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      window.clearTimeout(touchTimer);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, []);

  const handleMouseUpSelection = (source: 'question' | 'turn', sourceId?: string) => {
    window.setTimeout(() => {
      const sel = window.getSelection();
      const extracted = extractCleanSelectionData(sel);
      if (!sel || !extracted || extracted.text.length < 1 || extracted.text.length > 160) {
        setSelectionMenu(null);
        return;
      }
      try {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setSelectionMenu({
          text: extracted.text,
          speakText: extracted.speakText,
          speakKana: extracted.speakKana,
          isForeign: extracted.isForeign,
          x: rect.left + rect.width / 2,
          y: rect.top,
          bottom: rect.bottom,
          source,
          sourceId,
        });
      } catch {
        setSelectionMenu(null);
      }
    }, 16);
  };

  const handleHighlightSelection = (sel: SelectionMenuState) => {
    if (!question.diagnostic?.completed && sel.source === 'question') {
      setDiagConfusedQuote(sel.text);
    }
    updateQuestion(material.id, question.id, (prev) => ({
      ...prev,
      highlights: [
        ...prev.highlights,
        {
          id: createId('hl'),
          text: sel.text,
          source: sel.source,
          sourceId: sel.sourceId,
          createdAt: Date.now(),
        },
      ],
    }));
    setSelectionMenu(null);
    window.getSelection()?.removeAllRanges();
  };

  const handleSendMain = () => {
    const txt = inputText.trim();
    if (!txt || mainAbortRef.current) return;
    if (!hasApi) {
      onOpenSettings();
      return;
    }
    setInputText('');
    runMainTurn(txt);
  };

  const origImage =
    question.sourceImageIndex !== undefined
      ? material.sourceImages?.[question.sourceImageIndex]
      : material.sourceImages?.[0];

  const curIdx = material.questions.findIndex((q) => q.id === question.id);
  const prevQ = curIdx > 0 ? material.questions[curIdx - 1] : null;
  const nextQ =
    curIdx >= 0 && curIdx < material.questions.length - 1 ? material.questions[curIdx + 1] : null;

  const openVerifyModal = (tab: 'feynman' | 'quiz', autoGen = false) => {
    setVerifyTab(tab);
    setAutoGenSimilar(autoGen);
    setVerifyOpen(true);
  };

  const handleAdvanceToNextQuestion = (targetQuestionId: string, promoteCurrent = false) => {
    const needPromote =
      promoteCurrent && question.masteryStatus !== 'mastered' && question.masteryStatus !== 'verified';
    if (needPromote) {
      updateQuestion(material.id, question.id, (prev) => ({
        ...prev,
        masteryStatus: prev.masteryStatus === 'mastered' ? 'mastered' : 'verified',
        updatedAt: Date.now(),
      }));
    }
    const effectiveMaterial: StudyMaterial = needPromote
      ? {
          ...material,
          questions: material.questions.map((q) =>
            q.id === question.id
              ? { ...q, masteryStatus: q.masteryStatus === 'mastered' ? 'mastered' : 'verified' }
              : q
          ),
        }
      : material;

    if (!milestoneBanner.open && (needPromote || currentQuestionCompleted)) {
      const trigger = evaluateMilestoneTrigger(effectiveMaterial, milestoneEvery, db.learnerMemories);
      if (trigger.shouldPrompt) {
        setMilestoneBanner({
          open: true,
          completedCount: trigger.completedCount,
          newlyCompletedCount: trigger.newlyCompletedCount,
          targetQuestions: trigger.targetQuestions,
          pendingNextQId: targetQuestionId,
        });
        return;
      }
    }
    onSwitchQuestion(targetQuestionId);
  };

  const handleSkipMilestoneBanner = () => {
    const nextTargetId = milestoneBanner.pendingNextQId;
    if (milestoneBanner.completedCount > 0) {
      updateMaterial(material.id, (prev) => ({
        lastMilestonePromptCount: Math.max(prev.lastMilestonePromptCount || 0, milestoneBanner.completedCount),
        updatedAt: Date.now(),
      }));
    }
    setMilestoneBanner((prev) => ({ ...prev, open: false, pendingNextQId: null }));
    if (nextTargetId) {
      onSwitchQuestion(nextTargetId);
    }
  };

  const handleStartMilestoneQuiz = () => {
    const targets = milestoneBanner.targetQuestions;
    const nextTargetId = milestoneBanner.pendingNextQId;
    if (milestoneBanner.completedCount > 0) {
      updateMaterial(material.id, (prev) => ({
        lastMilestonePromptCount: Math.max(prev.lastMilestonePromptCount || 0, milestoneBanner.completedCount),
        updatedAt: Date.now(),
      }));
    }
    setMilestoneBanner((prev) => ({ ...prev, open: false, pendingNextQId: null }));
    setReviewModal({
      open: true,
      kind: 'milestone',
      milestoneQuestions: targets,
      initialCheckpoint: null,
      pendingNextQId: nextTargetId,
    });
  };

  const t = getDict(db.settings.appearance.language);

  return (
    <div
      className="wl-study-shell"
      onMouseDown={(e) => {
        if (!(e.target instanceof Element ? e.target : null)?.closest('.wl-selection-toolbar')) {
          setSelectionMenu(null);
        }
      }}
    >
      {/* Clean Study Room Sub-Header */}
      <div className="wl-study-topbar">
        <div className="wl-study-topbar-left">
          <button
            className="wl-btn wl-btn-ghost wl-btn-sm wl-study-back-btn"
            style={{ flexShrink: 0 }}
            onClick={onBackToMaterial}
            title={t.backToMaterials}
          >
            <ArrowLeft size={14} />
            <span className="wl-hide-mobile-label">{t.backToMaterials}</span>
          </button>
          <span
            className="wl-study-topbar-title"
            title={`${material.title} · ${question.indexLabel} / 共 ${material.questions.length} 题`}
          >
            <span className="wl-study-topbar-title-name">{material.title}</span>
            <span className="wl-study-topbar-title-idx wl-mono-num">
              {question.indexLabel}/{material.questions.length}
            </span>
          </span>
          {!stemOpen && material.questions.length > 1 && (
            <div className="wl-topbar-qnav" aria-label="快捷切换题目">
              <button
                type="button"
                className="wl-win-btn"
                disabled={!prevQ}
                onClick={() => prevQ && onSwitchQuestion(prevQ.id)}
                title="上一题"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="wl-topbar-qnav-label">{question.indexLabel}</span>
              <button
                type="button"
                className="wl-win-btn"
                disabled={!nextQ}
                onClick={() => nextQ && onSwitchQuestion(nextQ.id)}
                title="下一题"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>

        <div className="wl-study-topbar-actions">
          <button
            type="button"
            className={`wl-btn wl-btn-sm wl-desktop-stem-toggle ${stemOpen ? 'wl-btn-ghost' : 'wl-btn-soft'}`}
            aria-expanded={stemOpen}
            onClick={() => handleToggleStemOpen()}
            title={stemOpen ? '隐藏左侧原题栏，拓宽中间讲解区' : '显示左侧锁定原题栏'}
          >
            <BookMarked size={14} />
            <span>{stemOpen ? '隐藏原题' : '显示原题'}</span>
          </button>
          <button
            type="button"
            className={`wl-btn wl-btn-sm ${savedQuestionCard ? 'wl-btn-soft' : 'wl-btn-ghost'}`}
            onClick={handleToggleBookmarkQuestion}
            title={savedQuestionCard ? '已收藏到思维模型库（点击取消）' : '收藏本题到思维模型库以便定期复习'}
          >
            {savedQuestionCard ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
            <span>{savedQuestionCard ? '已收进模型库' : '收藏本题'}</span>
          </button>
          <button
            type="button"
            className={`wl-btn wl-btn-sm ${material.autoQuickSolve ? 'wl-btn-soft' : 'wl-btn-ghost'}`}
            disabled={mainStreaming}
            title={material.autoQuickSolve ? '当前全卷为期末速通模式，点击切换为 AI 引导带学模式' : '当前全卷为 AI 引导带学模式，点击一键切换为期末速通套路模式'}
            onClick={toggleStudyMode}
          >
            {material.autoQuickSolve ? <Zap size={13} /> : <RotateCcw size={13} />}
            <span>{material.autoQuickSolve ? '期末速通 · 切引导' : 'AI 引导 · 切速通'}</span>
          </button>
          <button
            className={`wl-btn wl-btn-sm ${branchOpen ? 'wl-btn-soft' : 'wl-btn-ghost'}`}
            onClick={() => {
              const next = !branchOpen;
              setBranchOpen(next);
              if (window.innerWidth <= 768) {
                setMobileDrawer(next ? 'branch' : 'none');
              }
            }}
          >
            <MessageSquareText size={14} />
            <span>{t.sideBranchBtn} ({question.branches.length})</span>
          </button>
          <button
            className="wl-btn wl-btn-soft wl-btn-sm"
            onClick={() => openVerifyModal('quiz', question.transferQuizzes.length === 0)}
          >
            <Sparkles size={14} />
            <span>{t.similarPracticeBtn}</span>
          </button>
          <button className="wl-btn wl-btn-ok wl-btn-sm" onClick={() => openVerifyModal('feynman', false)}>
            <Award size={14} />
            <span>{t.feynmanBtn}</span>
          </button>
          {question.turns.length > 0 && (
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={handleExportQuestionMd}
              title="导出本题解析为 Markdown 笔记"
            >
              <FileDown size={14} />
              <span>导出笔记</span>
            </button>
          )}
        </div>

        <div className="wl-study-topbar-mobile-right">
          {material.questions.length > 1 && (
            <div className="wl-mobile-mini-qnav">
              <button
                type="button"
                className="wl-win-btn"
                disabled={!prevQ}
                onClick={() => prevQ && onSwitchQuestion(prevQ.id)}
                title="上一题"
                aria-label="上一题"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="wl-win-btn"
                disabled={!nextQ}
                onClick={() => nextQ && onSwitchQuestion(nextQ.id)}
                title="下一题"
                aria-label="下一题"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}
          <button
            type="button"
            className={`wl-win-btn wl-mobile-more-trigger ${mobileMoreOpen ? 'active' : ''}`}
            aria-label="更多题室操作"
            aria-expanded={mobileMoreOpen}
            onClick={() => setMobileMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={17} />
          </button>
        </div>

        {mobileMorePresence.mounted && (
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
              aria-label="更多题室操作"
            >
              <button
                type="button"
                role="menuitem"
                className="wl-mobile-more-item"
                onClick={() => {
                  handleToggleBookmarkQuestion();
                  setMobileMoreOpen(false);
                }}
              >
                {savedQuestionCard ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
                <span>{savedQuestionCard ? '已收进模型库（点击取消）' : '收藏本题到模型库'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wl-mobile-more-item"
                disabled={mainStreaming}
                onClick={() => {
                  toggleStudyMode();
                  setMobileMoreOpen(false);
                }}
              >
                {material.autoQuickSolve ? <Zap size={15} /> : <RotateCcw size={15} />}
                <span>{material.autoQuickSolve ? '切换为 AI 引导模式' : '切换为期末速通模式'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wl-mobile-more-item"
                onClick={() => {
                  setMobileMoreOpen(false);
                  openVerifyModal('quiz', question.transferQuizzes.length === 0);
                }}
              >
                <Sparkles size={15} />
                <span>{t.similarPracticeBtn}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wl-mobile-more-item"
                onClick={() => {
                  setMobileMoreOpen(false);
                  openVerifyModal('feynman', false);
                }}
              >
                <Award size={15} />
                <span>{t.feynmanBtn}</span>
              </button>
              {question.turns.length > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  className="wl-mobile-more-item"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleExportQuestionMd();
                  }}
                >
                  <FileDown size={15} />
                  <span>导出本题 Markdown 笔记</span>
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
      </div>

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

      {/* Mobile 4-Pill Bar (Hidden > 768px): [讲题 | 原题 | 侧栏 (n) | 引导/速通] */}
      <div className="wl-mobile-pane-tabs" role="toolbar" aria-label="教室视图与模式切换">
        <button
          type="button"
          aria-pressed={mobileDrawer === 'none'}
          className={`wl-mobile-pane-btn ${mobileDrawer === 'none' ? 'active' : ''}`}
          onClick={() => {
            setMobileDrawer('none');
            setBranchOpen(false);
          }}
        >
          {mobileDrawer === 'none' && (
            <SpringPillBg layoutId="wl-study-mobile-pane-bg" className="wl-mobile-pane-pill-bg" />
          )}
          <span>讲题</span>
        </button>
        <button
          type="button"
          aria-pressed={mobileDrawer === 'question'}
          className={`wl-mobile-pane-btn ${mobileDrawer === 'question' ? 'active' : ''}`}
          onClick={() => {
            if (mobileDrawer === 'question') {
              setMobileDrawer('none');
            } else {
              setBranchOpen(false);
              setMobileStemExpanded(false);
              setMobileDrawer('question');
            }
          }}
        >
          {mobileDrawer === 'question' && (
            <SpringPillBg layoutId="wl-study-mobile-pane-bg" className="wl-mobile-pane-pill-bg" />
          )}
          <span>原题</span>
        </button>
        <button
          type="button"
          aria-pressed={mobileDrawer === 'branch'}
          className={`wl-mobile-pane-btn ${mobileDrawer === 'branch' ? 'active' : ''}`}
          onClick={() => {
            if (mobileDrawer === 'branch') {
              setBranchOpen(false);
              setMobileDrawer('none');
            } else {
              setBranchOpen(true);
              setMobileDrawer('branch');
            }
          }}
        >
          {mobileDrawer === 'branch' && (
            <SpringPillBg layoutId="wl-study-mobile-pane-bg" className="wl-mobile-pane-pill-bg" />
          )}
          <span>侧栏</span>
          <span className="wl-mono-num">({question.branches.length})</span>
        </button>
        <button
          type="button"
          aria-pressed={Boolean(material.autoQuickSolve)}
          disabled={mainStreaming}
          className={`wl-mobile-pane-btn wl-mobile-mode-pill ${material.autoQuickSolve ? 'is-mode-quick' : ''}`}
          title={material.autoQuickSolve ? '当前：期末速通（点击切回 AI 引导）' : '当前：AI 引导（点击切换期末速通）'}
          onClick={toggleStudyMode}
        >
          {material.autoQuickSolve ? <Zap size={13} /> : <Compass size={13} />}
          <span>{material.autoQuickSolve ? '速通' : '引导'}</span>
        </button>
      </div>

      {modeToast && (
        <div className="wl-mode-switch-toast" role="status" aria-live="polite">
          {material.autoQuickSolve ? <Zap size={13} /> : <Compass size={13} />}
          <span>{modeToast}</span>
        </div>
      )}

      {/* Main 3-Column / Responsive Study Workspace */}
      <div
        className={`wl-study-workspace ${stemOpen ? '' : 'no-stem'} ${branchOpen && !branchFloating ? '' : 'no-branch'}`}
        data-mobile-drawer={mobileDrawer}
        style={
          {
            '--stem-w': `${stemWidth}px`,
            '--branch-w': `${branchWidth}px`,
            ...(mobileStemHeight > 0 ? { '--mobile-stem-h': `${mobileStemHeight}px` } : {}),
          } as React.CSSProperties
        }
      >
        {(stemOpen || branchOpen) && (
          <div
            className="wl-tablet-drawer-backdrop"
            aria-hidden="true"
            onClick={() => {
              if (branchOpen) setBranchOpen(false);
              if (stemOpen && window.innerWidth <= 900) handleToggleStemOpen(false);
            }}
          />
        )}
        <div
          className="wl-mobile-stem-backdrop"
          aria-hidden="true"
        />
        {/* LEFT PANE (Desktop) / TOP-DOWN FROSTED DRAWER (Mobile): Pinned Original Question */}
        <section
          ref={questionPaneRef}
          className={`wl-question-pane ${mobileStemExpanded ? 'is-mobile-expanded' : ''}`}
          data-desktop-state={desktopStemPresence.state}
          data-desktop-mounted={desktopStemPresence.mounted ? '1' : '0'}
          data-sel-scope="question"
          onMouseUp={() => handleMouseUpSelection('question')}
        >
          <div className="wl-pane-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <BookMarked size={15} color="var(--accent)" />
              <strong style={{ fontSize: 14, whiteSpace: 'nowrap' }}>锁定原题 · {question.indexLabel}</strong>
              <span className="wl-tag">{question.difficulty}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {origImage && (
                <button
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  style={{ padding: '3px 9px', fontSize: 12 }}
                  onClick={() => setShowOrigImage((v) => !v)}
                >
                  <ImageIcon size={13} />
                  <span>{showOrigImage ? '藏原图' : '看原图'}</span>
                </button>
              )}
              <button
                type="button"
                className="wl-win-btn wl-mobile-only-btn"
                title="收起原题浮卡"
                aria-label="收起原题浮卡"
                onClick={() => setMobileDrawer('none')}
              >
                <X size={15} />
              </button>
              <button
                type="button"
                className="wl-win-btn wl-stem-collapse-btn"
                title="隐藏左侧原题栏（可在顶部重新展开）"
                aria-label="隐藏左侧原题栏"
                onClick={() => handleToggleStemOpen(false)}
              >
                <ChevronLeft size={15} />
              </button>
            </div>
          </div>

          <div className="wl-question-scroll">
            <div className="wl-question-box">
              <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                <span className="wl-tag accent">{question.questionType}</span>
                <span className="wl-tag">{question.subjectTag}</span>
              </div>

              <MathMarkdown content={question.stem} highlightQuotes={activeHighlightQuotes} foreignLang={foreignLang} />

              {question.options && question.options.length > 0 && (
                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {question.options.map((opt, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 11,
                        background: 'var(--card-bg-sub)',
                        border: '1px solid var(--rule-soft)',
                        fontSize: '0.98rem',
                      }}
                    >
                      <MathMarkdown content={opt} highlightQuotes={activeHighlightQuotes} foreignLang={foreignLang} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {origImage && (
              <SmoothCollapse open={showOrigImage}>
                <div style={{ marginTop: 12 }}>
                  <img
                    src={origImage}
                    alt="原题扫描图"
                    style={{ width: '100%', borderRadius: 12, border: '1px solid var(--rule)' }}
                  />
                </div>
              </SmoothCollapse>
            )}

            {/* User highlights quick list */}
            {question.highlights.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 6 }}>
                  已标鹅黄重点（点击可删）：
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {question.highlights.map((h) => (
                    <button
                      key={h.id}
                      className="wl-tag warn"
                      onClick={() =>
                        updateQuestion(material.id, question.id, (prev) => ({
                          ...prev,
                          highlights: prev.highlights.filter((x) => x.id !== h.id),
                        }))
                      }
                    >
                      <span>{h.text.slice(0, 18)}</span>
                      <X size={11} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="wl-hide-mobile" style={{ marginTop: 16, fontSize: '0.82rem', color: 'var(--ink-3)', lineHeight: 1.6 }}>
              小提示：鼠标选中原题或右侧讲解里的任意词句，都会浮出「侧栏追问」按钮，不打断主线进度。
            </div>
          </div>

          {/* Mobile Top-Down Stem Drawer Expand/Collapse Handle (tap to resize, swipe up to dismiss) */}
          <div
            className="wl-mobile-stem-handle-bar"
            onTouchStart={(e) => {
              if (e.touches.length === 1) {
                stemSwipeStartYRef.current = e.touches[0].clientY;
              }
            }}
            onTouchEnd={(e) => {
              const startY = stemSwipeStartYRef.current;
              stemSwipeStartYRef.current = null;
              if (startY === null || !e.changedTouches[0]) return;
              const dy = e.changedTouches[0].clientY - startY;
              if (dy < -28) {
                setMobileDrawer('none');
              }
            }}
          >
            <button
              type="button"
              className="wl-mobile-stem-handle-btn"
              onClick={() => setMobileStemExpanded((v) => !v)}
              aria-expanded={mobileStemExpanded}
            >
              {mobileStemExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>{mobileStemExpanded ? '收起回紧凑视图' : '展开查看更多原题'}</span>
            </button>
          </div>

          {/* Prominent Bottom-Left Prev / Select / Next Question Dock */}
          {material.questions.length > 1 && (
            <div className="wl-question-footer">
              <button
                type="button"
                className="wl-qnav-btn"
                disabled={!prevQ}
                onClick={() => prevQ && onSwitchQuestion(prevQ.id)}
              >
                <ChevronLeft size={16} />
                <span>上一题</span>
              </button>

              <select
                className="wl-qnav-select"
                aria-label="切换题目"
                value={question.id}
                onChange={(e) => onSwitchQuestion(e.target.value)}
              >
                {material.questions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.indexLabel} · {q.subjectTag}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="wl-qnav-btn"
                disabled={!nextQ}
                onClick={() => nextQ && handleAdvanceToNextQuestion(nextQ.id, false)}
              >
                <span>下一题</span>
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          <div
            className={`wl-stem-resizer ${draggingStem ? 'is-dragging' : ''}`}
            title="左右拖动调节原题栏宽度（靠近 260 / 320 / 400px 自动吸附 · 双击恢复默认）"
            onMouseDown={startStemResize}
            onDoubleClick={() => handleResizeStemWidth(DEFAULT_STEM_WIDTH)}
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动调节原题栏宽度，双击恢复默认"
          >
            <span className="wl-branch-resizer-grip" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {draggingStem && <span className="wl-stem-width-badge">{liveStemWidth}px</span>}
          </div>
        </section>

        {/* CENTER PANE: Micro-Step Interactive Teaching Mainline */}
        <main className="wl-teach-pane">
          {/* D6 Local Session Handoff Resume Strip — pinned above scroll area so smart entry scroll never hides it */}
          {!handoffDismissed && question.handoffNote && question.turns.length >= 2 && !mainStreaming && (
            <div className="wl-handoff-dock">
              <div className="wl-handoff-strip" role="note">
                <div className="wl-handoff-text">
                  <strong>上次学到：</strong>
                  <span>
                    <MathInline text={safeTruncateWithMath(question.handoffNote.summary, 64)} foreignLang={foreignLang} />
                  </span>
                  <span className="wl-handoff-sep" aria-hidden="true">·</span>
                  <span className="wl-handoff-next">
                    下一步：
                    <MathInline text={safeTruncateWithMath(question.handoffNote.nextFocus, 48)} foreignLang={foreignLang} />
                  </span>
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
            </div>
          )}
          <div className="wl-teach-scroll-host">
            <div className="wl-teach-scroll" ref={teachScrollRef} onScroll={syncScrollNav}>
            <div className="wl-teach-inner">
              {/* Mobile compact pinned-question preview + prev/next quick bar (hidden > 768px) */}
              <div className="wl-mobile-q-peek">
                <button
                  type="button"
                  className="wl-mobile-q-peek-main"
                  onClick={() => {
                    setBranchOpen(false);
                    setMobileDrawer((cur) => (cur === 'question' ? 'none' : 'question'));
                  }}
                >
                  <span className="wl-tag accent" style={{ flexShrink: 0 }}>{question.indexLabel}</span>
                  <span className="wl-mobile-q-peek-text">
                    <MathInline text={safeTruncateWithMath(question.stem, 48)} foreignLang={foreignLang} />
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600, flexShrink: 0 }}>
                    {mobileDrawer === 'question' ? '收起原题' : '拉下原题'}
                  </span>
                </button>
                {material.questions.length > 1 && (
                  <div className="wl-mobile-q-peek-nav">
                    <button
                      type="button"
                      className="wl-win-btn"
                      disabled={!prevQ}
                      onClick={() => prevQ && onSwitchQuestion(prevQ.id)}
                      title="上一题"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <button
                      type="button"
                      className="wl-win-btn"
                      disabled={!nextQ}
                      onClick={() => nextQ && onSwitchQuestion(nextQ.id)}
                      title="下一题"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}
              </div>

              {!hasApi && (
                <div
                  className="wl-card"
                  style={{
                    padding: '12px 16px',
                    background: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: 13.5, color: '#7D3E23' }}>
                    尚未填入 AI API Key：你可以先体验示范题的步进白板，接入 DeepSeek 或免费公益 API 即可开启实时一对一互动讲题。
                  </span>
                  <button className="wl-btn wl-btn-primary wl-btn-sm" onClick={onOpenSettings}>
                    立即配置 API
                  </button>
                </div>
              )}

              {foreignLang && <VoiceOnboardingCard lang={foreignLang} onOpenSettings={onOpenSettings} />}

              {/* Current active teaching mode badge (zero per-question gate!) */}
              {question.diagnostic?.completed && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                    color: 'var(--ink-2)',
                    background: 'var(--card-bg)',
                    border: '1px solid var(--rule-soft)',
                    borderRadius: 12,
                    padding: '8px 14px',
                  }}
                >
                  <Compass size={14} color="var(--accent)" />
                  <span>
                    教学模式：
                    <strong>
                      {question.diagnostic.level === 'quick_solve' || material.autoQuickSolve
                        ? '期末速通 · 直接学解题套路'
                        : question.diagnostic.level === 'guided_probe'
                          ? 'AI 引导带学（由浅入深）'
                          : question.diagnostic.level === 'zero_base'
                            ? 'AI 引导摸底 · 零起点补漏'
                            : question.diagnostic.level === 'stuck_midway'
                              ? '卡点精准突破'
                              : '主动回忆与理解检验'}
                    </strong>
                    {question.diagnostic.stuckNote ? ` · 备注：${question.diagnostic.stuckNote}` : ''}
                  </span>
                </div>
              )}

              {/* Teaching Turns */}
              {(() => {
                const lastAiTurnId = [...question.turns].reverse().find((t) => t.role === 'assistant')?.id;
                return question.turns.map((turn, tIdx) => {
                  if (turn.role === 'user') {
                    if (turn.hidden) return null;
                    return (
                      <div key={turn.id} className="wl-chat-msg-wrap is-user">
                        <div className="wl-turn-user">
                          <MathInline text={turn.userText || ''} foreignLang={foreignLang} />
                        </div>
                        <TurnActionBar
                          role="user"
                          copyText={turn.userText || ''}
                          disabled={mainStreaming}
                          onEditResend={() => handleEditMainUserTurn(tIdx)}
                        />
                      </div>
                    );
                  }
                  const nextUserTurn = question.turns.slice(tIdx + 1).find((t) => t.role === 'user');
                  const isAnswered = Boolean(nextUserTurn);
                  const nonCheckBlocks = turn.blocks.filter((b) => b.t !== 'check');
                  const checkBlocks = turn.blocks.filter((b): b is CheckBlock => b.t === 'check');
                  return (
                    <article
                      key={turn.id}
                      ref={turn.id === lastAiTurnId ? lastAiTurnRef : undefined}
                      className="wl-turn-ai"
                      data-sel-scope="turn"
                      data-turn-id={turn.id}
                      onMouseUp={() => handleMouseUpSelection('turn', turn.id)}
                    >
                      {turn.memoryRecall && (
                        <MemoryRecallPill
                          recall={turn.memoryRecall}
                          reExplainDisabled={mainStreaming}
                          onReExplainConcept={(concept) => {
                            if (!hasApi) {
                              onOpenSettings();
                              return;
                            }
                            void runMainTurn(
                              `关于「${concept}」这块基础我其实还没掌握扎实，请不要跳过，帮我细致补讲清楚。`
                            );
                          }}
                        />
                      )}
                      {turn.error && (
                        <div style={{ color: 'var(--err)', fontSize: 14, whiteSpace: 'pre-wrap' }}>
                          {turn.error}
                        </div>
                      )}
                      {turn.blocks.length === 0 && turn.streaming ? (
                        <div
                          className="wl-pulse"
                          style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ink-2)', fontSize: 14 }}
                        >
                          <Sparkles size={16} color="var(--accent)" />
                          <span>{thinkingHint ? '正在推演最佳讲法与画图方案...' : '正在写这一小步并画板书...'}</span>
                        </div>
                      ) : (
                        <>
                          {nonCheckBlocks.map((block, bIdx) => (
                            <RichBlock
                              key={`${turn.id}_${bIdx}`}
                              block={block}
                              contextLang={foreignLang}
                              disabled={mainStreaming}
                              savedTitles={savedModelTitles}
                              onSaveModel={handleSaveModel}
                              onPracticeSimilar={() => openVerifyModal('quiz', true)}
                              onOpenVerify={() => openVerifyModal('feynman', false)}
                              onNextStep={
                                nextQ
                                  ? () => handleAdvanceToNextQuestion(nextQ.id, block.t === 'mastery_ready')
                                  : undefined
                              }
                              nextStepLabel={nextQ ? `进入${nextQ.indexLabel} →` : undefined}
                            />
                          ))}
                          {checkBlocks.length > 0 && (
                            <TurnCheckGroup
                              turnId={turn.id}
                              checks={checkBlocks}
                              isAnswered={isAnswered}
                              answeredUserText={nextUserTurn?.userText}
                              disabled={mainStreaming || Boolean(turn.streaming)}
                              contextLang={foreignLang}
                              onSubmitAnswers={(ans) => runMainTurn(ans)}
                            />
                          )}
                          {!turn.streaming && turn.blocks.length > 0 && (
                            <TurnActionBar
                              role="assistant"
                              copyText={extractTurnPlainText(turn)}
                              disabled={mainStreaming}
                              onRegenerate={() => handleRegenerateMainTurn(tIdx, false)}
                              onRephrase={() => handleRegenerateMainTurn(tIdx, true)}
                            />
                          )}
                        </>
                      )}
                    </article>
                  );
                });
              })()}

              {/* Highlighted Whole-Paper Final Exam Card at the End of the Last Question */}
              {(finalEligibility.isFullComplete || (!nextQ && currentQuestionCompleted && finalEligibility.canEarlyFinal)) && (
                <section className="wl-final-review-banner is-complete" aria-label="整卷综合验收入口">
                  <div className="wl-final-review-copy">
                    <span className="wl-final-review-icon" aria-hidden="true">
                      <Award size={19} />
                    </span>
                    <div className="wl-final-review-text">
                      <strong>
                        {finalEligibility.isFullComplete
                          ? `整卷 ${finalEligibility.progress.total} 题已全部学完 · 开启整卷综合验收`
                          : `已完成本卷 ${finalEligibility.progress.percent}% · 可立即开启整卷综合验收`}
                      </strong>
                      <span>
                        {finalEligibility.latestFinalCheckpoint
                          ? `上次综合验收正确率 ${finalEligibility.latestFinalCheckpoint.scorePercent}%，可随时重测巩固或查看掌握体检单。`
                          : '支持「薄弱点专攻（3 题）」与「全卷交错综合考（5 题）」，交卷生成整卷掌握体检单。'}
                      </span>
                    </div>
                  </div>
                  <div className="wl-final-review-actions">
                    {finalEligibility.latestFinalCheckpoint && (
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft wl-btn-sm"
                        onClick={() =>
                          setReviewModal({
                            open: true,
                            kind: 'final',
                            initialCheckpoint: finalEligibility.latestFinalCheckpoint,
                            pendingNextQId: null,
                          })
                        }
                      >
                        <span>查看体检单</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="wl-btn wl-btn-primary wl-btn-sm"
                      onClick={() =>
                        setReviewModal({
                          open: true,
                          kind: 'final',
                          initialCheckpoint: null,
                          pendingNextQId: null,
                        })
                      }
                    >
                      <Sparkles size={14} />
                      <span>整卷综合验收</span>
                    </button>
                  </div>
                </section>
              )}

              <div ref={teachEndRef} />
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
                  onClick={() => teachScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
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
                    const el = teachScrollRef.current;
                    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
                  }}
                >
                  <ArrowDown size={15} />
                </button>
              )}
            </div>
          )}
          </div>

          {/* Gentle Non-Blocking Milestone Interleaved Review Prompt ("阶段巩固站") */}
          {milestoneBanner.open && (
            <div className="wl-milestone-station-dock">
              <aside className="wl-milestone-station" role="status" aria-label="阶段巩固站提示">
                <div className="wl-milestone-station-copy">
                  <span className="wl-milestone-station-badge" aria-hidden="true">
                    <Sparkles size={16} />
                  </span>
                  <div className="wl-milestone-station-text">
                    <strong>
                      刚拿下 <span className="wl-mono-num">{milestoneBanner.newlyCompletedCount}</span> 题 · 花 1 分钟穿插回顾一下易混点？
                    </strong>
                    <span>
                      自动汇总近期卡点与追问生成 1~2 道轻量小题，答完即时点评并写回记忆（可随时跳过）
                    </span>
                  </div>
                </div>
                <div className="wl-milestone-station-actions">
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-sm"
                    onClick={handleSkipMilestoneBanner}
                  >
                    先跳过继续
                  </button>
                  <button
                    type="button"
                    className="wl-btn wl-btn-primary wl-btn-sm"
                    onClick={handleStartMilestoneQuiz}
                  >
                    <Sparkles size={13} />
                    <span>立即小测（1~2 题）</span>
                  </button>
                </div>
              </aside>
            </div>
          )}

          {/* Bottom Calm Input Composer */}
          {question.diagnostic?.completed && (
            <div className="wl-composer-wrap">
              <QuickHintsBar
                hints={dynamicHints}
                disabled={mainStreaming}
                onSelect={(hintText) => {
                  if (!hasApi) {
                    onOpenSettings();
                    return;
                  }
                  void runMainTurn(hintText);
                }}
              />
              <AutoGrowComposer
                enableExpandModal
                textareaRef={composerInputRef}
                value={inputText}
                onChange={setInputText}
                onSubmit={handleSendMain}
                placeholder="输入想法、卡在哪里，或点上方快捷胶囊..."
                streaming={mainStreaming}
                onStop={() => mainAbortRef.current?.abort()}
                stopTitle="停止生成"
                sendTitle="发送"
              />
              <div className="wl-kbd-hint wl-hide-mobile" aria-hidden="true">
                <span>← / → 翻白板步进</span>
                <span>·</span>
                <span>/ 聚焦输入</span>
                <span>·</span>
                <span>Esc 收起侧栏</span>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT PANE: Parallel Side-Branch Margin Cards */}
        <SideBranchDrawer
          open={branchOpen}
          branches={question.branches}
          activeBranchId={activeBranchId}
          contextLang={foreignLang}
          floating={branchFloating}
          onToggleFloating={() => setBranchFloating((v) => !v)}
          dockWidth={branchWidth}
          defaultDockWidth={368}
          onResizeDockWidth={handleResizeBranchWidth}
          onSelectBranch={setActiveBranchId}
          onCloseDrawer={() => {
            setBranchOpen(false);
            if (mobileDrawer === 'branch') setMobileDrawer('none');
          }}
          onDeleteBranch={(id) => {
            if (streamingBranchId === id) {
              branchAbortRef.current?.abort();
              branchAbortRef.current = null;
              setStreamingBranchId(null);
            }
            if (activeBranchId === id) {
              const next = question.branches.find((b) => b.id !== id);
              setActiveBranchId(next?.id || null);
            }
            updateQuestion(material.id, question.id, (prev) => ({
              ...prev,
              branches: prev.branches.filter((b) => b.id !== id),
            }));
          }}
          onToggleResolved={(id) =>
            updateQuestion(material.id, question.id, (prev) => ({
              ...prev,
              branches: prev.branches.map((b) =>
                b.id === id ? { ...b, resolved: !b.resolved } : b
              ),
            }))
          }
          onSendInBranch={(branchId, text) => {
            const target = question.branches.find((b) => b.id === branchId);
            if (target) runSideBranchTurn(target, text);
          }}
          onStopStreaming={() => branchAbortRef.current?.abort()}
          streamingBranchId={streamingBranchId}
        />
      </div>

      {/* Floating Highlight-to-Ask & Speak Toolbar (Speak ONLY shown for non-Chinese foreign text!) */}
      <SelectionToolbar
        selection={selectionMenu}
        onAskSide={(sel) => openNewSideBranch(sel.text, sel.source, sel.sourceId)}
        onHighlight={handleHighlightSelection}
        onDismiss={() => {
          setSelectionMenu(null);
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
            id: `sel-study-${Date.now()}`,
            text: speakTarget,
            kanaReading: sel.speakKana,
            lang: inferredLang,
            settings: db.settings.speech,
          });
          setSelectionMenu(null);
        }}
      />

      {/* Post-Teaching Verification Modal (Feynman Teach-Back + Similar-Type Quiz) */}
      <VerifyModal
        open={verifyOpen}
        initialTab={verifyTab}
        autoGenerateQuiz={autoGenSimilar}
        materialId={material.id}
        question={question}
        onClose={() => {
          setVerifyOpen(false);
          setAutoGenSimilar(false);
        }}
      />

      {/* Batch 5: Milestone Interleaved Mini-Review & Final Comprehensive Exam Modal */}
      <MaterialReviewModal
        open={reviewModal.open}
        kind={reviewModal.kind}
        material={material}
        milestoneQuestions={reviewModal.milestoneQuestions}
        initialCheckpoint={reviewModal.initialCheckpoint}
        onClose={() => setReviewModal((prev) => ({ ...prev, open: false }))}
        onJumpToQuestion={(qId) => {
          setReviewModal((prev) => ({ ...prev, open: false }));
          onSwitchQuestion(qId);
        }}
        onContinueNextQuestion={
          reviewModal.pendingNextQId || nextQ
            ? () => {
                const targetId = reviewModal.pendingNextQId || nextQ?.id;
                if (targetId) onSwitchQuestion(targetId);
              }
            : undefined
        }
        nextQuestionLabel={
          reviewModal.pendingNextQId
            ? material.questions.find((q) => q.id === reviewModal.pendingNextQId)?.indexLabel
            : nextQ?.indexLabel
        }
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
};
