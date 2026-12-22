import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AutoGrowField } from './AutoGrowField';
import { MathInline, MathMarkdown } from './RichBlock';
import { useAnimatedPresence } from './useAnimatedPresence';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpenCheck,
  Brain,
  Check,
  CheckCircle2,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
  Zap,
} from './ShuQianIcons';
import { completeChatOnce } from '../core/ai/client';
import { useBackLayer } from '../core/navigation/back-stack';
import {
  buildReviewMemorySignals,
  finalizeMaterialReviewCheckpoint,
  getMaterialFinalReviewEligibility,
  parseMaterialReviewGenOutput,
  selectQuestionsForReview,
} from '../core/pedagogy/material-review';
import { buildMaterialReviewEvalPrompt, buildMaterialReviewGenPrompt } from '../core/pedagogy/prompts';
import { useStore } from '../core/store/store';
import type {
  MaterialFinalExamMode,
  MaterialReviewCheckpoint,
  MaterialReviewKind,
  MaterialReviewQuestionItem,
  QuestionItem,
  StudyMaterial,
} from '../core/types';

export interface MaterialReviewModalProps {
  open: boolean;
  kind: MaterialReviewKind;
  material: StudyMaterial;
  milestoneQuestions?: QuestionItem[];
  initialCheckpoint?: MaterialReviewCheckpoint | null;
  onClose: () => void;
  onJumpToQuestion: (questionId: string) => void;
  onContinueNextQuestion?: () => void;
  nextQuestionLabel?: string;
  onOpenSettings?: () => void;
}

type ModalPhase = 'setup' | 'loading' | 'quiz' | 'report';

