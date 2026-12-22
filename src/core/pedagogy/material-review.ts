import { extractJsonObject } from '../ai/jsonl-parser';
import { createId } from '../ingest/queue';
import type {
  LearnerMemoryItem,
  MaterialFinalExamMode,
  MaterialReviewCheckpoint,
  MaterialReviewKind,
  MaterialReviewQuestionItem,
  MaterialReviewWeakGap,
  QuestionItem,
  StudyMaterial,
  StudyReviewMilestoneEvery,
} from '../types';
import { IncomingMemorySignal, normalizeConceptKey, sanitizeMemoryText } from './memory';
import { computeMaterialProgress, isQuestionCompleted, MaterialProgressSummary } from './progress';
import type { MaterialReviewPromptContext } from './prompts';

export interface QuestionFrictionReport {
  questionId: string;
  indexLabel: string;
  concept: string;
  frictionScore: number;
  signals: string[];
}

export interface MilestoneTriggerEvaluation {
  shouldPrompt: boolean;
  completedCount: number;
  newlyCompletedCount: number;
  targetQuestions: QuestionItem[];
}

export interface MaterialFinalReviewEligibility {
  progress: MaterialProgressSummary;
  canEarlyFinal: boolean;
  isFullComplete: boolean;
  latestFinalCheckpoint?: MaterialReviewCheckpoint;
}

const UNCERTAIN_USER_TURN_RE = /(?:不懂|没懂|卡住|不太懂|选错|错了|搞混|分不清|不确定|为什么|没明白|忘了)/;

/**
 * Aggregates observable learning-friction evidence for a single question so milestone & final reviews
 * target real confusion points rather than generic random trivia.
 */
export function collectQuestionFrictionSignals(
  question: QuestionItem,
  memories?: LearnerMemoryItem[]
): QuestionFrictionReport {
  const signals: string[] = [];
  let frictionScore = 0;

  if (question.diagnostic) {
    if (
      question.diagnostic.level === 'zero_base' ||
      question.diagnostic.level === 'concept_fuzzy' ||
      question.diagnostic.level === 'stuck_midway'
    ) {
      frictionScore += 2;
      signals.push(
        question.diagnostic.level === 'zero_base'
          ? '初学时从零补齐前置基础'
          : question.diagnostic.level === 'stuck_midway'
            ? '解题中途曾出现思路卡点'
            : '相关概念边界曾较模糊'
      );
    }
    if (question.diagnostic.stuckNote?.trim()) {
      frictionScore += 2;
      signals.push(`自述卡点：${question.diagnostic.stuckNote.trim().slice(0, 48)}`);
    }
    if (question.diagnostic.confusedQuote?.trim()) {
      frictionScore += 1.5;
      signals.push(`曾困惑片段：${question.diagnostic.confusedQuote.trim().slice(0, 42)}`);
    }
    const fuzzyPrereqs = (question.prerequisites || [])
      .filter((p) => question.diagnostic?.conceptStates?.[p.id] && question.diagnostic.conceptStates[p.id] !== 'know')
      .map((p) => p.name);
    if (fuzzyPrereqs.length > 0) {
      frictionScore += fuzzyPrereqs.length;
      signals.push(`薄弱前置：${fuzzyPrereqs.slice(0, 3).join('、')}`);
    }
  }

  for (const br of question.branches || []) {
    frictionScore += br.resolved ? 1.2 : 2.2;
    const anchor = (br.anchorText || br.title || '').replace(/\s+/g, ' ').trim().slice(0, 32);
    if (anchor) signals.push(`划词追问：${anchor}`);
  }

  const failedFeynman = (question.feynmanAttempts || []).filter((f) => f.verdict !== 'mastered');
  if (failedFeynman.length > 0) {
    frictionScore += 2.5;
    signals.push('费曼复述曾存在漏项或偏差');
  }

  const failedQuizzes = (question.transferQuizzes || []).filter((q) => q.passed === false);
  if (failedQuizzes.length > 0) {
    frictionScore += 2.5;
    signals.push(`同类变式小测曾答错 ${failedQuizzes.length} 次`);
  }

  const visibleUserTurns = (question.turns || []).filter((t) => t.role === 'user' && !t.hidden);
  if (visibleUserTurns.length >= 3) {
    frictionScore += 1.2;
    signals.push(`经过 ${visibleUserTurns.length} 轮追问才逐步理顺`);
  }
  const uncertainTurn = visibleUserTurns.find((t) => UNCERTAIN_USER_TURN_RE.test(t.userText || ''));
  if (uncertainTurn?.userText) {
    frictionScore += 1;
    signals.push(`提问聚焦：${uncertainTurn.userText.replace(/\s+/g, ' ').trim().slice(0, 36)}`);
  }

  const conceptTag = (question.subjectTag || '').trim();
  if (memories && memories.length > 0) {
    const qWeakMems = memories.filter((m) => {
      if (m.category !== 'weak') return false;
      if (m.sourceQuestionId && m.sourceQuestionId === question.id) return true;
      if (conceptTag && normalizeConceptKey('', m.concept) === normalizeConceptKey('', conceptTag)) return true;
      return false;
    });
    if (qWeakMems.length > 0) {
      frictionScore += 3;
      signals.push(`薄弱考点：${qWeakMems.map((m) => m.concept).slice(0, 2).join('、')}`);
    }
  }

  return {
    questionId: question.id,
    indexLabel: question.indexLabel,
    concept: conceptTag || question.indexLabel,
    frictionScore,
    signals: Array.from(new Set(signals)).slice(0, 5),
  };
}

