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
  /** Set true ONLY on empirical pass in explicit review quiz / Feynman / transfer quiz to unlock manual weak lock */
  unlockManualWeak?: boolean;
};

const MAX_STORED_MEMORIES = 120;

const BANNED_FLATTERY_RE =
  /(?:非常厉害|极其扎实|专家级|总是能|从来不|从不出错|天才|过目不忘)/g;

const collapseMemoryWhitespace = (raw: string): string =>
  (raw || '')
    .replace(/[\r\n\t\u0000-\u001f]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

/** Sanitizes memory strings into concise, neutral, single-line observable descriptions (anti-flattery D3). */
export function sanitizeMemoryText(raw: string): string {
  return collapseMemoryWhitespace(raw)
    .replace(/(?:完美|彻底|深刻)掌握/g, '掌握')
    .replace(/(?:完全|深刻)理解/g, '理解')
    .replace(/精通所有/g, '熟悉')
    .replace(BANNED_FLATTERY_RE, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/(?:[，,、；;\s]*(?:并且|而且|且)|[，,、；;\s]+并)(?=[，。、；：\s]*$)/gu, '')
    .replace(/^[，,、；;\s]+(?:并且|而且|且|并)[，,、；;\s]*/gu, '')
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
      const lockedWeak = prev.manualLock?.category === 'weak';
      const lockedMastered =
        prev.manualLock?.category === 'mastered' || (prev.source === 'manual' && prev.category === 'mastered');

      let nextCategory: MemoryCategory;
      let nextManualLock = prev.manualLock;
      let nextReviewAt = prev.nextMemoryReviewAt;

      if (lockedWeak) {
        if (raw.source === 'manual') {
          nextCategory = raw.category;
          nextManualLock =
            raw.category === 'mastered'
              ? (raw.manualLock ?? { category: 'mastered', lockedAt: now })
              : raw.category === 'weak'
                ? (raw.manualLock ?? { category: 'weak', lockedAt: now })
                : undefined;
          nextReviewAt = raw.category === 'mastered' ? undefined : (raw.nextMemoryReviewAt ?? prev.nextMemoryReviewAt ?? now);
        } else if (raw.unlockManualWeak && raw.category === 'mastered') {
          // Empirical pass in explicit review / Feynman / transfer quiz unlocks the manual weak lock
          nextCategory = 'mastered';
          nextManualLock = undefined;
          nextReviewAt = undefined;
        } else {
          // Anti-silent-overwrite guard: background auto extraction MUST NEVER upgrade a manual-weak item back to mastered
          nextCategory = 'weak';
          nextManualLock = prev.manualLock;
          nextReviewAt = prev.nextMemoryReviewAt;
        }
      } else {
        if (raw.source === 'manual') {
          nextCategory = raw.category;
          nextManualLock =
            raw.manualLock ??
            (raw.category === 'weak' || raw.category === 'mastered'
              ? { category: raw.category, lockedAt: now }
              : undefined);
          nextReviewAt =
            raw.category === 'mastered'
              ? undefined
              : raw.category === 'weak'
                ? (raw.nextMemoryReviewAt ?? now)
                : undefined;
        } else if (raw.category === 'mastered') {
          nextCategory = 'mastered';
          nextReviewAt = undefined;
        } else if (lockedMastered && raw.source === 'auto') {
          nextCategory = 'mastered';
        } else {
          nextCategory = raw.category;
          if (raw.category === 'weak' && prev.category !== 'weak') {
            nextReviewAt = raw.nextMemoryReviewAt ?? now;
          }
        }
      }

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
        manualLock: nextManualLock,
        nextMemoryReviewAt: nextReviewAt,
        sourceMaterialId: raw.sourceMaterialId ?? prev.sourceMaterialId,
        sourceQuestionId: raw.sourceQuestionId ?? prev.sourceQuestionId,
        sourceExploreTopicId: raw.sourceExploreTopicId ?? prev.sourceExploreTopicId,
        sourceLessonId: raw.sourceLessonId ?? prev.sourceLessonId,
        sourceLabel: raw.sourceLabel ?? prev.sourceLabel,
        updatedAt: now,
      };
    } else {
      const initialManualLock =
        raw.manualLock ??
        (raw.source === 'manual' && (raw.category === 'weak' || raw.category === 'mastered')
          ? { category: raw.category, lockedAt: now }
          : undefined);
      const item: LearnerMemoryItem = {
        id: createId('mem'),
        subject,
        concept,
        detail,
        category: raw.category,
        confidence: Math.max(1, Math.min(5, raw.confidence || 3)),
        hitCount: Math.max(1, hitDelta),
        source: raw.source,
        ...(initialManualLock ? { manualLock: initialManualLock } : {}),
        ...(raw.category === 'weak'
          ? { nextMemoryReviewAt: raw.nextMemoryReviewAt ?? now }
          : {}),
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

  // Keep manual entries & balance bounded reinforcement, recency decay, and a 3-day new-memory protection window
  const DAY_MS = 86_400_000;
  const computeRetentionScore = (m: LearnerMemoryItem): number => {
    const ageDays = Math.max(0, (now - (m.updatedAt || now)) / DAY_MS);
    const hitScore = Math.min(6, Math.log2(Math.max(1, m.hitCount) + 1) * 1.6);
    const recencyScore = 6 / (1 + ageDays / 14);
    const protectionBonus = ageDays < 3 ? 3.5 : 0;
    return hitScore + recencyScore + protectionBonus + (m.confidence || 3) * 0.25;
  };

  return list
    .sort((a, b) => {
      const aProtected = a.source === 'manual' || Boolean(a.manualLock);
      const bProtected = b.source === 'manual' || Boolean(b.manualLock);
      if (aProtected !== bProtected) return aProtected ? -1 : 1;
      const diff = computeRetentionScore(b) - computeRetentionScore(a);
      if (Math.abs(diff) > 1e-6) return diff;
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, MAX_STORED_MEMORIES);
}

export function extractLocalMemorySignals(params: {
  subject: string;
  conceptNames: string[];
  outcome: 'mastered' | 'weak' | 'reinforce';
  detail?: string;
  sourceRef?: MemorySourceRef;
  unlockManualWeak?: boolean;
}): IncomingMemorySignal[] {
  const { subject, conceptNames, outcome, detail, sourceRef, unlockManualWeak } = params;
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
    ...(unlockManualWeak ? { unlockManualWeak: true } : {}),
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
      memoryId: m.id,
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
      lines.push(
        `  * [${collapseMemoryWhitespace(m.subject)}] ${collapseMemoryWhitespace(m.concept)}（${collapseMemoryWhitespace(m.detail)} · 已实战 ${m.hitCount} 次）`
      );
    }
  }

  if (weak.length) {
    lines.push(`- 近期曾卡壳或模糊的环节（讲解或提问时优先确认这一块）：`);
    for (const m of weak) {
      lines.push(
        `  * [${collapseMemoryWhitespace(m.subject)}] ${collapseMemoryWhitespace(m.concept)}：${collapseMemoryWhitespace(m.detail)}`
      );
    }
  }

  if (habits.length) {
    lines.push(`- 个人理解习惯与偏好：`);
    for (const m of habits) {
      lines.push(`  * ${collapseMemoryWhitespace(m.concept)}：${collapseMemoryWhitespace(m.detail)}`);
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

interface MathSpan {
  start: number;
  end: number; // exclusive; Infinity if unclosed
}

function scanMathSpans(text: string): MathSpan[] {
  const spans: MathSpan[] = [];
  const len = text.length;
  let i = 0;

  const isEscaped = (idx: number): boolean => {
    let slashes = 0;
    for (let k = idx - 1; k >= 0 && text[k] === '\\'; k--) slashes++;
    return slashes % 2 === 1;
  };

  while (i < len) {
    const ch = text[i];

    // Skip inline code spans (`...`) so shell/code `$var` is never misread as LaTeX
    if (ch === '`') {
      const closeTick = text.indexOf('`', i + 1);
      if (closeTick !== -1) {
        i = closeTick + 1;
        continue;
      }
    }

    // Display math $$...$$
    if (ch === '$' && text[i + 1] === '$' && !isEscaped(i)) {
      let j = i + 2;
      let closed = -1;
      while (j < len - 1) {
        if (text[j] === '$' && text[j + 1] === '$' && !isEscaped(j)) {
          closed = j + 2;
          break;
        }
        j++;
      }
      if (closed !== -1) {
        spans.push({ start: i, end: closed });
        i = closed;
      } else {
        spans.push({ start: i, end: Infinity });
        break;
      }
      continue;
    }

    // Inline math $...$
    if (ch === '$' && !isEscaped(i)) {
      let j = i + 1;
      let closed = -1;
      while (j < len) {
        if (text[j] === '\n') break;
        if (text[j] === '$' && !isEscaped(j)) {
          closed = j + 1;
          break;
        }
        j++;
      }
      if (closed !== -1 && closed > i + 2) {
        spans.push({ start: i, end: closed });
        i = closed;
      } else {
        spans.push({ start: i, end: Infinity });
        break;
      }
      continue;
    }

    // Display \[...\] or inline \(...\)
    if (ch === '\\' && (text[i + 1] === '(' || text[i + 1] === '[') && !isEscaped(i)) {
      const closer = text[i + 1] === '(' ? '\\)' : '\\]';
      const closeIdx = text.indexOf(closer, i + 2);
      if (closeIdx !== -1) {
        spans.push({ start: i, end: closeIdx + 2 });
        i = closeIdx + 2;
      } else {
        spans.push({ start: i, end: Infinity });
        break;
      }
      continue;
    }

    i++;
  }

  return spans;
}

function avoidMidSurrogate(text: string, cut: number): number {
  if (cut <= 0 || cut >= text.length) return cut;
  const code = text.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) return cut - 1;
  return cut;
}

/**
 * Truncates text safely around LaTeX math boundaries (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`).
 * Never slices inside an unclosed formula and automatically heals legacy truncated `$...` tails.
 */
export function safeTruncateWithMath(text: string, maxLen: number, ellipsis = '…'): string {
  const clean = (text || '').trim();
  if (!clean || maxLen <= 0) return '';

  const spans = scanMathSpans(clean);
  const unclosed = spans.find((s) => !Number.isFinite(s.end));

  // If the string itself already ends with an unclosed math delimiter (legacy saved data), trim cleanly before it
  if (unclosed && unclosed.start <= maxLen) {
    const before = clean
      .slice(0, unclosed.start)
      .replace(/[\s,，、；;:：(\[（【]+$/, '')
      .trimEnd();
    return before ? `${before}${ellipsis}` : '';
  }

  if (clean.length <= maxLen && !unclosed) {
    return clean;
  }

  let cut = maxLen;
  const hitSpan = spans.find((s) => s.start < cut && cut < s.end);
  if (hitSpan) {
    if (Number.isFinite(hitSpan.end)) {
      const overshootAllowance = hitSpan.start === 0 ? 32 : 18;
      if (hitSpan.end <= maxLen + overshootAllowance) {
        cut = hitSpan.end;
      } else if (hitSpan.start > 0) {
        cut = hitSpan.start;
      } else {
        // String begins with a very long formula: strip outer delimiters safely rather than leaking an odd `$`
        const stripped = clean.replace(/^\$\$?/, '').replace(/\$\$?$/, '');
        return `${stripped.slice(0, Math.max(1, maxLen - ellipsis.length)).trimEnd()}${ellipsis}`;
      }
    } else {
      cut = hitSpan.start;
    }
  }

  cut = avoidMidSurrogate(clean, cut);
  if (cut >= clean.length) return clean;
  const head = clean.slice(0, cut).trimEnd();
  return head ? `${head}${ellipsis}` : '';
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

  const summary =
    safeTruncateWithMath(cleanText(summarySource), 44) ||
    safeTruncateWithMath(cleanText(fallbackTitle), 44);
  const lastTurn = turns[turns.length - 1];
  const waitingForCheck = lastTurn?.id === completedAssistant.id && Boolean(lastCheck);

  let nextFocus = '可继续追问或做一次费曼复述检验';
  if (masteryBlock) {
    nextFocus = '本节要点已顺畅走通，可检验巩固或进入下一步';
  } else if (waitingForCheck && lastCheck && lastCheck.t === 'check') {
    nextFocus = `待回应小问：${safeTruncateWithMath(cleanText(lastCheck.prompt), 28)}`;
  } else if (hintsBlock && hintsBlock.items[0]) {
    nextFocus = `可顺着追问：${safeTruncateWithMath(cleanText(hintsBlock.items[0]), 28)}`;
  }

  return {
    summary,
    nextFocus,
    updatedAt: Date.now(),
  };
}
