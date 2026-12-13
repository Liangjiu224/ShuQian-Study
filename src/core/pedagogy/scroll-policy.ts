import { TeachingDepthMode, TeachingTurn } from '../types';

/**
 * Determines whether opening a lesson or question view should scroll directly
 * to the bottom (to resume an unfinished interaction/check) or stay at the top
 * (to review a completed or untouched lesson from the beginning).
 */
export function shouldScrollToBottomOnEntry(params: {
  completed: boolean;
  turns: TeachingTurn[];
}): boolean {
  if (params.completed || params.turns.length === 0) return false;
  const lastCompletedAi = [...params.turns]
    .reverse()
    .find((t) => t.role === 'assistant' && !t.streaming && t.blocks.length > 0);
  if (lastCompletedAi?.blocks.some((b) => b.t === 'mastery_ready')) {
    return false;
  }
  return true;
}

/**
 * Computes the optimal scrollTop on re-entering a lesson/question (3A):
 * - Completed lessons scroll to 0 for top-to-bottom review.
 * - Unfinished lessons anchor cleanly to the start of the latest AI turn
 *   (or its unanswered interactive check card if the turn is taller than the viewport),
 *   never overshooting down past the dialogue into extension recommendation cards.
 */
export function computeSmartEntryScrollTop(params: {
  jumpBottom: boolean;
  containerHeight: number;
  scrollHeight: number;
  lastTurnTop?: number;
  lastTurnHeight?: number;
  hasUnansweredCheck?: boolean;
}): number {
  if (!params.jumpBottom) return 0;
  const maxScroll = Math.max(0, params.scrollHeight - params.containerHeight);
  if (params.lastTurnTop === undefined || params.lastTurnHeight === undefined) {
    return maxScroll;
  }
  const turnStart = Math.max(0, params.lastTurnTop - 12);
  if (params.lastTurnHeight <= params.containerHeight - 24) {
    return Math.min(maxScroll, turnStart);
  }
  if (params.hasUnansweredCheck) {
    const turnBottomAligned = params.lastTurnTop + params.lastTurnHeight - params.containerHeight + 20;
    return Math.min(maxScroll, Math.max(turnStart, turnBottomAligned));
  }
  return Math.min(maxScroll, turnStart);
}

/**
 * Resolves the effective pedagogy pacing & depth for a given study scene (C-Smart):
 * - StudyRoom defaults to crisp, exam-focused efficiency ('compact').
 * - Free Exploration defaults to rich popular-science origins & uninterrupted flow ('deep').
 * Explicit topic overrides or global settings take precedence cleanly.
 */
export function resolveEffectiveTeachingDepth(
  mode: TeachingDepthMode | undefined,
  scene: 'study' | 'explore',
  topicOverride?: 'deep' | 'compact'
): 'deep' | 'compact' {
  if (scene === 'explore' && (topicOverride === 'deep' || topicOverride === 'compact')) {
    return topicOverride;
  }
  if (mode === 'deep') return 'deep';
  if (mode === 'compact') return 'compact';
  return scene === 'explore' ? 'deep' : 'compact';
}

export interface SortableStudyItem {
  pinned?: boolean;
  pinnedAt?: number;
  updatedAt?: number;
  createdAt?: number;
}

/**
 * Sorts Desk materials or Exploration topics with pinned items on top,
 * ordered by most recent chat/update timestamp descending.
 */
export function sortTasksByPinnedAndRecent<T extends SortableStudyItem>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    if (a.pinned && b.pinned) {
      const aPinTime = a.pinnedAt ?? a.updatedAt ?? a.createdAt ?? 0;
      const bPinTime = b.pinnedAt ?? b.updatedAt ?? b.createdAt ?? 0;
      if (bPinTime !== aPinTime) return bPinTime - aPinTime;
    }
    const aRecent = a.updatedAt ?? a.createdAt ?? 0;
    const bRecent = b.updatedAt ?? b.createdAt ?? 0;
    return bRecent - aRecent;
  });
}
