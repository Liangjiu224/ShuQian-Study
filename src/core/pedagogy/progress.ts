import type { QuestionItem, StudyMaterial } from '../types';

/**
 * Returns true if a question has been completed by the learner:
 * - marked `mastered` (Feynman/self-verified) or `verified` (AI teaching reached `mastery_ready`), OR
 * - already contains a completed `mastery_ready` teaching block in its turn history
 *   (self-heals older saved sessions where the status field wasn't promoted yet).
 */
export function isQuestionCompleted(q: QuestionItem): boolean {
  if (q.masteryStatus === 'mastered' || q.masteryStatus === 'verified') return true;
  if (Array.isArray(q.turns)) {
    for (const turn of q.turns) {
      if (turn.role === 'assistant' && !turn.streaming && Array.isArray(turn.blocks)) {
        if (turn.blocks.some((b) => b.t === 'mastery_ready')) return true;
      }
    }
  }
  return false;
}

/**
 * Returns true if the learner has started working on the question (has turns or `learning` status)
 * but has not finished it yet.
 */
export function isQuestionInProgress(q: QuestionItem): boolean {
  if (isQuestionCompleted(q)) return false;
  if (q.masteryStatus === 'learning') return true;
  return Array.isArray(q.turns) && q.turns.length > 0;
}

export interface MaterialProgressSummary {
  total: number;
  completed: number;
  inProgress: number;
  percent: number;
}

export function computeMaterialProgress(mat: StudyMaterial): MaterialProgressSummary {
  const questions = mat.questions || [];
  const total = questions.length;
  let completed = 0;
  let inProgress = 0;
  for (const q of questions) {
    if (isQuestionCompleted(q)) completed += 1;
    else if (isQuestionInProgress(q)) inProgress += 1;
  }
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, inProgress, percent };
}

/**
 * Picks the next unfinished question for "Continue Studying", skipping already completed questions.
 */
export function pickContinueQuestion(mat: StudyMaterial): QuestionItem | undefined {
  const questions = mat.questions || [];
  return questions.find((q) => !isQuestionCompleted(q)) || questions[0];
}

/**
 * Returns true once the learner has started any question or explicitly chosen a study mode
 * for this material, so the MaterialPage switches from dual mode buttons to a single "Continue".
 */
export function hasMaterialStartedStudy(mat: StudyMaterial): boolean {
  if (mat.modeChosen) return true;
  for (const q of mat.questions || []) {
    if (q.masteryStatus !== 'not_started') return true;
    if (Array.isArray(q.turns) && q.turns.length > 0) return true;
  }
  return false;
}
