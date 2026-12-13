import { ReviewSchedule } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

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

  return {
    nextReviewAt: now + intervalDays * DAY_MS,
    intervalDays,
    easeFactor: Number(easeFactor.toFixed(2)),
    reviewCount: base.reviewCount + 1,
    lastReviewedAt: now,
  };
}

export function isDueForReview(schedule?: ReviewSchedule, now = Date.now()): boolean {
  if (!schedule) return false;
  return schedule.nextReviewAt <= now;
}

export function formatRelativeReview(schedule?: ReviewSchedule, now = Date.now()): string {
  if (!schedule) return '尚未安排复习';
  const diff = schedule.nextReviewAt - now;
  if (diff <= 0) return '今天该温习啦';
  const days = Math.ceil(diff / DAY_MS);
  if (days === 1) return '明天温习';
  return `${days} 天后温习`;
}
