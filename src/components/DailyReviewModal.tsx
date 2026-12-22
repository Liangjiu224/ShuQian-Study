import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MathInline, MathMarkdown, RichBlock } from './RichBlock';
import { useAnimatedPresence } from './useAnimatedPresence';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Brain,
  BrainCircuit,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Lock,
  Sparkles,
  X,
} from './ShuQianIcons';
import { completeChatOnce } from '../core/ai/client';
import { extractJsonObject } from '../core/ai/jsonl-parser';
import { useBackLayer } from '../core/navigation/back-stack';
import {
  advanceReviewSchedule,
  buildDailyReviewQueue,
  DailyReviewQueueItem,
  DAY_MS,
  formatRelativeReview,
} from '../core/pedagogy/mastery';
import { extractChoiceLetter } from '../core/pedagogy/material-review';
import { buildMemoryQuickCheckPrompt } from '../core/pedagogy/prompts';
import { useStore } from '../core/store/store';
import type { MentalModelCard, TeachingBlock } from '../core/types';

export interface DailyReviewModalProps {
  open: boolean;
  onClose: () => void;
  onOpenQuestion?: (materialId: string, questionId: string) => void;
  onOpenExplore?: (topicId: string, lessonId?: string) => void;
  onOpenModels?: (tab?: 'models' | 'memory', filter?: 'all' | 'due') => void;
  onOpenSettings?: () => void;
}

interface QuickCheckQuiz {
  stem: string;
  options: string[];
  correctLetter: string;
  explanation: string;
}

function modelToViewBlock(model: MentalModelCard): TeachingBlock | null {
  if (model.kind === 'steps' && model.svg) {
    return {
      t: 'view',
      kind: 'steps',
      title: model.title,
      alt: model.summary,
      steps: model.steps || [],
      svg: model.svg,
    };
  }
  if (model.kind === 'draw' && model.svg) {
    return {
      t: 'view',
      kind: 'draw',
      title: model.title,
      alt: model.summary,
      svg: model.svg,
    };
  }
  if (model.kind === 'formula' && model.formulaTex) {
    return {
      t: 'view',
      kind: 'formula',
      title: model.title,
      tex: model.formulaTex,
      parts: model.formulaParts || [],
      read: model.formulaRead || model.summary,
    };
  }
  return null;
}