export const MaterialReviewModal: React.FC<MaterialReviewModalProps> = ({
  open,
  kind,
  material,
  milestoneQuestions,
  initialCheckpoint,
  onClose,
  onJumpToQuestion,
  onContinueNextQuestion,
  nextQuestionLabel,
  onOpenSettings,
}) => {
  const { db, updateMaterial, upsertMemories } = useStore();
  const [phase, setPhase] = useState<ModalPhase>('setup');
  const [examMode, setExamMode] = useState<MaterialFinalExamMode>('weak_focus');
  const [items, setItems] = useState<MaterialReviewQuestionItem[]>([]);
  const [coveredIds, setCoveredIds] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkpoint, setCheckpoint] = useState<MaterialReviewCheckpoint | null>(null);
  const [gradingBusy, setGradingBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pinnedGapKeys, setPinnedGapKeys] = useState<Record<string, boolean>>({});

  const reqRef = useRef<AbortController | null>(null);
  const autoStartKeyRef = useRef('');

  const hasApi = Boolean(
    db.settings.mainProvider.apiKey.trim() ||
      db.settings.mainProvider.baseUrl.includes('127.0.0.1') ||
      db.settings.mainProvider.baseUrl.includes('localhost')
  );

  const eligibility = useMemo(() => getMaterialFinalReviewEligibility(material), [material]);

  const handleClose = () => {
    reqRef.current?.abort();
    reqRef.current = null;
    onClose();
  };

  useBackLayer(open, handleClose, 42);

  useEffect(() => () => {
    reqRef.current?.abort();
  }, []);

  const startGeneration = async (targetKind: MaterialReviewKind, targetMode?: MaterialFinalExamMode) => {
    if (!hasApi) {
      setErrorMsg('尚未配置 AI 模型密钥，配置后即可自动生成针对性回顾小测。');
      setPhase(targetKind === 'final' ? 'setup' : 'quiz');
      return;
    }

    reqRef.current?.abort();
    const controller = new AbortController();
    reqRef.current = controller;

    setErrorMsg('');
    setItems([]);
    setAnswers({});
    setCheckpoint(null);
    setPinnedGapKeys({});
    setPhase('loading');

    try {
      const selected = selectQuestionsForReview({
        material,
        kind: targetKind,
        mode: targetMode,
        milestoneTargets: milestoneQuestions,
        memories: db.learnerMemories,
      });

      if (selected.itemCount === 0 || selected.contexts.length === 0) {
        throw new Error('当前资料暂无可用于回顾的题目。');
      }

      setCoveredIds(selected.questionIdsCovered);
      const messages = buildMaterialReviewGenPrompt({
        materialTitle: material.title,
        subject: material.subject || '综合',
        kind: targetKind,
        mode: targetMode,
        itemCount: selected.itemCount,
        questionContexts: selected.contexts,
        profile: db.settings.studentProfile,
        language: db.settings.appearance.language,
      });

      const raw = await completeChatOnce({
        provider: { ...db.settings.mainProvider, temperature: 0.45 },
        messages,
        jsonMode: true,
        maxTokens: targetKind === 'milestone' ? 1400 : 2800,
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();

      const parsed = parseMaterialReviewGenOutput(raw, selected.contexts);
      if (parsed.length === 0) {
        throw new Error('AI 未返回有效的小测题目，请点击重试。');
      }

      setItems(parsed);
      setPhase('quiz');
    } catch (err) {
      if (controller.signal.aborted || (err as Error)?.name === 'AbortError') return;
      setErrorMsg((err as Error).message || '生成回顾小测失败，请稍后重试。');
      setPhase(targetKind === 'final' ? 'setup' : 'quiz');
    } finally {
      if (reqRef.current === controller) {
        reqRef.current = null;
      }
    }
  };

  useEffect(() => {
    if (!open) {
      reqRef.current?.abort();
      reqRef.current = null;
      autoStartKeyRef.current = '';
      return;
    }

    setErrorMsg('');
    setGradingBusy(false);
    setPinnedGapKeys({});

    if (initialCheckpoint) {
      setCheckpoint(initialCheckpoint);
      setItems(initialCheckpoint.items || []);
      setPhase('report');
      return;
    }

    if (kind === 'milestone') {
      const key = `${material.id}:milestone:${(milestoneQuestions || []).map((q) => q.id).join(',')}`;
      if (autoStartKeyRef.current !== key) {
        autoStartKeyRef.current = key;
        void startGeneration('milestone');
      }
    } else {
      setCheckpoint(null);
      setItems([]);
      setAnswers({});
      setPhase('setup');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, initialCheckpoint?.id, material.id]);

  const modalPresence = useAnimatedPresence(open, '--motion-modal-ms', 260);

  if (!modalPresence.mounted || typeof document === 'undefined') return null;

  const answeredCount = items.filter((it) => Boolean((answers[it.id] || '').trim())).length;
  const allAnswered = items.length > 0 && answeredCount === items.length;

  const handleSubmitExam = async () => {
    if (!allAnswered || gradingBusy) return;
    reqRef.current?.abort();
    const controller = new AbortController();
    reqRef.current = controller;
    setGradingBusy(true);
    setErrorMsg('');

    const itemsWithAnswers: MaterialReviewQuestionItem[] = items.map((it) => ({
      ...it,
      studentAnswer: (answers[it.id] || '').trim(),
    }));

    let evalRaw: string | undefined;
    try {
      if (hasApi) {
        const evalMessages = buildMaterialReviewEvalPrompt({
          subject: material.subject || '综合',
          kind,
          items: itemsWithAnswers.map((it) => ({
            id: it.id,
            concept: it.concept,
            stem: it.stem,
            options: it.options,
            correctOptionLetter: it.correctOptionLetter,
            referenceAnswer: it.referenceAnswer,
            explanation: it.explanation,
            studentAnswer: it.studentAnswer || '',
          })),
          profile: db.settings.studentProfile,
          language: db.settings.appearance.language,
        });
        evalRaw = await completeChatOnce({
          provider: { ...db.settings.mainProvider, temperature: 0.25 },
          messages: evalMessages,
          jsonMode: true,
          maxTokens: kind === 'milestone' ? 1000 : 2000,
          signal: controller.signal,
        });
        controller.signal.throwIfAborted();
      }
    } catch (err) {
      if (controller.signal.aborted || (err as Error)?.name === 'AbortError') {
        setGradingBusy(false);
        return;
      }
      // Fall back gracefully to deterministic MCQ / local grading so the learner never loses answers
      evalRaw = undefined;
    } finally {
      if (reqRef.current === controller) {
        reqRef.current = null;
      }
    }

    const resultCheckpoint = finalizeMaterialReviewCheckpoint({
      kind,
      mode: kind === 'final' ? examMode : undefined,
      completedCountAtTrigger: eligibility.progress.completed,
      questionIdsCovered: coveredIds,
      items: itemsWithAnswers,
      evalRaw,
    });

    updateMaterial(material.id, (prev) => ({
      reviewCheckpoints: [...(prev.reviewCheckpoints || []), resultCheckpoint],
      lastMilestonePromptCount: Math.max(prev.lastMilestonePromptCount || 0, resultCheckpoint.completedCountAtTrigger),
      updatedAt: Date.now(),
    }));

    if (db.settings.memory?.enabled !== false) {
      const memSignals = buildReviewMemorySignals({
        subject: material.subject || '综合',
        materialId: material.id,
        materialTitle: material.title,
        checkpoint: resultCheckpoint,
      });
      if (memSignals.length > 0) {
        upsertMemories(memSignals);
      }
    }

    setCheckpoint(resultCheckpoint);
    setItems(resultCheckpoint.items);
    setGradingBusy(false);
    setPhase('report');
  };

  const handlePinWeakGap = (gap: {
    concept: string;
    sourceQuestionId?: string;
    sourceIndexLabel?: string;
    note?: string;
  }) => {
    const key = `${gap.concept}::${gap.sourceQuestionId || ''}`;
    upsertMemories([
      {
        subject: material.subject || '综合',
        concept: gap.concept,
        detail: gap.note || '整卷综合复盘发现的待补漏考点，建议下次讲题重新细讲',
        category: 'weak',
        confidence: 5,
        source: 'manual',
        sourceMaterialId: material.id,
        sourceQuestionId: gap.sourceQuestionId,
        sourceLabel: `${material.title}${gap.sourceIndexLabel ? ` · ${gap.sourceIndexLabel}` : ''}`,
      },
    ]);
    setPinnedGapKeys((prev) => ({ ...prev, [key]: true }));
  };

  const modalTitle =
    kind === 'milestone'
      ? '阶段巩固站 · 穿插小回顾'
      : phase === 'report'
        ? '整卷掌握体检单'
        : '整卷综合验收';

  const modalSub =
    kind === 'milestone'
      ? `聚焦刚拿下的 ${milestoneQuestions?.length || Math.min(4, eligibility.progress.completed)} 题易混点 · 1 分钟快速辨析`
      : `${material.title} · 已完成 ${eligibility.progress.completed}/${eligibility.progress.total} 题`;

  const passedCount = checkpoint ? checkpoint.items.filter((it) => it.passed).length : 0;

  return createPortal(
    <div
      className="wl-modal-backdrop"
      data-motion-state={modalPresence.state}
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      style={{ zIndex: 128 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="wl-modal wl-mreview-modal" onClick={(e) => e.stopPropagation()}>
        <header className="wl-modal-header wl-mreview-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className="wl-mreview-icon-badge" aria-hidden="true">
              {kind === 'milestone' ? <Sparkles size={17} /> : <Award size={17} />}
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 className="wl-mreview-title">{modalTitle}</h2>
              <p className="wl-mreview-sub">{modalSub}</p>
            </div>
          </div>
          <button
            type="button"
            className="wl-win-btn"
            onClick={handleClose}
            aria-label="关闭复盘窗口"
            style={{ width: 34, height: 34, flexShrink: 0 }}
          >
            <X size={16} />
          </button>
        </header>

        <div className="wl-modal-body wl-mreview-body">
          {errorMsg && (
            <div className="wl-mreview-alert" role="alert">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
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
                {hasApi && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft wl-btn-sm"
                    onClick={() => void startGeneration(kind, kind === 'final' ? examMode : undefined)}
                  >
                    <RefreshCw size={13} />
                    <span>重试出题</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* VIEW A: Pre-Exam Mode Selector (Final Exam) */}
          {phase === 'setup' && kind === 'final' && (
            <div className="wl-mreview-setup">
              <p className="wl-mreview-lead">
                选择一套验收节奏，舒芊会结合你在这份资料里的卡点、划词追问与核心考点即时组卷，交卷后生成专属「整卷掌握体检单」。
              </p>

              <div className="wl-mreview-mode-grid" role="radiogroup" aria-label="验收模式选择">
                <button
                  type="button"
                  role="radio"
                  aria-checked={examMode === 'weak_focus'}
                  className={`wl-mreview-mode-card ${examMode === 'weak_focus' ? 'is-selected' : ''}`}
                  onClick={() => setExamMode('weak_focus')}
                >
                  <div className="wl-mreview-mode-top">
                    <span className="wl-mreview-mode-icon">
                      <Zap size={16} />
                    </span>
                    <span className="wl-tag accent wl-mono-num">3 题 · 精准补漏</span>
                  </div>
                  <strong>薄弱点专攻（3 题）</strong>
                  <p>优先锁定本卷中曾卡壳、答错小问、划词追问或标为薄弱的高风险考点，集中辨析补牢。</p>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={examMode === 'comprehensive'}
                  className={`wl-mreview-mode-card ${examMode === 'comprehensive' ? 'is-selected' : ''}`}
                  onClick={() => setExamMode('comprehensive')}
                >
                  <div className="wl-mreview-mode-top">
                    <span className="wl-mreview-mode-icon">
                      <Layers size={16} />
                    </span>
                    <span className="wl-tag ok wl-mono-num">5 题 · 全面验收</span>
                  </div>
                  <strong>全卷交错综合考（5 题）</strong>
                  <p>混合核心原题换问法重测与同考点新变式，跨考点交错检验整卷真实迁移能力。</p>
                </button>
              </div>

              <div className="wl-mreview-setup-actions">
                {eligibility.latestFinalCheckpoint && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost"
                    onClick={() => {
                      setCheckpoint(eligibility.latestFinalCheckpoint!);
                      setItems(eligibility.latestFinalCheckpoint!.items);
                      setPhase('report');
                    }}
                  >
                    <BookOpenCheck size={15} />
                    <span className="wl-mono-num">
                      查看上次体检单（{eligibility.latestFinalCheckpoint.scorePercent}%）
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="wl-btn wl-btn-primary"
                  onClick={() => void startGeneration('final', examMode)}
                >
                  <Sparkles size={15} />
                  <span>
                    {examMode === 'weak_focus' ? '开始薄弱点专攻（3 题）' : '开始全卷综合考（5 题）'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* VIEW B-0: Loading State */}
          {phase === 'loading' && (
            <div className="wl-mreview-loading">
              <Loader2 size={24} className="wl-pulse" color="var(--accent)" />
              <strong>
                {kind === 'milestone'
                  ? '正在汇总近期易混点并拟定 1~2 道轻量辨析题…'
                  : examMode === 'weak_focus'
                    ? '正在梳理整卷薄弱卡点，组装 3 道专攻变式题…'
                    : '正在跨考点交错组卷，生成 5 道综合验收题…'}
              </strong>
              <span>结合原题考点与学习过程定制，通常需 3~6 秒</span>
            </div>
          )}

          {/* VIEW B: Interactive Quiz Paper */}
          {phase === 'quiz' && items.length > 0 && (
            <div className="wl-mreview-quiz">
              <div className="wl-mreview-quiz-bar">
                <span className="wl-tag accent">
                  {kind === 'milestone'
                    ? '阶段穿插小回顾'
                    : examMode === 'weak_focus'
                      ? '薄弱点专攻 · 3 题'
                      : '全卷交错综合考 · 5 题'}
                </span>
                <span className="wl-mono-badge wl-mono-num">
                  已作答 {answeredCount} / {items.length}
                </span>
              </div>

              <div className="wl-mreview-qlist">
                {items.map((item, idx) => {
                  const currentAns = answers[item.id] || '';
                  const isMcq = Boolean(item.options && item.options.length >= 2);
                  return (
                    <article key={item.id} className="wl-mreview-qcard">
                      <div className="wl-mreview-qhead">
                        <span className="wl-mono-badge wl-mono-num">第 {idx + 1} 题</span>
                        <span className="wl-tag">{item.concept}</span>
                        {item.sourceIndexLabel && (
                          <span className="wl-mreview-source-ref">关联原卷 {item.sourceIndexLabel}</span>
                        )}
                      </div>

                      <div className="wl-mreview-qstem">
                        <MathMarkdown content={item.stem} />
                      </div>

                      {isMcq ? (
                        <div className="wl-mreview-opts" role="group" aria-label={`第 ${idx + 1} 题选项`}>
                          {item.options!.map((opt, oIdx) => {
                            const selected = currentAns === opt;
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                className={`wl-mreview-opt ${selected ? 'is-selected' : ''}`}
                                aria-pressed={selected}
                                disabled={gradingBusy}
                                onClick={() => setAnswers((prev) => ({ ...prev, [item.id]: opt }))}
                              >
                                <span className={`wl-mreview-opt-radio ${selected ? 'is-selected' : ''}`} aria-hidden="true">
                                  {selected && <Check size={11} />}
                                </span>
                                <span className="wl-mreview-opt-text">
                                  <MathInline text={opt} />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <AutoGrowField
                          value={currentAns}
                          onChange={(val) => setAnswers((prev) => ({ ...prev, [item.id]: val }))}
                          placeholder="用 1~2 句话写下你的核心判断或推导关键步…"
                          ariaLabel={`第 ${idx + 1} 题作答`}
                          minRows={2}
                          maxDesktopPx={140}
                          maxMobilePx={110}
                          disabled={gradingBusy}
                        />
                      )}
                    </article>
                  );
                })}
              </div>

              <div className="wl-mreview-footer-actions">
                {kind === 'final' && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost"
                    disabled={gradingBusy}
                    onClick={() => setPhase('setup')}
                  >
                    重选模式
                  </button>
                )}
                <button
                  type="button"
                  className="wl-btn wl-btn-primary"
                  disabled={!allAnswered || gradingBusy}
                  onClick={() => void handleSubmitExam()}
                >
                  {gradingBusy ? (
                    <>
                      <Loader2 size={15} className="wl-pulse" />
                      <span>正在批改并生成复盘单…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={15} />
                      <span>提交批改（{answeredCount}/{items.length}）</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* VIEW C: Graded Report Card ("整卷掌握体检单" / "阶段巩固小结") */}
          {phase === 'report' && checkpoint && (
            <div className="wl-mreview-report">
              <section className="wl-mreview-report-hero">
                <div
                  className={`wl-mreview-score-ring wl-mono-num ${
                    checkpoint.scorePercent >= 80
                      ? 'is-high'
                      : checkpoint.scorePercent >= 50
                        ? 'is-mid'
                        : 'is-low'
                  }`}
                >
                  <strong>{checkpoint.scorePercent}%</strong>
                  <span>正确率</span>
                </div>
                <div className="wl-mreview-report-meta">
                  <div className="wl-mreview-report-badges">
                    <span className="wl-tag accent">
                      {checkpoint.kind === 'milestone'
                        ? '阶段巩固小结'
                        : checkpoint.mode === 'weak_focus'
                          ? '薄弱点专攻体检单'
                          : '全卷综合体检单'}
                    </span>
                    <span className="wl-mono-badge wl-mono-num">
                      答对 {passedCount} / {checkpoint.items.length} 题
                    </span>
                  </div>
                  <p className="wl-mreview-report-summary">
                    <MathInline text={checkpoint.summary} />
                  </p>
                </div>
              </section>

              {/* Solid Concepts */}
              <section className="wl-mreview-section">
                <h3 className="wl-mreview-section-title">
                  <CheckCircle2 size={15} color="var(--ok)" />
                  <span>稳固考点</span>
                </h3>
                {checkpoint.solidConcepts.length > 0 ? (
                  <div className="wl-mreview-pill-list">
                    {checkpoint.solidConcepts.map((c) => (
                      <span key={c} className="wl-tag ok">
                        <Check size={12} />
                        <span>{c}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="wl-mreview-empty-note">本轮题目的关键点还需再磨一磨，可直接点击下方漏洞回看原题。</p>
                )}
              </section>

              {/* Weak Gaps with 1-click Jump Back & 1-click Pin Weak Memory */}
              {checkpoint.weakConcepts.length > 0 && (
                <section className="wl-mreview-section">
                  <h3 className="wl-mreview-section-title">
                    <AlertCircle size={15} color="var(--err)" />
                    <span>仍需补漏考点（{checkpoint.weakConcepts.length}）</span>
                  </h3>
                  <div className="wl-mreview-gap-list">
                    {checkpoint.weakConcepts.map((gap) => {
                      const gapKey = `${gap.concept}::${gap.sourceQuestionId || ''}`;
                      const isPinned = Boolean(pinnedGapKeys[gapKey]);
                      return (
                        <div key={gapKey} className="wl-mreview-gap-row">
                          <div className="wl-mreview-gap-info">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                              <strong>{gap.concept}</strong>
                              {gap.sourceIndexLabel && (
                                <span className="wl-mono-badge wl-mono-num">{gap.sourceIndexLabel}</span>
                              )}
                            </div>
                            {gap.note && (
                              <p className="wl-mreview-gap-note">
                                <MathInline text={gap.note} />
                              </p>
                            )}
                          </div>
                          <div className="wl-mreview-gap-actions">
                            {gap.sourceQuestionId && (
                              <button
                                type="button"
                                className="wl-btn wl-btn-soft wl-btn-sm"
                                onClick={() => {
                                  handleClose();
                                  onJumpToQuestion(gap.sourceQuestionId!);
                                }}
                              >
                                <ArrowUpRight size={13} />
                                <span>跳回原题</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className={`wl-btn wl-btn-sm ${isPinned ? 'wl-btn-ok' : 'wl-btn-ghost'}`}
                              disabled={isPinned}
                              onClick={() => handlePinWeakGap(gap)}
                            >
                              {isPinned ? <Check size={13} /> : <Brain size={13} />}
                              <span>{isPinned ? '已记入薄弱记忆' : '记入薄弱记忆'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Per-Question Breakdown */}
              <section className="wl-mreview-section">
                <h3 className="wl-mreview-section-title">
                  <BookOpenCheck size={15} color="var(--accent)" />
                  <span>逐题批改与要点解析</span>
                </h3>
                <div className="wl-mreview-breakdown-list">
                  {checkpoint.items.map((it, idx) => (
                    <article
                      key={it.id}
                      className={`wl-mreview-breakdown-card ${it.passed ? 'is-pass' : 'is-fail'}`}
                    >
                      <div className="wl-mreview-breakdown-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="wl-mono-badge wl-mono-num">第 {idx + 1} 题</span>
                          <span className="wl-tag">{it.concept}</span>
                          <span className={`wl-tag ${it.passed ? 'ok' : 'err'}`}>
                            {it.passed ? '通过' : '待补漏'}
                          </span>
                        </div>
                        {it.sourceQuestionId && (
                          <button
                            type="button"
                            className="wl-btn wl-btn-ghost wl-btn-xs"
                            onClick={() => {
                              handleClose();
                              onJumpToQuestion(it.sourceQuestionId!);
                            }}
                          >
                            <ArrowUpRight size={12} />
                            <span>回看{it.sourceIndexLabel || '原题'}</span>
                          </button>
                        )}
                      </div>
                      <div className="wl-mreview-breakdown-stem">
                        <MathMarkdown content={it.stem} />
                      </div>
                      <div className="wl-mreview-breakdown-answers">
                        <div>
                          <span className="wl-mreview-ans-label">你的作答：</span>
                          <MathInline text={it.studentAnswer || '（未作答）'} />
                        </div>
                        {!it.passed && (it.correctOptionLetter || it.referenceAnswer) && (
                          <div>
                            <span className="wl-mreview-ans-label">参考要点：</span>
                            <MathInline
                              text={
                                it.correctOptionLetter && it.referenceAnswer
                                  ? `${it.correctOptionLetter} · ${it.referenceAnswer}`
                                  : it.referenceAnswer || it.correctOptionLetter || ''
                              }
                            />
                          </div>
                        )}
                      </div>
                      {it.feedback && (
                        <div className="wl-mreview-breakdown-fb">
                          <MathMarkdown content={it.feedback} />
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>

              <div className="wl-mreview-footer-actions">
                <button
                  type="button"
                  className="wl-btn wl-btn-soft"
                  onClick={() => {
                    if (kind === 'final') {
                      setCheckpoint(null);
                      setPhase('setup');
                    } else {
                      void startGeneration('milestone');
                    }
                  }}
                >
                  <RefreshCw size={14} />
                  <span>{kind === 'final' ? '重新组卷验收' : '再测一组'}</span>
                </button>
                <button
                  type="button"
                  className="wl-btn wl-btn-primary"
                  onClick={() => {
                    handleClose();
                    if (kind === 'milestone' && onContinueNextQuestion) {
                      onContinueNextQuestion();
                    }
                  }}
                >
                  <span>
                    {kind === 'milestone' && onContinueNextQuestion
                      ? `继续${nextQuestionLabel || '下一题'}`
                      : '完成复盘'}
                  </span>
                  {kind === 'milestone' && onContinueNextQuestion && <ArrowRight size={14} />}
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