/**
 * Evaluates whether the learner has newly completed enough questions (`milestoneEvery`) since the
 * last milestone checkpoint/dismissal to offer a gentle, non-blocking interleaved mini-review.
 * When a multi-question paper reaches 100% completion, defers directly to the Final Comprehensive Exam.
 */
export function evaluateMilestoneTrigger(
  material: StudyMaterial,
  milestoneEvery: StudyReviewMilestoneEvery,
  memories?: LearnerMemoryItem[]
): MilestoneTriggerEvaluation {
  const questions = material.questions || [];
  const completedQuestions = questions.filter(isQuestionCompleted);
  const completedCount = completedQuestions.length;

  if (!milestoneEvery || milestoneEvery <= 0 || completedCount === 0) {
    return { shouldPrompt: false, completedCount, newlyCompletedCount: 0, targetQuestions: [] };
  }

  // On 100% completion of a paper (>= 2 questions), highlight the Whole-Paper Final Exam instead of double-prompting.
  if (questions.length >= 2 && completedCount >= questions.length) {
    return { shouldPrompt: false, completedCount, newlyCompletedCount: 0, targetQuestions: [] };
  }

  const checkpoints = material.reviewCheckpoints || [];
  const coveredIds = new Set<string>();
  let maxCheckpointCount = 0;
  for (const cp of checkpoints) {
    if (cp.completedCountAtTrigger > maxCheckpointCount) {
      maxCheckpointCount = cp.completedCountAtTrigger;
    }
    for (const qId of cp.questionIdsCovered || []) {
      coveredIds.add(qId);
    }
  }

  const coveredCompletedCount = completedQuestions.filter((q) => coveredIds.has(q.id)).length;
  const baselineCount = Math.max(
    material.lastMilestonePromptCount || 0,
    maxCheckpointCount,
    coveredCompletedCount
  );

  const newlyCompletedCount = Math.max(0, completedCount - baselineCount);
  if (newlyCompletedCount < milestoneEvery) {
    return { shouldPrompt: false, completedCount, newlyCompletedCount, targetQuestions: [] };
  }

  const uncovered = completedQuestions.filter((q) => !coveredIds.has(q.id));
  const pool = uncovered.length >= milestoneEvery ? uncovered : completedQuestions;
  const recentBatch = pool.slice(-milestoneEvery);

  const rankedTargets = [...recentBatch].sort((a, b) => {
    const fa = collectQuestionFrictionSignals(a, memories).frictionScore;
    const fb = collectQuestionFrictionSignals(b, memories).frictionScore;
    return fb - fa;
  });

  return {
    shouldPrompt: true,
    completedCount,
    newlyCompletedCount,
    targetQuestions: rankedTargets,
  };
}

/**
 * Determines visibility of the Whole-Paper Final Comprehensive Exam entries:
 * - `>= 70%` and `< 100%`: calm permanent lightweight entry on MaterialPage (`canEarlyFinal`).
 * - `100%`: highlighted primary entry on MaterialPage & at end of the final question in StudyRoomPage (`isFullComplete`).
 */