export const DailyReviewModal: React.FC<DailyReviewModalProps> = ({
  open,
  onClose,
  onOpenQuestion,
  onOpenExplore,
  onOpenModels,
  onOpenSettings,
}) => {
  const { db, updateMentalModel, updateMemoryItem } = useStore();
  const [cards, setCards] = useState<DailyReviewQueueItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [stats, setStats] = useState({ reviewed: 0, solidModels: 0, upgradedMemories: 0 });

  // Inline quick-check quiz state for weak memory cards
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [quiz, setQuiz] = useState<QuickCheckQuiz | null>(null);
  const [chosenOpt, setChosenOpt] = useState<string | null>(null);
  const [quizPassed, setQuizPassed] = useState<boolean | null>(null);

  const reqRef = useRef<AbortController | null>(null);
  const hasApi = Boolean(
    db.settings.mainProvider.apiKey.trim() ||
      db.settings.mainProvider.baseUrl.includes('127.0.0.1') ||
      db.settings.mainProvider.baseUrl.includes('localhost')
  );

  const handleClose = () => {
    reqRef.current?.abort();
    reqRef.current = null;
    onClose();
  };

  useBackLayer(open, handleClose, 44);

  useEffect(() => () => {
    reqRef.current?.abort();
  }, []);

  // Snapshot today's queue cleanly when modal opens so in-flight DB updates never shift card indices mid-flip
  useEffect(() => {
    if (!open) {
      reqRef.current?.abort();
      reqRef.current = null;
      return;
    }
    const snapshot = buildDailyReviewQueue({
      mentalModels: db.mentalModels,
      learnerMemories: db.learnerMemories,
      maxItems: 6,
    });
    setCards(snapshot.queue);
    setIdx(0);
    setRevealed(false);
    setFinished(snapshot.queue.length === 0);
    setStats({ reviewed: 0, solidModels: 0, upgradedMemories: 0 });
    setQuizBusy(false);
    setQuizError('');
    setQuiz(null);
    setChosenOpt(null);
    setQuizPassed(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const modalPresence = useAnimatedPresence(open, '--motion-modal-ms', 260);

  if (!modalPresence.mounted || typeof document === 'undefined') return null;

  const currentCard = !finished ? cards[idx] : undefined;
  const totalCards = cards.length;
  const progressPct = totalCards > 0 ? Math.round(((finished ? totalCards : idx + 1) / totalCards) * 100) : 100;

  const resetCardTransient = () => {
    reqRef.current?.abort();
    reqRef.current = null;
    setRevealed(false);
    setQuizBusy(false);
    setQuizError('');
    setQuiz(null);
    setChosenOpt(null);
    setQuizPassed(null);
  };

  const advanceToNext = (delta: { solidModel?: boolean; upgradedMemory?: boolean } = {}) => {
    setStats((prev) => ({
      reviewed: prev.reviewed + 1,
      solidModels: prev.solidModels + (delta.solidModel ? 1 : 0),
      upgradedMemories: prev.upgradedMemories + (delta.upgradedMemory ? 1 : 0),
    }));
    resetCardTransient();
    if (idx + 1 >= totalCards) {
      setFinished(true);
    } else {
      setIdx((v) => v + 1);
    }
  };

  const handleRateModel = (quality: 'hard' | 'good' | 'easy') => {
    if (!currentCard || currentCard.kind !== 'model') return;
    updateMentalModel(currentCard.model.id, (prev) => ({
      ...prev,
      reviewSchedule: advanceReviewSchedule(prev.reviewSchedule, quality),
    }));
    advanceToNext({ solidModel: quality === 'good' || quality === 'easy' });
  };

  const handleRateMemoryDirectly = (mastered: boolean) => {
    if (!currentCard || currentCard.kind !== 'memory') return;
    if (mastered) {
      updateMemoryItem(currentCard.memory.id, {
        category: 'mastered',
        confidence: 4,
        source: 'manual',
        manualLock: undefined,
        nextMemoryReviewAt: undefined,
      });
      advanceToNext({ upgradedMemory: true });
    } else {
      updateMemoryItem(currentCard.memory.id, {
        category: 'weak',
        nextMemoryReviewAt: Date.now() + DAY_MS,
      });
      advanceToNext();
    }
  };

  const handleGenerateMemoryQuickCheck = async () => {
    if (!currentCard || currentCard.kind !== 'memory' || quizBusy) return;
    if (!hasApi) {
      setQuizError('尚未配置 AI 模型密钥，可先使用下方直接自评，或前往配置免费模型。');
      return;
    }

    reqRef.current?.abort();
    const controller = new AbortController();
    reqRef.current = controller;
    setQuizBusy(true);
    setQuizError('');
    setQuiz(null);
    setChosenOpt(null);
    setQuizPassed(null);

    try {
      const raw = await completeChatOnce({
        provider: { ...db.settings.mainProvider, temperature: 0.4 },
        messages: buildMemoryQuickCheckPrompt({
          memory: currentCard.memory,
          profile: db.settings.studentProfile,
          language: db.settings.appearance.language,
        }),
        jsonMode: true,
        maxTokens: 750,
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();

      const parsed = extractJsonObject(raw) as {
        stem?: string;
        options?: unknown;
        correctOptionLetter?: string;
        explanation?: string;
      } | null;

      const options = Array.isArray(parsed?.options)
        ? parsed.options.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 4)
        : [];
      const correctLetter = extractChoiceLetter(parsed?.correctOptionLetter);
      if (!parsed?.stem?.trim() || options.length < 2 || !correctLetter) {
        throw new Error('快测题目格式不完整，请重试或直接自评。');
      }

      setQuiz({
        stem: parsed.stem.trim(),
        options,
        correctLetter,
        explanation: (parsed.explanation || '').trim() || `正确选项为 ${correctLetter}。`,
      });
    } catch (err) {
      if (controller.signal.aborted || (err as Error)?.name === 'AbortError') return;
      setQuizError((err as Error).message || '生成快测小题失败，请重试。');
    } finally {
      if (reqRef.current === controller) {
        reqRef.current = null;
        setQuizBusy(false);
      }
    }
  };

  const handleSelectQuickCheckOption = (opt: string) => {
    if (!quiz || chosenOpt || !currentCard || currentCard.kind !== 'memory') return;
    const pickedLetter = extractChoiceLetter(opt);
    const passed = Boolean(pickedLetter && pickedLetter === quiz.correctLetter);
    setChosenOpt(opt);
    setQuizPassed(passed);

    if (passed) {
      updateMemoryItem(currentCard.memory.id, {
        category: 'mastered',
        confidence: 4,
        source: 'manual',
        manualLock: undefined,
        nextMemoryReviewAt: undefined,
      });
    } else {
      updateMemoryItem(currentCard.memory.id, {
        category: 'weak',
        nextMemoryReviewAt: Date.now() + DAY_MS,
      });
    }
  };

  const canJumpQuestion = (matId?: string, qId?: string) =>
    Boolean(
      onOpenQuestion &&
        matId &&
        qId &&
        db.materials.some((m) => m.id === matId && m.questions.some((q) => q.id === qId))
    );

  const canJumpExplore = (topicId?: string) =>
    Boolean(onOpenExplore && topicId && db.explorations.some((ex) => ex.id === topicId));

  return createPortal(
    <div
      className="wl-modal-backdrop"
      data-motion-state={modalPresence.state}
      role="dialog"
      aria-modal="true"
      aria-label="今日待温习 · 3 分钟每日抽查"
      style={{ zIndex: 130 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="wl-modal wl-dreview-modal" onClick={(e) => e.stopPropagation()}>
        <header className="wl-modal-header wl-dreview-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className="wl-mreview-icon-badge" aria-hidden="true">
              <Clock size={17} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 className="wl-mreview-title">今日待温习 · 3 分钟每日抽查</h2>
              <p className="wl-mreview-sub">
                {finished
                  ? '本轮抽查已收官，记忆曲线已自动更新'
                  : '优先抽查刚标记的薄弱记忆与到期思维模型'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {totalCards > 0 && !finished && (
              <span className="wl-mono-badge wl-mono-num" aria-label="抽查进度">
                {idx + 1} / {totalCards}
              </span>
            )}
            <button
              type="button"
              className="wl-win-btn"
              onClick={handleClose}
              aria-label="关闭每日抽查"
              style={{ width: 34, height: 34 }}
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {totalCards > 0 && (
          <div className="wl-dreview-progress-wrap" aria-hidden="true">
            <div className="wl-progress-track" style={{ height: 4 }}>
              <div className="wl-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        <div className="wl-modal-body wl-dreview-body">
          {/* Card Type 1: Mental Model Flip Card */}
          {currentCard && currentCard.kind === 'model' && (() => {
            const model = currentCard.model;
            const viewBlock = modelToViewBlock(model);
            const jumpQ = canJumpQuestion(model.sourceMaterialId, model.sourceQuestionId);
            const jumpEx = canJumpExplore(model.sourceExploreTopicId);

            return (
              <article className="wl-dreview-card">
                <div className="wl-dreview-card-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="wl-tag accent">
                      <BrainCircuit size={12} />
                      <span>思维模型</span>
                    </span>
                    <span className="wl-tag ok">{model.subject}</span>
                    <span className="wl-dreview-due-note">{formatRelativeReview(model.reviewSchedule)}</span>
                  </div>
                  {(jumpQ || jumpEx) && (
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-xs"
                      onClick={() => {
                        handleClose();
                        if (jumpQ) onOpenQuestion?.(model.sourceMaterialId!, model.sourceQuestionId!);
                        else if (jumpEx) onOpenExplore?.(model.sourceExploreTopicId!, model.sourceLessonId);
                      }}
                    >
                      <span>{jumpQ ? '跳回原题' : '跳回探索'}</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>

                <h3 className="wl-dreview-card-title">{model.title}</h3>

                {!revealed ? (
                  <div className="wl-dreview-front">
                    <p className="wl-dreview-prompt">
                      先合上细节，在脑海里主动回想它的核心结构、适用条件或关键推演步，再翻面核对：
                    </p>
                    {model.kind === 'question' && model.questionStem && (
                      <div className="wl-dreview-stem-box">
                        <MathMarkdown content={model.questionStem} />
                      </div>
                    )}
                    <div className="wl-dreview-reveal-row">
                      <button
                        type="button"
                        className="wl-btn wl-btn-primary"
                        onClick={() => setRevealed(true)}
                      >
                        <Eye size={15} />
                        <span>看图解 / 核对答案</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="wl-dreview-back">
                    {viewBlock && <RichBlock block={viewBlock} compact />}
                    {(model.keyTakeaway || model.summary) && (
                      <div className="wl-dreview-answer-box">
                        <MathMarkdown content={model.keyTakeaway || model.summary} />
                      </div>
                    )}

                    <div className="wl-dreview-rating-section">
                      <span className="wl-dreview-rating-label">回忆得怎么样？选一项安排下次温习：</span>
                      <div className="wl-dreview-rating-grid" role="group" aria-label="思维模型记忆曲线自评">
                        <button
                          type="button"
                          className="wl-btn wl-btn-ghost wl-dreview-rate-btn"
                          onClick={() => handleRateModel('hard')}
                        >
                          <strong>又模糊了</strong>
                          <span>明天再温习</span>
                        </button>
                        <button
                          type="button"
                          className="wl-btn wl-btn-soft wl-dreview-rate-btn"
                          onClick={() => handleRateModel('good')}
                        >
                          <strong>想起来了</strong>
                          <span>稳步拉长间隔</span>
                        </button>
                        <button
                          type="button"
                          className="wl-btn wl-btn-ok wl-dreview-rate-btn"
                          onClick={() => handleRateModel('easy')}
                        >
                          <strong>稳稳记牢</strong>
                          <span>较长间隔复查</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })()}

          {/* Card Type 2: Weak Learner Memory Card */}
          {currentCard && currentCard.kind === 'memory' && (() => {
            const mem = currentCard.memory;
            const jumpQ = canJumpQuestion(mem.sourceMaterialId, mem.sourceQuestionId);
            const jumpEx = canJumpExplore(mem.sourceExploreTopicId);

            return (
              <article className="wl-dreview-card">
                <div className="wl-dreview-card-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="wl-tag err">
                      <Brain size={12} />
                      <span>薄弱学习记忆</span>
                    </span>
                    <span className="wl-tag">{mem.subject}</span>
                    {mem.manualLock?.category === 'weak' && (
                      <span className="wl-tag warn" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Lock size={10} />
                        <span>刚标为还没掌握</span>
                      </span>
                    )}
                  </div>
                  {(jumpQ || jumpEx) && (
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-xs"
                      onClick={() => {
                        handleClose();
                        if (jumpQ) onOpenQuestion?.(mem.sourceMaterialId!, mem.sourceQuestionId!);
                        else if (jumpEx) onOpenExplore?.(mem.sourceExploreTopicId!, mem.sourceLessonId);
                      }}
                    >
                      <span>{jumpQ ? '跳回原题' : '跳回探索'}</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>

                <h3 className="wl-dreview-card-title">{mem.concept}</h3>
                {mem.sourceLabel && (
                  <p className="wl-dreview-source-line">来源：{mem.sourceLabel}</p>
                )}

                <div className="wl-dreview-pitfall-box">
                  <span className="wl-dreview-pitfall-label">易错提醒与上下文</span>
                  <div style={{ fontSize: '0.9rem', lineHeight: 1.6, color: 'var(--ink)' }}>
                    <MathMarkdown content={mem.detail} />
                  </div>
                </div>

                {quizError && (
                  <div className="wl-mreview-alert" role="alert">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1 }}>
                      <AlertCircle size={15} style={{ flexShrink: 0 }} />
                      <span>{quizError}</span>
                    </div>
                    {!hasApi && onOpenSettings && (
                      <button
                        type="button"
                        className="wl-btn wl-btn-primary wl-btn-sm"
                        onClick={() => {
                          handleClose();
                          onOpenSettings();
                        }}
                      >
                        去配置 API
                      </button>
                    )}
                  </div>
                )}

                {/* Inline 1-Question Quick Check Area */}
                {!quiz ? (
                  <div className="wl-dreview-quickcheck-cta">
                    <button
                      type="button"
                      className="wl-btn wl-btn-soft"
                      disabled={quizBusy}
                      onClick={() => void handleGenerateMemoryQuickCheck()}
                    >
                      {quizBusy ? (
                        <>
                          <Loader2 size={14} className="wl-pulse" />
                          <span>正在现场拟定 1 道快测小题…</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} />
                          <span>现场出 1 道快测小题检验</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="wl-dreview-quiz-box">
                    <div className="wl-dreview-quiz-stem">
                      <MathMarkdown content={quiz.stem} />
                    </div>
                    <div className="wl-mreview-opts" role="group" aria-label="薄弱记忆快测选项">
                      {quiz.options.map((opt, oIdx) => {
                        const letter = extractChoiceLetter(opt);
                        const isPicked = chosenOpt === opt;
                        const isRight = Boolean(chosenOpt && letter === quiz.correctLetter);
                        const isWrongPicked = Boolean(isPicked && !quizPassed);
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            className={`wl-mreview-opt ${
                              isRight
                                ? 'is-correct'
                                : isWrongPicked
                                  ? 'is-wrong'
                                  : isPicked
                                    ? 'is-selected'
                                    : ''
                            }`}
                            disabled={Boolean(chosenOpt)}
                            onClick={() => handleSelectQuickCheckOption(opt)}
                          >
                            <span
                              className={`wl-mreview-opt-radio ${isPicked || isRight ? 'is-selected' : ''}`}
                              aria-hidden="true"
                            >
                              {(isPicked || isRight) && <Check size={11} />}
                            </span>
                            <span className="wl-mreview-opt-text">
                              <MathInline text={opt} />
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {chosenOpt && (
                      <div className={`wl-dreview-quiz-result ${quizPassed ? 'is-pass' : 'is-fail'}`}>
                        <strong>
                          {quizPassed
                            ? '答对了！已解锁并将此条升级为「已稳固掌握」'
                            : `这次还有点偏差（正确选项 ${quiz.correctLetter}），已安排明天继续抽查`}
                        </strong>
                        <div style={{ fontSize: '0.85rem', lineHeight: 1.55, color: 'var(--ink-2)' }}>
                          <MathMarkdown content={quiz.explanation} />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                          <button
                            type="button"
                            className="wl-btn wl-btn-primary wl-btn-sm"
                            onClick={() => advanceToNext({ upgradedMemory: Boolean(quizPassed) })}
                          >
                            <span>{idx + 1 >= totalCards ? '查看抽查小结' : '继续下一项'}</span>
                            <ArrowRight size={14} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Direct Self-Rating Footer (when quick-check hasn't concluded) */}
                {!chosenOpt && (
                  <div className="wl-dreview-mem-actions">
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost"
                      onClick={() => handleRateMemoryDirectly(false)}
                    >
                      还是模糊（明天再抽）
                    </button>
                    <button
                      type="button"
                      className="wl-btn wl-btn-ok"
                      onClick={() => handleRateMemoryDirectly(true)}
                    >
                      <CheckCircle2 size={14} />
                      <span>已掌握（移出薄弱）</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })()}

          {/* Completion Summary */}
          {finished && (
            <div className="wl-dreview-summary">
              <span className="wl-dreview-done-icon" aria-hidden="true">
                <CheckCircle2 size={28} />
              </span>
              <h3>{totalCards === 0 ? '今天暂无待温习项目' : '今日 3 分钟抽查已完成'}</h3>
              <p>
                {totalCards === 0
                  ? '所有思维模型与薄弱记忆都已跟上节奏，安心去书桌或自由探索继续推进吧。'
                  : '每次短时主动回忆都在加深长期记忆通道，明天舒芊会按新间隔准时为你挑出下一批。'}
              </p>
              {totalCards > 0 && (
                <div className="wl-dreview-stats-row wl-mono-num">
                  <span className="wl-tag accent">共抽查 {stats.reviewed} 项</span>
                  {stats.solidModels > 0 && <span className="wl-tag ok">稳固模型 {stats.solidModels} 张</span>}
                  {stats.upgradedMemories > 0 && (
                    <span className="wl-tag ok">移出薄弱 {stats.upgradedMemories} 条</span>
                  )}
                </div>
              )}
              <div className="wl-dreview-summary-actions">
                {onOpenModels && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft"
                    onClick={() => {
                      handleClose();
                      onOpenModels('models', 'all');
                    }}
                  >
                    前往完整模型与记忆库
                  </button>
                )}
                <button type="button" className="wl-btn wl-btn-primary" onClick={handleClose}>
                  完成温习
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
