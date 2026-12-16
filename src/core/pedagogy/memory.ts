import { completeChatOnce } from '../ai/client';
import { extractJsonObject } from '../ai/jsonl-parser';
import { createId } from '../ingest/queue';
import type {
  HintsBlock,
  LearnerMemoryItem,
  MemoryCategory,
  MemoryRecallSummary,
  ProviderConfig,
  SessionHandoffNote,
  TeachingTurn,
} from '../types';

export interface MemorySourceRef {
  sourceMaterialId?: string;
  sourceQuestionId?: string;
  sourceExploreTopicId?: string;
  sourceLessonId?: string;
  sourceLabel?: string;
}

export type IncomingMemorySignal = Omit<
  LearnerMemoryItem,
  'id' | 'createdAt' | 'updatedAt' | 'hitCount'
> & {
  hitDelta?: number;
};

const MAX_STORED_MEMORIES = 120;

const BANNED_FLATTERY_RE =
  /(?:非常厉害|极其扎实|完美掌握|彻底掌握|深刻掌握|深刻理解|完全理解|专家级|精通所有|总是能|从来不|从不出错|天才|过目不忘)/g;

/** Sanitizes memory strings into concise, neutral, observable descriptions (anti-flattery D3). */
export function sanitizeMemoryText(raw: string): string {
  return raw
    .replace(BANNED_FLATTERY_RE, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[，。、；：\s]+|[，。、；：\s]+$/g, '')
    .trim();
}

export function normalizeConceptKey(subject: string, concept: string): string {
  const s = (subject || '综合').trim().toLowerCase().replace(/[\s·\-_/(),，。:：]+/g, '');
  const c = (concept || '').trim().toLowerCase().replace(/[\s·\-_/(),，。:：「」『』（）]+/g, '');
  return `${s}::${c}`;
}