export function getMaterialFinalReviewEligibility(material: StudyMaterial): MaterialFinalReviewEligibility {
  const progress = computeMaterialProgress(material);
  const checkpoints = material.reviewCheckpoints || [];
  const finalCps = checkpoints.filter((cp) => cp.kind === 'final').sort((a, b) => b.createdAt - a.createdAt);
  const latestFinalCheckpoint = finalCps[0];
  const isFullComplete = progress.total > 0 && progress.completed === progress.total;
  const canEarlyFinal = progress.total > 0 && !isFullComplete && progress.percent >= 70;
  return {
    progress,
    canEarlyFinal,
    isFullComplete,
    latestFinalCheckpoint,
  };
}

/**
 * Selects target question contexts and exact item count for either a milestone mini-review (1~2 items)
 * or a whole-paper final exam (`weak_focus`: 3 items, `comprehensive`: 5 items).
 */
export function selectQuestionsForReview(params: {
  material: StudyMaterial;
  kind: MaterialReviewKind;
  mode?: MaterialFinalExamMode;
  milestoneTargets?: QuestionItem[];
  memories?: LearnerMemoryItem[];
}): { itemCount: number; contexts: MaterialReviewPromptContext[]; questionIdsCovered: string[] } {
  const { material, kind, mode = 'comprehensive', milestoneTargets, memories } = params;
  const allQuestions = material.questions || [];
  if (allQuestions.length === 0) {
    return { itemCount: 0, contexts: [], questionIdsCovered: [] };
  }

  const toContext = (q: QuestionItem): MaterialReviewPromptContext => {
    const friction = collectQuestionFrictionSignals(q, memories);
    return {
      id: q.id,
      indexLabel: q.indexLabel,
      concept: friction.concept,
      stem: q.stem,
      options: q.options,
      keyInsight: q.hiddenScaffold?.keyInsight,
      frictionSignals: friction.signals,
    };
  };

  if (kind === 'milestone') {
    const basePool =
      milestoneTargets && milestoneTargets.length > 0
        ? milestoneTargets
        : allQuestions.filter(isQuestionCompleted).slice(-4);
    const chosen = basePool.length > 0 ? basePool : allQuestions.slice(0, 2);
    const ranked = [...chosen].sort(
      (a, b) =>
        collectQuestionFrictionSignals(b, memories).frictionScore -
        collectQuestionFrictionSignals(a, memories).frictionScore
    );
    const itemCount = ranked.length >= 2 ? 2 : 1;
    return {
      itemCount,
      contexts: ranked.map(toContext),
      questionIdsCovered: ranked.map((q) => q.id),
    };
  }

  const rankedAll = [...allQuestions].sort((a, b) => {
    const fa = collectQuestionFrictionSignals(a, memories).frictionScore;
    const fb = collectQuestionFrictionSignals(b, memories).frictionScore;
    if (fb !== fa) return fb - fa;
    return (isQuestionCompleted(b) ? 1 : 0) - (isQuestionCompleted(a) ? 1 : 0);
  });

  if (mode === 'weak_focus') {
    const selected = rankedAll.slice(0, Math.min(4, rankedAll.length));
    return {
      itemCount: 3,
      contexts: selected.map(toContext),
      questionIdsCovered: selected.map((q) => q.id),
    };
  }

  const picked: QuestionItem[] = [];
  const seenIds = new Set<string>();
  const seenTags = new Set<string>();

  for (const q of rankedAll) {
    if (picked.length >= 5) break;
    const tagKey = (q.subjectTag || q.indexLabel).trim().toLowerCase();
    if (!seenTags.has(tagKey)) {
      seenTags.add(tagKey);
      seenIds.add(q.id);
      picked.push(q);
    }
  }
  for (const q of rankedAll) {
    if (picked.length >= Math.min(6, allQuestions.length)) break;
    if (!seenIds.has(q.id)) {
      seenIds.add(q.id);
      picked.push(q);
    }
  }

  return {
    itemCount: 5,
    contexts: picked.map(toContext),
    questionIdsCovered: allQuestions.filter(isQuestionCompleted).map((q) => q.id),
  };
}

/**
 * Extracts a normalized uppercase MCQ choice letter ("A".."D") from either a full option text
 * ("B. 沿斜面向下") or a bare letter ("b").
 */
export function extractChoiceLetter(raw?: string): string {
  const text = (raw || '').trim();
  if (!text) return '';
  const match = text.match(/^([A-Da-d])(?:\s*[.、:：)\]]|\s*$)/);
  return match ? match[1].toUpperCase() : '';
}

/**
 * Parses the LLM JSON output from `buildMaterialReviewGenPrompt` into clean review question items,
 * mapping source question references back to actual material questions for 1-click jump links.
 */
