import { LearnerMemoryItem, MentalModelCard, ReviewSchedule } from '../types';

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Creates an initial spaced-repetition schedule (first review in 1 day).
 */
export function createInitialReviewSchedule(now = Date.now()): ReviewSchedule {
  return {
    nextReviewAt: now + DAY_MS,
    intervalDays: 1,
    easeFactor: 2.3,
    reviewCount: 0,
    lastReviewedAt: now,
  };
}

/**
 * Updates review schedule using a gentle student-friendly SM-2 curve:
 * - quality = 'easy' (秒懂记住): grows smoothly (1d -> 3d -> 7d -> 16d)
 * - quality = 'good' (想了一下会了): steady reinforcement (1d -> 2d -> 5d -> 11d)
 * - quality = 'hard' (又模糊了): resets to 1 day so it's reinforced tomorrow
 */
export function advanceReviewSchedule(
  prev: ReviewSchedule | undefined,
  quality: 'hard' | 'good' | 'easy',
  now = Date.now()
): ReviewSchedule {
  const base = prev ?? createInitialReviewSchedule(now);
  let intervalDays = base.intervalDays;
  let easeFactor = base.easeFactor;

  if (quality === 'hard') {
    intervalDays = 1;
    easeFactor = Math.max(1.5, easeFactor - 0.25);
  } else if (quality === 'good') {
    if (base.reviewCount === 0) intervalDays = 2;
    else if (base.reviewCount === 1) intervalDays = 5;
    else intervalDays = Math.round(intervalDays * easeFactor);
  } else {
    easeFactor = Math.min(2.8, easeFactor + 0.15);
    if (base.reviewCount === 0) intervalDays = 3;
    else if (base.reviewCount === 1) intervalDays = 7;
    else intervalDays = Math.round(intervalDays * (easeFactor + 0.2));
  }

  const isNewCardHard = quality === 'hard' && base.reviewCount === 0;
  return {
    nextReviewAt: now + intervalDays * DAY_MS,
    intervalDays,
    easeFactor: Number(easeFactor.toFixed(2)),
    reviewCount: isNewCardHard ? 0 : base.reviewCount + 1,
    lastReviewedAt: now,
  };
}

export function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function isDueForReview(schedule?: ReviewSchedule, now = Date.now()): boolean {
  if (!schedule) return false;
  return startOfLocalDay(schedule.nextReviewAt) <= startOfLocalDay(now);
}

export function formatRelativeReview(schedule?: ReviewSchedule, now = Date.now()): string {
  if (!schedule) return '尚未安排复习';
  const diffDays = Math.round((startOfLocalDay(schedule.nextReviewAt) - startOfLocalDay(now)) / DAY_MS);
  if (diffDays <= 0) return '今天该温习啦';
  if (diffDays === 1) return '明天温习';
  return `${diffDays} 天后温习`;
}

export type DailyReviewQueueItem =
  | { kind: 'model'; id: string; model: MentalModelCard }
  | { kind: 'memory'; id: string; memory: LearnerMemoryItem };

export interface DailyReviewSummary {
  dueModelCount: number;
  dueWeakMemoryCount: number;
  totalDueCount: number;
  queue: DailyReviewQueueItem[];
}

/**
 * A weak learner memory is due for daily check-in if it has no postponed schedule or its
 * `nextMemoryReviewAt` falls on or before today (local day boundary).
 */
export function isMemoryDueForDailyReview(mem: LearnerMemoryItem, now = Date.now()): boolean {
  if (mem.category !== 'weak') return false;
  if (typeof mem.nextMemoryReviewAt !== 'number') return true;
  return startOfLocalDay(mem.nextMemoryReviewAt) <= startOfLocalDay(now);
}

/**
 * Aggregates due SM-2 MentalModelCards and due weak / manually-demoted LearnerMemoryItems
 * into a calm 3-minute daily check-in queue (default up to 6 items, max 8).
 * Prioritizes freshly marked "我还没掌握" items and most overdue mental models.
 */
export function buildDailyReviewQueue(params: {
  mentalModels: MentalModelCard[];
  learnerMemories?: LearnerMemoryItem[];
  maxItems?: number;
  now?: number;
}): DailyReviewSummary {
  const { mentalModels, learnerMemories = [], maxItems = 6, now = Date.now() } = params;
  const cap = Math.max(1, Math.min(8, Math.floor(maxItems)));

  const dueModels = (mentalModels || [])
    .filter((m) => isDueForReview(m.reviewSchedule, now))
    .sort((a, b) => (a.reviewSchedule?.nextReviewAt || 0) - (b.reviewSchedule?.nextReviewAt || 0));

  const dueWeakMemories = (learnerMemories || [])
    .filter((m) => isMemoryDueForDailyReview(m, now))
    .sort((a, b) => {
      const aLocked = a.manualLock?.category === 'weak' ? 1 : 0;
      const bLocked = b.manualLock?.category === 'weak' ? 1 : 0;
      if (aLocked !== bLocked) return bLocked - aLocked;
      if (aLocked && bLocked) {
        return (b.manualLock?.lockedAt || 0) - (a.manualLock?.lockedAt || 0);
      }
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

  const lockedMems = dueWeakMemories.filter((m) => m.manualLock?.category === 'weak');
  const otherMems = dueWeakMemories.filter((m) => m.manualLock?.category !== 'weak');

  const queue: DailyReviewQueueItem[] = [];
  const usedIds = new Set<string>();

  const pushModel = (m: MentalModelCard) => {
    const key = `model:${m.id}`;
    if (usedIds.has(key) || queue.length >= cap) return;
    usedIds.add(key);
    queue.push({ kind: 'model', id: key, model: m });
  };
  const pushMem = (m: LearnerMemoryItem) => {
    const key = `memory:${m.id}`;
    if (usedIds.has(key) || queue.length >= cap) return;
    usedIds.add(key);
    queue.push({ kind: 'memory', id: key, memory: m });
  };

  // 1. Prioritize newly marked "我还没掌握" items (up to half+1 of the session cap) interleaved with top overdue models
  const priorityMemCap = Math.min(lockedMems.length, Math.min(4, cap));
  let mIdx = 0;
  let lIdx = 0;
  while (queue.length < cap && (lIdx < priorityMemCap || mIdx < dueModels.length)) {
    if (lIdx < priorityMemCap) {
      pushMem(lockedMems[lIdx++]);
    }
    if (mIdx < dueModels.length && queue.length < cap) {
      pushModel(dueModels[mIdx++]);
    }
  }

  // 2. Fill remaining slots by interleaving remaining locked/other weak memories and due models
  const remainingMems = [...lockedMems.slice(lIdx), ...otherMems];
  let rIdx = 0;
  while (queue.length < cap && (mIdx < dueModels.length || rIdx < remainingMems.length)) {
    if (mIdx < dueModels.length) pushModel(dueModels[mIdx++]);
    if (rIdx < remainingMems.length && queue.length < cap) pushMem(remainingMems[rIdx++]);
  }

  return {
    dueModelCount: dueModels.length,
    dueWeakMemoryCount: dueWeakMemories.length,
    totalDueCount: dueModels.length + dueWeakMemories.length,
    queue,
  };
}