export function upsertLearnerMemories(
  existing: LearnerMemoryItem[],
  incoming: IncomingMemorySignal[]
): LearnerMemoryItem[] {
  if (!incoming.length) return existing;
  const now = Date.now();
  const list = [...existing];
  const indexByKey = new Map<string, number>();

  for (let i = 0; i < list.length; i++) {
    indexByKey.set(normalizeConceptKey(list[i].subject, list[i].concept), i);
  }

  for (const raw of incoming) {
    const concept = sanitizeMemoryText(raw.concept).slice(0, 48);
    if (!concept) continue;
    const subject = (raw.subject || '综合').trim().slice(0, 20) || '综合';
    const cleanedDetail = sanitizeMemoryText(raw.detail || concept);
    const detail = (cleanedDetail || concept).slice(0, 140);
    const key = normalizeConceptKey(subject, concept);
    const existingIdx = indexByKey.get(key);
    const hitDelta = typeof raw.hitDelta === 'number' ? raw.hitDelta : 1;

    if (existingIdx !== undefined) {
      const prev = list[existingIdx];
      // Preserve explicit manual mastered status unless manually changed; otherwise newer evidence supersedes category
      const nextCategory: MemoryCategory =
        raw.category === 'mastered'
          ? 'mastered'
          : prev.source === 'manual' && prev.category === 'mastered' && raw.source === 'auto'
            ? 'mastered'
            : raw.category;

      const contradicted = prev.category !== nextCategory;
      const nextConfidence =
        nextCategory === 'mastered'
          ? Math.min(5, Math.max(contradicted ? 3 : prev.confidence, raw.confidence || 3))
          : Math.max(1, Math.min(5, raw.confidence || prev.confidence));

      list[existingIdx] = {
        ...prev,
        subject,
        concept,
        detail:
          contradicted || detail.length >= prev.detail.length || raw.source === 'manual'
            ? detail
            : prev.detail,
        category: nextCategory,
        confidence: nextConfidence,
        hitCount: prev.hitCount + hitDelta,
        source: raw.source === 'manual' ? 'manual' : prev.source,
        sourceMaterialId: raw.sourceMaterialId ?? prev.sourceMaterialId,
        sourceQuestionId: raw.sourceQuestionId ?? prev.sourceQuestionId,
        sourceExploreTopicId: raw.sourceExploreTopicId ?? prev.sourceExploreTopicId,
        sourceLessonId: raw.sourceLessonId ?? prev.sourceLessonId,
        sourceLabel: raw.sourceLabel ?? prev.sourceLabel,
        updatedAt: now,
      };
    } else {
      const item: LearnerMemoryItem = {
        id: createId('mem'),
        subject,
        concept,
        detail,
        category: raw.category,
        confidence: Math.max(1, Math.min(5, raw.confidence || 3)),
        hitCount: Math.max(1, hitDelta),
        source: raw.source,
        sourceMaterialId: raw.sourceMaterialId,
        sourceQuestionId: raw.sourceQuestionId,
        sourceExploreTopicId: raw.sourceExploreTopicId,
        sourceLessonId: raw.sourceLessonId,
        sourceLabel: raw.sourceLabel,
        createdAt: now,
        updatedAt: now,
      };
      indexByKey.set(key, list.length);
      list.push(item);
    }
  }

  if (list.length <= MAX_STORED_MEMORIES) {
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // Keep manual entries & most reinforced recent memories
  return list
    .sort((a, b) => {
      if (a.source !== b.source) return a.source === 'manual' ? -1 : 1;
      const scoreA = a.hitCount * 2 + (a.updatedAt / 1e12);
      const scoreB = b.hitCount * 2 + (b.updatedAt / 1e12);
      return scoreB - scoreA;
    })
    .slice(0, MAX_STORED_MEMORIES);
}

export function extractLocalMemorySignals(params: {
  subject: string;
  conceptNames: string[];
  outcome: 'mastered' | 'weak' | 'reinforce';
  detail?: string;
  sourceRef?: MemorySourceRef;
}): IncomingMemorySignal[] {
  const { subject, conceptNames, outcome, detail, sourceRef } = params;
  const cleanSubject = (subject || '综合').trim() || '综合';
  const uniqueNames = Array.from(
    new Set(
      conceptNames
        .map((c) => sanitizeMemoryText(c))
        .filter((c) => c.length >= 2 && c.length <= 42)
    )
  ).slice(0, 5);

  return uniqueNames.map((concept) => ({
    subject: cleanSubject,
    concept,
    detail:
      sanitizeMemoryText(detail || '') ||
      (outcome === 'mastered'
        ? `已在「${cleanSubject}」中能运用并答对相关判断`
        : outcome === 'reinforce'
          ? `作答时对「${concept}」把握度较低，仍易混淆`
          : `阅读时曾对「${concept}」发起划词追问`),
    category: outcome === 'mastered' ? 'mastered' : 'weak',
    confidence: outcome === 'mastered' ? 4 : 2,
    source: 'auto',
    ...sourceRef,
  }));
}

export interface MemoryContextResult {
  context: string;
  recall?: MemoryRecallSummary;
}

export function formatMemoryRecallSummary(items: LearnerMemoryItem[]): MemoryRecallSummary | undefined {
  if (!items.length) return undefined;
  const unique: LearnerMemoryItem[] = [];
  const seen = new Set<string>();
  for (const m of items) {
    const k = normalizeConceptKey(m.subject, m.concept);
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(m);
  }
  if (!unique.length) return undefined;

  const top =
    unique.find((m) => m.category === 'mastered') ||
    unique.find((m) => m.category === 'weak') ||
    unique[0];

  const actionTail =
    top.category === 'mastered'
      ? `跳过「${top.concept}」基础推导`
      : top.category === 'weak'
        ? `重点留意「${top.concept}」`
        : `按「${top.concept}」习惯讲解`;

  return {
    count: unique.length,
    label: `已结合 ${unique.length} 条记忆 · ${actionTail}`,
    concepts: unique.slice(0, 5).map((m) => ({
      concept: m.concept,
      category: m.category,
      subject: m.subject,
    })),
  };
}

export function buildMemoryContextWithRecall(
  memories: LearnerMemoryItem[] | undefined,
  subjectHint?: string,
  enabled = true
): MemoryContextResult {
  if (!enabled || !memories?.length) return { context: '' };

  const hint = (subjectHint || '').trim().toLowerCase();
  const isDirectMatch = (m: LearnerMemoryItem): boolean => {
    if (!hint) return false;
    const sub = m.subject.trim().toLowerCase();
    const concept = m.concept.trim().toLowerCase();
    return Boolean(
      (sub.length >= 2 && (hint.includes(sub) || sub.includes(hint))) ||
        (concept.length >= 2 && (hint.includes(concept) || concept.includes(hint)))
    );
  };

  const scoreItem = (m: LearnerMemoryItem): number => {
    const direct = isDirectMatch(m) ? 100 : 0;
    const isHabit = m.category === 'habit' ? 60 : 0;
    return direct + isHabit + m.hitCount * 2 + m.confidence;
  };

  const ranked = [...memories].sort((a, b) => scoreItem(b) - scoreItem(a));
  const mastered = ranked.filter((m) => m.category === 'mastered').slice(0, 8);
  const weak = ranked.filter((m) => m.category === 'weak').slice(0, 6);
  const habits = ranked.filter((m) => m.category === 'habit').slice(0, 4);

  if (!mastered.length && !weak.length && !habits.length) return { context: '' };

  const lines: string[] = [
    '\n【后台静默参考：学习者过往掌握情况（严禁在回复中说出“记忆库”“系统标为已知”“自动跳过”等字眼，只默默体现在你从哪一步切入以及讲得详还是略）】',
  ];

  if (mastered.length) {
    lines.push(
      `- 过往已较稳固的基础（开局跳过不考；若本题恰好再次用到，顺势点出一句让学习者直接应用来巩固手感）：`
    );
    for (const m of mastered) {
      lines.push(`  * [${m.subject}] ${m.concept}（${m.detail} · 已实战 ${m.hitCount} 次）`);
    }
  }

  if (weak.length) {
    lines.push(`- 近期曾卡壳或模糊的环节（讲解或提问时优先确认这一块）：`);
    for (const m of weak) {
      lines.push(`  * [${m.subject}] ${m.concept}：${m.detail}`);
    }
  }

  if (habits.length) {
    lines.push(`- 个人理解习惯与偏好：`);
    for (const m of habits) {
      lines.push(`  * ${m.concept}：${m.detail}`);
    }
  }

  // Visible recall pill surfaces directly relevant domain matches + active learning habits
  const matchedRelevant = [...mastered, ...weak].filter(isDirectMatch);
  const recallPool = matchedRelevant.length > 0 ? [...matchedRelevant, ...habits] : habits;
  const recall = formatMemoryRecallSummary(recallPool);

  return {
    context: lines.join('\n'),
    recall,
  };
}

export function buildMemoryContextForPrompt(
  memories: LearnerMemoryItem[] | undefined,
  subjectHint?: string,
  enabled = true
): string {
  return buildMemoryContextWithRecall(memories, subjectHint, enabled).context;
}

interface DistillResultJson {
  memories?: Array<{
    subject?: string;
    concept?: string;
    detail?: string;
    category?: string;
    confidence?: number;
  }>;
}

export async function distillTurnMemoriesWithAi(params: {
  provider: ProviderConfig;
  subject: string;
  topicTitle: string;
  recentTranscript: string;
  existingMemories?: LearnerMemoryItem[];
  sourceRef?: MemorySourceRef;
}): Promise<IncomingMemorySignal[]> {
  const { provider, subject, topicTitle, recentTranscript, existingMemories = [], sourceRef } = params;
  const hasKey =
    Boolean(provider.apiKey.trim()) ||
    provider.baseUrl.includes('127.0.0.1') ||
    provider.baseUrl.includes('localhost');
  if (!hasKey || recentTranscript.trim().length < 20) return [];

  const existingSummary = existingMemories
    .slice(0, 12)
    .map((m) => `${m.subject}/${m.concept}(${m.category})`)
    .join('、');

  try {
    const raw = await completeChatOnce({
      provider,
      jsonMode: true,
      maxTokens: 1024,
      messages: [
        {
          role: 'system',
          content: `你是「舒芊」的后台静默记忆提炼器。根据学习者刚刚的一段学习交互，提炼 0~3 条最有教学价值的客观记忆（用于下次免重复铺垫已熟点、紧盯易错点、顺带强化旧概念）。
严格只输出一个合法 JSON 对象：
{
  "memories": [
    {
      "subject": "${subject || '综合'}",
      "concept": "简短精准的知识点或习惯名称（4~18字）",
      "detail": "15~45字具体动词短语观察（例：能按定义区分字节流与字符流 / 容易混淆二类动词ます形变化 / 偏好先看生活比喻再读公式）",
      "category": "mastered|weak|habit",
      "confidence": 3
    }
  ]
}
规则：
- 严禁浮夸修饰词（如「深刻掌握」「完美理解」「彻底掌握」「总是」「从来不」「非常厉害」「专家级」），只写基于本次交互事实的可验证观察，优先用「能……」「容易在……卡壳」「喜欢先……」等动词短语；
- 不要记录“今天做了一道题”这种流水账；只记录真知识点掌握（mastered）、具体易错误区（weak）或学习习惯偏好（habit）；
- 若本次对话信息太少或没有新洞察，直接返回 {"memories":[]}。`,
        },
        {
          role: 'user',
          content: `学科：${subject}\n主题：${topicTitle}\n已有记忆参考：${existingSummary || '暂无'}\n\n最近交互片段：\n${recentTranscript.slice(0, 1800)}`,
        },
      ],
    });
    const parsed = extractJsonObject<DistillResultJson>(raw);
    if (!Array.isArray(parsed.memories)) return [];
    const out: IncomingMemorySignal[] = [];
    for (const item of parsed.memories.slice(0, 3)) {
      const concept = sanitizeMemoryText(typeof item.concept === 'string' ? item.concept : '');
      const detail = sanitizeMemoryText(typeof item.detail === 'string' ? item.detail : '');
      const cat: MemoryCategory =
        item.category === 'mastered' || item.category === 'weak' || item.category === 'habit'
          ? item.category
          : 'weak';
      if (concept.length >= 2) {
        out.push({
          subject: (typeof item.subject === 'string' && item.subject.trim()) || subject || '综合',
          concept,
          detail: detail || concept,
          category: cat,
          confidence: typeof item.confidence === 'number' ? Math.max(1, Math.min(5, item.confidence)) : 3,
          source: 'auto',
          ...sourceRef,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Derives a compact local Session Handoff Note (0 extra API calls) so returning to a
 * partially learned question or micro-lesson immediately shows where the learner paused.
 */
export function deriveLocalHandoffNote(
  turns: TeachingTurn[],
  fallbackTitle: string
): SessionHandoffNote | undefined {
  const completedAssistant = [...turns]
    .reverse()
    .find((t) => t.role === 'assistant' && !t.streaming && t.blocks.length > 0);
  if (!completedAssistant) return undefined;

  const cleanText = (s: string) =>
    s
      .replace(/::(?:red|yellow|green|blue)\[([^\]]+)\](?:::)?/g, '$1')
      .replace(/==|!!|\*\*|`/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const masteryBlock = completedAssistant.blocks.find((b) => b.t === 'mastery_ready');
  const firstText = completedAssistant.blocks.find((b) => b.t === 'text');
  const firstView = completedAssistant.blocks.find((b) => b.t === 'view');
  const lastCheck = [...completedAssistant.blocks].reverse().find((b) => b.t === 'check');
  const hintsBlock = completedAssistant.blocks.find((b): b is HintsBlock => b.t === 'hints');

  let summarySource = '';
  if (masteryBlock && masteryBlock.t === 'mastery_ready') {
    summarySource = masteryBlock.summary;
  } else if (firstView && firstView.t === 'view' && firstView.title) {
    summarySource = `刚看完「${firstView.title}」`;
  } else if (firstText && firstText.t === 'text') {
    summarySource = firstText.md.split(/[。！？\n]/)[0] || firstText.md;
  } else {
    summarySource = `已开展「${fallbackTitle}」`;
  }

  const summary = cleanText(summarySource).slice(0, 44) || cleanText(fallbackTitle).slice(0, 44);
  const lastTurn = turns[turns.length - 1];
  const waitingForCheck = lastTurn?.id === completedAssistant.id && Boolean(lastCheck);

  let nextFocus = '可继续追问或做一次费曼复述检验';
  if (masteryBlock) {
    nextFocus = '本节要点已顺畅走通，可检验巩固或进入下一步';
  } else if (waitingForCheck && lastCheck && lastCheck.t === 'check') {
    nextFocus = `待回应小问：${cleanText(lastCheck.prompt).slice(0, 28)}`;
  } else if (hintsBlock && hintsBlock.items[0]) {
    nextFocus = `可顺着追问：${cleanText(hintsBlock.items[0]).slice(0, 28)}`;
  }

  return {
    summary,
    nextFocus,
    updatedAt: Date.now(),
  };
}