export function parseMaterialReviewGenOutput(
  raw: string,
  fallbackContexts: MaterialReviewPromptContext[]
): MaterialReviewQuestionItem[] {
  const parsed = extractJsonObject(raw) as {
    items?: Array<{
      sourceQuestionId?: string;
      sourceIndexLabel?: string;
      concept?: string;
      stem?: string;
      options?: unknown;
      correctOptionLetter?: string;
      referenceAnswer?: string;
      explanation?: string;
    }>;
  } | null;

  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  const ctxById = new Map(fallbackContexts.map((c) => [c.id, c]));
  const ctxByIndex = new Map(fallbackContexts.map((c) => [c.indexLabel.trim(), c]));

  const out: MaterialReviewQuestionItem[] = [];
  for (let i = 0; i < rawItems.length; i++) {
    const row = rawItems[i];
    if (!row || typeof row.stem !== 'string' || !row.stem.trim()) continue;
    const matchedCtx =
      (row.sourceQuestionId && ctxById.get(row.sourceQuestionId.trim())) ||
      (row.sourceIndexLabel && ctxByIndex.get(row.sourceIndexLabel.trim())) ||
      fallbackContexts[i % Math.max(1, fallbackContexts.length)];

    const cleanOptions = Array.isArray(row.options)
      ? row.options.map((o) => String(o || '').trim()).filter(Boolean)
      : [];
    const options = cleanOptions.length >= 2 ? cleanOptions.slice(0, 6) : undefined;
    const letter = options ? extractChoiceLetter(row.correctOptionLetter) : '';

    out.push({
      id: createId('mrq'),
      sourceQuestionId: matchedCtx?.id,
      sourceIndexLabel: row.sourceIndexLabel?.trim() || matchedCtx?.indexLabel,
      concept: (row.concept || matchedCtx?.concept || `核心考点 ${i + 1}`).trim().slice(0, 32),
      stem: row.stem.trim(),
      options,
      ...(letter ? { correctOptionLetter: letter } : {}),
      referenceAnswer: typeof row.referenceAnswer === 'string' ? row.referenceAnswer.trim() : undefined,
      explanation: typeof row.explanation === 'string' ? row.explanation.trim() : undefined,
    });
  }
  return out;
}

/**
 * Merges deterministic MCQ grading with AI evaluation JSON to produce a saved `MaterialReviewCheckpoint`
 * complete with accuracy score, solid concept pills, and actionable weak-gap jump targets.
 */
export function finalizeMaterialReviewCheckpoint(params: {
  kind: MaterialReviewKind;
  mode?: MaterialFinalExamMode;
  completedCountAtTrigger: number;
  questionIdsCovered: string[];
  items: MaterialReviewQuestionItem[];
  evalRaw?: string;
}): MaterialReviewCheckpoint {
  const { kind, mode, completedCountAtTrigger, questionIdsCovered, items, evalRaw } = params;

  const parsedEval = evalRaw
    ? (extractJsonObject(evalRaw) as {
        results?: Array<{ id?: string; passed?: boolean; feedback?: string }>;
        summary?: string;
      } | null)
    : null;

  const evalMap = new Map<string, { passed?: boolean; feedback?: string }>();
  if (Array.isArray(parsedEval?.results)) {
    for (const r of parsedEval.results) {
      if (r && typeof r.id === 'string') {
        evalMap.set(r.id.trim(), {
          passed: typeof r.passed === 'boolean' ? r.passed : undefined,
          feedback: typeof r.feedback === 'string' ? r.feedback.trim() : undefined,
        });
      }
    }
  }

  const gradedItems: MaterialReviewQuestionItem[] = items.map((item) => {
    const aiRes = evalMap.get(item.id);
    const ans = (item.studentAnswer || '').trim();
    const isMcq = Boolean(item.options && item.options.length >= 2);
    const expectedLetter = isMcq ? extractChoiceLetter(item.correctOptionLetter) : '';
    const chosenLetter = isMcq ? extractChoiceLetter(ans) : '';

    let passed: boolean;
    if (isMcq && expectedLetter && chosenLetter) {
      passed = chosenLetter === expectedLetter;
    } else if (typeof aiRes?.passed === 'boolean') {
      passed = aiRes.passed;
    } else if (isMcq && expectedLetter) {
      passed = false;
    } else {
      passed = ans.length >= 6;
    }

    const fallbackFeedback = passed
      ? item.explanation || '抓住了本题的核心判断点。'
      : item.explanation ||
        (item.referenceAnswer ? `参考要点：${item.referenceAnswer}` : '这一处还有易混点，建议回看对应原题。');

    return {
      ...item,
      studentAnswer: ans,
      passed,
      feedback: aiRes?.feedback || fallbackFeedback,
    };
  });

  const total = gradedItems.length;
  const passedCount = gradedItems.filter((it) => it.passed).length;
  const scorePercent = total > 0 ? Math.round((passedCount / total) * 100) : 0;

  const failedConceptKeys = new Set<string>();
  const weakConcepts: MaterialReviewWeakGap[] = [];
  const seenWeakKeys = new Set<string>();

  for (const it of gradedItems) {
    if (!it.passed) {
      const cKey = normalizeConceptKey('', it.concept);
      failedConceptKeys.add(cKey);
      if (!seenWeakKeys.has(cKey)) {
        seenWeakKeys.add(cKey);
        weakConcepts.push({
          concept: it.concept,
          sourceQuestionId: it.sourceQuestionId,
          sourceIndexLabel: it.sourceIndexLabel,
          note: (it.feedback || it.explanation || it.referenceAnswer || '').slice(0, 120),
        });
      }
    }
  }

  const solidConcepts: string[] = [];
  const seenSolidKeys = new Set<string>();
  for (const it of gradedItems) {
    if (it.passed) {
      const cKey = normalizeConceptKey('', it.concept);
      if (!failedConceptKeys.has(cKey) && !seenSolidKeys.has(cKey)) {
        seenSolidKeys.add(cKey);
        solidConcepts.push(it.concept);
      }
    }
  }

  const defaultSummary =
    scorePercent === 100
      ? `本轮 ${total} 道验收题全部通过，核心考点区分清晰。`
      : weakConcepts.length > 0
        ? `答对 ${passedCount}/${total} 题，建议重点回看「${weakConcepts.map((w) => w.concept).slice(0, 2).join('、')}」并巩固对应原题。`
        : `答对 ${passedCount}/${total} 题，整体基础稳步提升。`;

  return {
    id: createId('mrcp'),
    kind,
    ...(kind === 'final' && mode ? { mode } : {}),
    createdAt: Date.now(),
    completedCountAtTrigger,
    questionIdsCovered: Array.from(new Set(questionIdsCovered)),
    items: gradedItems,
    scorePercent,
    solidConcepts,
    weakConcepts,
    summary: (parsedEval?.summary || '').trim() || defaultSummary,
  };
}

/**
 * Converts a completed milestone/final review checkpoint into learner memory signals
 * so passed concepts reinforce mastery and missed concepts surface as weak points in future sessions.
 */
export function buildReviewMemorySignals(params: {
  subject: string;
  materialId: string;
  materialTitle: string;
  checkpoint: MaterialReviewCheckpoint;
}): IncomingMemorySignal[] {
  const { subject, materialId, materialTitle, checkpoint } = params;
  const cleanSubject = (subject || '综合').trim() || '综合';
  const signals: IncomingMemorySignal[] = [];

  for (const it of checkpoint.items) {
    const cleanConcept = sanitizeMemoryText(it.concept);
    if (!cleanConcept || cleanConcept.length < 2) continue;
    const label = `${materialTitle}${it.sourceIndexLabel ? ` · ${it.sourceIndexLabel}` : ''}`;
    if (it.passed) {
      signals.push({
        subject: cleanSubject,
        concept: cleanConcept,
        detail:
          checkpoint.kind === 'final'
            ? `在整卷综合验收中对「${cleanConcept}」辨析作答准确`
            : `在阶段穿插回顾中对「${cleanConcept}」辨析作答准确`,
        category: 'mastered',
        confidence: 4,
        source: 'auto',
        unlockManualWeak: true,
        sourceMaterialId: materialId,
        sourceQuestionId: it.sourceQuestionId,
        sourceLabel: label,
      });
    } else {
      const note = sanitizeMemoryText(it.feedback || it.explanation || '').slice(0, 110);
      signals.push({
        subject: cleanSubject,
        concept: cleanConcept,
        detail:
          note ||
          `在${checkpoint.kind === 'final' ? '整卷验收' : '阶段回顾'}中对「${cleanConcept}」仍有易混偏差，需回看巩固`,
        category: 'weak',
        confidence: 4,
        source: 'auto',
        sourceMaterialId: materialId,
        sourceQuestionId: it.sourceQuestionId,
        sourceLabel: label,
      });
    }
  }

  return signals;
}
