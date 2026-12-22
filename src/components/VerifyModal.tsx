import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AutoGrowField } from './AutoGrowField';
import { Award, BookmarkCheck, Brain, CheckCircle2, Eye, EyeOff, RefreshCw, Sparkles, X } from './ShuQianIcons';
import { SpringPillBg } from './SpringPillBg';
import { completeChatOnce, streamChatCompletion } from '../core/ai/client';
import { extractJsonObject, parseTeachingOutput } from '../core/ai/jsonl-parser';
import { createId } from '../core/ingest/queue';
import { useBackLayer } from '../core/navigation/back-stack';
import { createInitialReviewSchedule } from '../core/pedagogy/mastery';
import { extractLocalMemorySignals } from '../core/pedagogy/memory';
import {
  buildExploreFeynmanEvalPrompt,
  buildExploreTransferQuizGenPrompt,
  buildFeynmanEvalPrompt,
  buildFeynmanFollowUpEvalPrompt,
  buildTransferQuizEvalPrompt,
  buildTransferQuizGenPrompt,
} from '../core/pedagogy/prompts';
import { useStore } from '../core/store/store';
import {
  FeynmanAttempt,
  MentalModelCard,
  QuestionItem,
  TeachingBlock,
  TransferQuiz,
} from '../core/types';
import { MathMarkdown, RichBlock } from './RichBlock';
import { useAnimatedPresence } from './useAnimatedPresence';

export interface ExploreVerifyTarget {
  topicId: string;
  entryId: string;
  title: string;
  subject: string;
  contextText: string;
  feynmanAttempts: FeynmanAttempt[];
  transferQuizzes: TransferQuiz[];
  onSaveFeynman: (attempt: FeynmanAttempt, isUpdate?: boolean) => void;
  onSaveQuiz: (quiz: TransferQuiz, isUpdate?: boolean) => void;
}

interface VerifyModalProps {
  open: boolean;
  initialTab?: 'feynman' | 'quiz';
  autoGenerateQuiz?: boolean;
  materialId?: string;
  question?: QuestionItem;
  exploreTarget?: ExploreVerifyTarget;
  onClose: () => void;
}

export const VerifyModal: React.FC<VerifyModalProps> = ({
  open,
  initialTab = 'feynman',
  autoGenerateQuiz = false,
  materialId,
  question,
  exploreTarget,
  onClose,
}) => {
  const { db, updateQuestion, addMentalModel, deleteMentalModel, upsertMemories } = useStore();
  const [tab, setTab] = useState<'feynman' | 'quiz'>(initialTab);
  const [showStem, setShowStem] = useState(false);

  // Feynman states
  const [retellText, setRetellText] = useState('');
  const [feynmanBusy, setFeynmanBusy] = useState(false);
  const [feynmanLiveBlocks, setFeynmanLiveBlocks] = useState<TeachingBlock[]>([]);
  const [feynmanError, setFeynmanError] = useState('');
  const [feynmanFollowUpBusy, setFeynmanFollowUpBusy] = useState(false);
  const [feynmanSelectedOpt, setFeynmanSelectedOpt] = useState('');
  const [feynmanFollowUpLiveBlocks, setFeynmanFollowUpLiveBlocks] = useState<TeachingBlock[]>([]);

  // Transfer quiz states
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizAnswer, setQuizAnswer] = useState('');
  const [quizHintOpen, setQuizHintOpen] = useState(false);
  const [quizError, setQuizError] = useState('');

  const evaluation = useRef<AbortController | null>(null);
  const quizRequest = useRef<AbortController | null>(null);
  const autoGenFiredRef = useRef(false);
  const targetKey = question?.id || (exploreTarget ? `${exploreTarget.topicId}:${exploreTarget.entryId}` : '');

  useEffect(() => () => {
    evaluation.current?.abort();
    quizRequest.current?.abort();
  }, []);

  useEffect(() => {
    evaluation.current?.abort();
    evaluation.current = null;
    quizRequest.current?.abort();
    quizRequest.current = null;
    setFeynmanBusy(false);
    setRetellText('');
    setFeynmanLiveBlocks([]);
    setFeynmanError('');
    setFeynmanFollowUpBusy(false);
    setFeynmanSelectedOpt('');
    setFeynmanFollowUpLiveBlocks([]);
    setQuizBusy(false);
    setQuizAnswer('');
    setQuizHintOpen(false);
    setQuizError('');
    setShowStem(false);
    autoGenFiredRef.current = false;
    if (open) {
      setTab(initialTab);
    }
  }, [open, targetKey, initialTab]);

  useEffect(() => {
    if (!open || !autoGenerateQuiz || initialTab !== 'quiz' || autoGenFiredRef.current) return;
    autoGenFiredRef.current = true;
    // Automatically generate a fresh similar-type question when user clicks "再出一道同题型类似题"
    const timer = window.setTimeout(() => {
      handleGenerateQuiz();
    }, 60);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoGenerateQuiz, initialTab]);

  useBackLayer(open && Boolean(question || exploreTarget), onClose, 40);
  const modalPresence = useAnimatedPresence(open && Boolean(question || exploreTarget), '--motion-modal-ms', 260);

  if (!modalPresence.mounted || (!question && !exploreTarget) || typeof document === 'undefined') return null;

  const subjectLabel = question ? question.subjectTag || '综合' : exploreTarget?.subject || '自由探索';
  const titleLabel = question ? question.indexLabel : exploreTarget?.title || '本节学习';
  const feynmanList = question ? question.feynmanAttempts : exploreTarget?.feynmanAttempts || [];
  const quizList = question ? question.transferQuizzes : exploreTarget?.transferQuizzes || [];
  const latestFeynman = feynmanList[feynmanList.length - 1];
  const latestQuiz = quizList[quizList.length - 1];
  const matchesCurrentSource = (m: MentalModelCard) => {
    if (question?.id) {
      return m.sourceQuestionId === question.id && (!materialId || m.sourceMaterialId === materialId);
    }
    if (exploreTarget) {
      return m.sourceExploreTopicId === exploreTarget.topicId && m.sourceLessonId === exploreTarget.entryId;
    }
    return true;
  };
  const savedTitles = db.mentalModels.filter(matchesCurrentSource).map((m) => m.title);
  const memorySourceRef = question && materialId
    ? { sourceMaterialId: materialId, sourceQuestionId: question.id, sourceLabel: `${question.indexLabel}` }
    : exploreTarget
      ? { sourceExploreTopicId: exploreTarget.topicId, sourceLessonId: exploreTarget.entryId, sourceLabel: exploreTarget.title }
      : undefined;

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
    const existing = db.mentalModels.find((m) => m.title === payload.title && matchesCurrentSource(m));
    if (existing) {
      deleteMentalModel(existing.id);
      return;
    }
    const card: MentalModelCard = {
      id: createId('model'),
      title: payload.title,
      subject: subjectLabel,
      summary: payload.summary,
      kind: payload.kind,
      svg: payload.svg,
      steps: payload.steps,
      formulaTex: payload.formulaTex,
      formulaParts: payload.formulaParts,
      formulaRead: payload.formulaRead,
      sourceMaterialId: materialId,
      sourceQuestionId: question?.id,
      sourceExploreTopicId: exploreTarget?.topicId,
      sourceLessonId: exploreTarget?.entryId,
      createdAt: Date.now(),
      reviewSchedule: createInitialReviewSchedule(),
    };
    addMentalModel(card);
  };

  const handleFeynmanSubmit = async () => {
    if (!retellText.trim() || evaluation.current) return;
    const controller = new AbortController();
    evaluation.current = controller;
    setFeynmanBusy(true);
    setFeynmanError('');
    setFeynmanLiveBlocks([]);
    setFeynmanFollowUpBusy(false);
    setFeynmanSelectedOpt('');
    setFeynmanFollowUpLiveBlocks([]);

    try {
      const messages = question
        ? buildFeynmanEvalPrompt({
            question,
            studentExplanation: retellText.trim(),
            profile: db.settings.studentProfile,
            language: db.settings.appearance.language,
          })
        : buildExploreFeynmanEvalPrompt({
            subject: subjectLabel,
            title: titleLabel,
            contextText: exploreTarget!.contextText,
            studentExplanation: retellText.trim(),
            profile: db.settings.studentProfile,
            language: db.settings.appearance.language,
          });

      const full = await streamChatCompletion({
        provider: db.settings.mainProvider,
        messages,
        signal: controller.signal,
        onDelta: (acc) => {
          setFeynmanLiveBlocks(parseTeachingOutput(acc, true));
        },
      });

      controller.signal.throwIfAborted();
      const blocks = parseTeachingOutput(full, false);
      const firstText = blocks.find((b) => b.t === 'text');
      const verdictTag = firstText?.md.trim().match(/^\[VERDICT:(mastered|partial|needs_fix)\]/);
      if (!verdictTag) throw new Error('未收到有效的复述评估结果，请重试。');
      const verdict = verdictTag[1] as FeynmanAttempt['verdict'];

      const attempt: FeynmanAttempt = {
        id: createId('feyn'),
        createdAt: Date.now(),
        studentExplanation: retellText.trim(),
        blocks,
        verdict,
      };

      if (question && materialId) {
        updateQuestion(materialId, question.id, (prev) => ({
          ...prev,
          feynmanAttempts: [...prev.feynmanAttempts, attempt],
          masteryStatus: verdict === 'mastered' ? 'mastered' : prev.masteryStatus === 'mastered' ? 'mastered' : 'verified',
          reviewSchedule: prev.reviewSchedule ?? createInitialReviewSchedule(),
          updatedAt: Date.now(),
        }));
      } else if (exploreTarget) {
        exploreTarget.onSaveFeynman(attempt);
      }

      if (db.settings.memory?.enabled !== false) {
        upsertMemories(
          extractLocalMemorySignals({
            subject: subjectLabel,
            conceptNames: [titleLabel],
            outcome: verdict === 'mastered' ? 'mastered' : 'weak',
            detail:
              verdict === 'mastered'
                ? `通过费曼复述「${titleLabel}」，核心因果模型表达清晰`
                : `费曼复述「${titleLabel}」时存在漏项或偏差，需继续巩固`,
            sourceRef: memorySourceRef,
            unlockManualWeak: verdict === 'mastered',
          })
        );
      }

      setRetellText('');
      setFeynmanLiveBlocks([]);
    } catch (err) {
      if (!controller.signal.aborted && (err as Error)?.name !== 'AbortError') {
        setFeynmanError((err as Error).message || '复述评估失败');
      }
    } finally {
      if (evaluation.current === controller) {
        evaluation.current = null;
        setFeynmanBusy(false);
      }
    }
  };

  const handleFeynmanCheckSelect = async (chosenOpt: string) => {
    const cleanOpt = chosenOpt.trim();
    if (!cleanOpt || !latestFeynman || evaluation.current || feynmanBusy || feynmanFollowUpBusy) return;
    const controller = new AbortController();
    evaluation.current = controller;
    setFeynmanFollowUpBusy(true);
    setFeynmanError('');
    setFeynmanSelectedOpt(cleanOpt);
    setFeynmanFollowUpLiveBlocks([]);

    try {
      const priorSummary = latestFeynman.blocks
        .filter((b): b is Extract<TeachingBlock, { t: 'text' }> => b.t === 'text')
        .map((b) => b.md)
        .join('\n');
      const referenceContext = question
        ? `${question.stem}\n${question.hiddenScaffold?.keyInsight || ''}`
        : exploreTarget?.contextText || '';

      const full = await streamChatCompletion({
        provider: db.settings.mainProvider,
        messages: buildFeynmanFollowUpEvalPrompt({
          subject: subjectLabel,
          title: titleLabel,
          referenceContext,
          studentExplanation: latestFeynman.studentExplanation,
          priorFeedbackSummary: priorSummary,
          chosenOption: cleanOpt,
          profile: db.settings.studentProfile,
          language: db.settings.appearance.language,
        }),
        signal: controller.signal,
        onDelta: (acc) => {
          setFeynmanFollowUpLiveBlocks(parseTeachingOutput(acc, true));
        },
      });

      controller.signal.throwIfAborted();
      const followUpBlocks = parseTeachingOutput(full, false);
      const verdictTag = followUpBlocks
        .find((b) => b.t === 'text')
        ?.md.trim()
        .match(/^\[VERDICT:(mastered|partial|needs_fix)\]/);
      const nextVerdict = (verdictTag?.[1] as FeynmanAttempt['verdict'] | undefined) ?? latestFeynman.verdict;

      const updatedAttempt: FeynmanAttempt = {
        ...latestFeynman,
        verdict: nextVerdict,
        selectedCheckOption: cleanOpt,
        followUpBlocks,
      };

      if (question && materialId) {
        updateQuestion(materialId, question.id, (prev) => ({
          ...prev,
          feynmanAttempts: prev.feynmanAttempts.map((a) => (a.id === latestFeynman.id ? updatedAttempt : a)),
          masteryStatus:
            nextVerdict === 'mastered'
              ? 'mastered'
              : prev.masteryStatus === 'mastered'
                ? 'mastered'
                : 'verified',
          reviewSchedule: prev.reviewSchedule ?? createInitialReviewSchedule(),
          updatedAt: Date.now(),
        }));
      } else if (exploreTarget) {
        exploreTarget.onSaveFeynman(updatedAttempt, true);
      }

      if (db.settings.memory?.enabled !== false) {
        upsertMemories(
          extractLocalMemorySignals({
            subject: subjectLabel,
            conceptNames: [titleLabel],
            outcome: nextVerdict === 'mastered' ? 'mastered' : 'weak',
            detail:
              nextVerdict === 'mastered'
                ? `完成费曼复述补充确认（${cleanOpt}），已补齐「${titleLabel}」核心模型`
                : `费曼复述补充选择「${cleanOpt}」后仍需巩固「${titleLabel}」`,
            sourceRef: memorySourceRef,
            unlockManualWeak: nextVerdict === 'mastered',
          })
        );
      }

      setFeynmanFollowUpLiveBlocks([]);
    } catch (err) {
      if (!controller.signal.aborted && (err as Error)?.name !== 'AbortError') {
        setFeynmanError((err as Error).message || '补充回答评估失败');
      }
    } finally {
      if (evaluation.current === controller) {
        evaluation.current = null;
        setFeynmanFollowUpBusy(false);
      }
    }
  };

  const handleGenerateQuiz = async () => {
    if (quizRequest.current) return;
    const controller = new AbortController();
    quizRequest.current = controller;
    setQuizBusy(true);
    setQuizError('');
    try {
      const raw = await completeChatOnce({
        provider: { ...db.settings.mainProvider, temperature: 0.45 },
        messages: question
          ? buildTransferQuizGenPrompt({
              question,
              profile: db.settings.studentProfile,
              language: db.settings.appearance.language,
            })
          : buildExploreTransferQuizGenPrompt({
              subject: subjectLabel,
              title: titleLabel,
              contextText: exploreTarget!.contextText,
              profile: db.settings.studentProfile,
              language: db.settings.appearance.language,
            }),
        maxTokens: 2400,
        jsonMode: true,
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      const parsed = extractJsonObject<{
        targetConcept?: string;
        stem?: string;
        options?: string[];
        hint?: string;
      }>(raw);
      if (typeof parsed?.stem !== 'string' || !parsed.stem.trim()) throw new Error('未能生成有效变式题，请重试。');
      setQuizAnswer('');
      setQuizHintOpen(false);
      const newQuiz: TransferQuiz = {
        id: createId('quiz'),
        createdAt: Date.now(),
        targetConcept: typeof parsed.targetConcept === 'string' ? parsed.targetConcept : subjectLabel,
        stem: parsed.stem,
        options: Array.isArray(parsed.options) ? parsed.options.filter((opt) => typeof opt === 'string' && opt.trim()) : [],
        hint: typeof parsed.hint === 'string' && parsed.hint ? parsed.hint : '回想一下刚刚学过的最关键规律。',
      };
      if (question && materialId) {
        updateQuestion(materialId, question.id, (prev) => ({
          ...prev,
          transferQuizzes: [...prev.transferQuizzes, newQuiz],
          updatedAt: Date.now(),
        }));
      } else if (exploreTarget) {
        exploreTarget.onSaveQuiz(newQuiz, false);
      }
    } catch (err) {
      if (!controller.signal.aborted && (err as Error)?.name !== 'AbortError') {
        setQuizError((err as Error).message || '生成变式题失败');
      }
    } finally {
      if (quizRequest.current === controller) {
        quizRequest.current = null;
        setQuizBusy(false);
      }
    }
  };

  const handleSubmitQuizAnswer = async (chosen?: string) => {
    if (!latestQuiz || quizRequest.current) return;
    const ans = (chosen ?? quizAnswer).trim();
    if (!ans) return;
    const controller = new AbortController();
    quizRequest.current = controller;
    setQuizBusy(true);
    setQuizError('');
    try {
      const full = await completeChatOnce({
        provider: { ...db.settings.mainProvider, temperature: 0.3 },
        messages: buildTransferQuizEvalPrompt({
          quizStem: latestQuiz.stem,
          quizOptions: latestQuiz.options,
          targetConcept: latestQuiz.targetConcept,
          studentAnswer: ans,
          profile: db.settings.studentProfile,
          language: db.settings.appearance.language,
        }),
        maxTokens: 2400,
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      const feedbackBlocks = parseTeachingOutput(full, false);
      const grade = feedbackBlocks.find((b) => b.t === 'text')?.md.trim().match(/^\[(PASS|RETRY)\]/);
      if (!grade) throw new Error('未收到有效的批改结果，请重试。');
      const passed = grade[1] === 'PASS';

      const updatedQuiz: TransferQuiz = { ...latestQuiz, studentAnswer: ans, feedbackBlocks, passed };
      if (question && materialId) {
        updateQuestion(materialId, question.id, (prev) => ({
          ...prev,
          transferQuizzes: prev.transferQuizzes.map((qz) =>
            qz.id === latestQuiz.id ? updatedQuiz : qz
          ),
          masteryStatus: passed ? 'mastered' : prev.masteryStatus === 'not_started' ? 'learning' : prev.masteryStatus,
          reviewSchedule: prev.reviewSchedule ?? createInitialReviewSchedule(),
          updatedAt: Date.now(),
        }));
      } else if (exploreTarget) {
        exploreTarget.onSaveQuiz(updatedQuiz, true);
      }

      if (db.settings.memory?.enabled !== false) {
        upsertMemories(
          extractLocalMemorySignals({
            subject: subjectLabel,
            conceptNames: [latestQuiz.targetConcept || titleLabel],
            outcome: passed ? 'mastered' : 'weak',
            detail: passed
              ? `能在新情境变式微测中正确运用「${latestQuiz.targetConcept || titleLabel}」`
              : `新情境变式微测中在「${latestQuiz.targetConcept || titleLabel}」处仍需再巩固`,
            sourceRef: memorySourceRef,
            unlockManualWeak: passed,
          })
        );
      }
    } catch (err) {
      if (!controller.signal.aborted && (err as Error)?.name !== 'AbortError') {
        setQuizError((err as Error).message || '批改失败');
      }
    } finally {
      if (quizRequest.current === controller) {
        quizRequest.current = null;
        setQuizBusy(false);
      }
    }
  };

  return createPortal(
    <div
      className="wl-modal-backdrop"
      data-motion-state={modalPresence.state}
      style={{ zIndex: 126 }}
      onClick={onClose}
    >
      <div className="wl-modal wl-verify-modal" style={{ maxWidth: 820 }} onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
            <Award size={19} color="var(--ok)" style={{ flexShrink: 0 }} />
            <strong className="wl-verify-modal-title">学习检验与巩固 · {titleLabel}</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={() => setShowStem((v) => !v)}
            >
              {showStem ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>
                {showStem
                  ? question ? '收起原题' : '收起要点'
                  : question ? '瞄一眼原题' : '瞄一眼本节'}
              </span>
            </button>
            <button className="wl-win-btn" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="wl-verify-tabs-bar">
          <div className="wl-verify-tab-pills" role="tablist" aria-label="检验方式切换">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'feynman'}
              className={`wl-verify-tab-btn ${tab === 'feynman' ? 'active' : ''}`}
              onClick={() => setTab('feynman')}
            >
              {tab === 'feynman' && (
                <SpringPillBg layoutId="wl-verify-tab-bg" className="wl-verify-tab-pill-bg" />
              )}
              <Brain size={15} />
              <span>费曼复述画模型</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'quiz'}
              className={`wl-verify-tab-btn ${tab === 'quiz' ? 'active' : ''}`}
              onClick={() => setTab('quiz')}
            >
              {tab === 'quiz' && (
                <SpringPillBg layoutId="wl-verify-tab-bg" className="wl-verify-tab-pill-bg" />
              )}
              <Sparkles size={15} />
              <span>举一反三变式微测</span>
            </button>
          </div>
        </div>

        <div className="wl-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {showStem && (
            <div className="wl-question-box" style={{ fontSize: 14 }}>
              <MathMarkdown content={question ? question.stem : exploreTarget?.contextText.slice(0, 900) || ''} />
            </div>
          )}

          {tab === 'feynman' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {!latestFeynman && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: 'var(--card-bg-sub)',
                    border: '1px solid var(--rule)',
                    fontSize: 13.5,
                    color: 'var(--ink-2)',
                  }}
                >
                  <strong>检验真懂的最好办法，是不看解析用自己的话讲一遍。</strong>
                  我会照着你讲的内容画出「你脑子里的模型」，把想偏的标红、漏掉的补成虚线，再画出修正版供你收进「思维模型库」！
                </div>
              )}

              <AutoGrowField
                minRows={latestFeynman ? 2 : 3}
                modalTitle="大字编辑器 · 费曼复述"
                placeholder={
                  question
                    ? '合上笔记，试着用大白话讲讲：这道题的核心思路是什么？为什么要这样解？需要注意哪个关键条件？'
                    : '合上笔记，试着用大白话讲讲：本节的核心概念或机制是什么？它为什么这样运作？需要注意哪些关键条件？'
                }
                disabled={feynmanBusy}
                value={retellText}
                onChange={setRetellText}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  className="wl-btn wl-btn-primary"
                  disabled={!retellText.trim() || feynmanBusy}
                  onClick={handleFeynmanSubmit}
                >
                  <Brain size={15} />
                  <span>{feynmanBusy ? '正在画你的思维模型...' : latestFeynman ? '重新复述检验' : '交给我来画图检验'}</span>
                </button>
              </div>

              {feynmanError && <div style={{ color: 'var(--err)', fontSize: 13.5 }}>{feynmanError}</div>}

              {feynmanLiveBlocks.length > 0 && (
                <div className="wl-turn-ai">
                  {feynmanLiveBlocks.map((b, i) => (
                    <RichBlock
                      key={`live_${i}`}
                      block={b}
                      onSaveModel={handleSaveModel}
                      savedTitles={savedTitles}
                    />
                  ))}
                </div>
              )}

              {latestFeynman && feynmanLiveBlocks.length === 0 && (
                <div className="wl-turn-ai">
                  <div className="wl-verify-verdict-row">
                    <span
                      className={`wl-tag ${latestFeynman.verdict === 'mastered' ? 'ok' : 'warn'}`}
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      {latestFeynman.verdict === 'mastered'
                        ? '已真正搭起清晰模型'
                        : latestFeynman.verdict === 'partial'
                          ? '大方向对啦，微调一处就完美'
                          : '发现关键卡点，已为你画图纠偏'}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                      可点击下方图右上角「收进思维模型」
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 13.5,
                      color: 'var(--ink-2)',
                      background: 'var(--paper)',
                      padding: '8px 12px',
                      borderRadius: 10,
                    }}
                  >
                    你的复述：{latestFeynman.studentExplanation}
                  </div>
                  {latestFeynman.blocks.map((b, i) => (
                    <RichBlock
                      key={`${latestFeynman.id}_${i}`}
                      block={b}
                      disabled={feynmanBusy || feynmanFollowUpBusy}
                      selectedOption={feynmanSelectedOpt || latestFeynman.selectedCheckOption}
                      onSelectOption={(opt) => void handleFeynmanCheckSelect(opt)}
                      onSaveModel={handleSaveModel}
                      savedTitles={savedTitles}
                    />
                  ))}
                  {(feynmanSelectedOpt || latestFeynman.selectedCheckOption) && (
                    <div
                      style={{
                        borderTop: '1px solid var(--rule-soft)',
                        paddingTop: 12,
                        marginTop: 4,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 13,
                          color: 'var(--ink-2)',
                          background: 'var(--paper)',
                          padding: '7px 11px',
                          borderRadius: 10,
                        }}
                      >
                        围绕刚才漏项的补充回答：{feynmanSelectedOpt || latestFeynman.selectedCheckOption}
                      </div>
                      {feynmanFollowUpBusy && feynmanFollowUpLiveBlocks.length === 0 && (
                        <div className="wl-pulse" style={{ fontSize: 13, color: 'var(--ink-3)' }}>
                          正在结合你的补充回答核对思路…
                        </div>
                      )}
                      {(feynmanFollowUpLiveBlocks.length > 0
                        ? feynmanFollowUpLiveBlocks
                        : latestFeynman.followUpBlocks || []
                      ).map((fb, idx) => (
                        <RichBlock
                          key={`${latestFeynman.id}_fu_${idx}`}
                          block={fb}
                          disabled={feynmanFollowUpBusy}
                          onSaveModel={handleSaveModel}
                          savedTitles={savedTitles}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ fontSize: 13.5, color: 'var(--ink-2)' }}>
                  换一个生活或题目外壳，检验你是否能把刚刚学会的规律真正迁移过去！
                </span>
                <button
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  disabled={quizBusy}
                  onClick={handleGenerateQuiz}
                >
                  <RefreshCw size={14} />
                  <span>{latestQuiz ? '再出一道新变式' : '生成 1 道变式微测'}</span>
                </button>
              </div>

              {quizError && <div style={{ color: 'var(--err)', fontSize: 13.5 }}>{quizError}</div>}

              {!latestQuiz ? (
                <div
                  className="wl-card"
                  style={{ padding: 28, textAlign: 'center', color: 'var(--ink-2)' }}
                >
                  <p style={{ margin: '0 0 14px' }}>点击上方按钮，老师会紧扣你刚才学的考点现场出一道轻计算量的变式小题。</p>
                  <button
                    className="wl-btn wl-btn-primary"
                    disabled={quizBusy}
                    onClick={handleGenerateQuiz}
                  >
                    <Sparkles size={15} />
                    <span>{quizBusy ? '正在出题...' : '立刻生成变式微测'}</span>
                  </button>
                </div>
              ) : (
                <div className="wl-turn-ai">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="wl-tag accent">检验考点 · {latestQuiz.targetConcept}</span>
                    <button
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      onClick={() => setQuizHintOpen((v) => !v)}
                    >
                      {quizHintOpen ? '收起提示' : '需要一点小提示？'}
                    </button>
                  </div>

                  <div className="wl-question-box">
                    <MathMarkdown content={latestQuiz.stem} />
                  </div>

                  {quizHintOpen && (
                    <div
                      style={{
                        padding: '9px 12px',
                        borderRadius: 10,
                        background: 'var(--marker-soft)',
                        fontSize: 13.5,
                        color: '#714E0D',
                      }}
                    >
                      小提示：{latestQuiz.hint}
                    </div>
                  )}

                  {latestQuiz.options && latestQuiz.options.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {latestQuiz.options.map((opt, idx) => (
                        <button
                          key={idx}
                          className="wl-level-option"
                          disabled={quizBusy}
                          onClick={() => handleSubmitQuizAnswer(opt)}
                          style={{
                            borderColor: latestQuiz.studentAnswer === opt ? 'var(--accent)' : undefined,
                            background: latestQuiz.studentAnswer === opt ? 'var(--accent-soft)' : undefined,
                          }}
                        >
                          <MathMarkdown content={opt} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <AutoGrowField
                          minRows={1}
                          submitOnEnter
                          modalTitle="编辑变式微测回答"
                          placeholder="写下你的思路或答案..."
                          value={quizAnswer}
                          onChange={setQuizAnswer}
                          onSubmit={() => {
                            if (quizAnswer.trim() && !quizBusy) handleSubmitQuizAnswer();
                          }}
                        />
                      </div>
                      <button
                        className="wl-btn wl-btn-primary"
                        disabled={!quizAnswer.trim() || quizBusy}
                        onClick={() => handleSubmitQuizAnswer()}
                      >
                        提交检验
                      </button>
                    </div>
                  )}

                  {latestQuiz.feedbackBlocks && latestQuiz.feedbackBlocks.length > 0 && (
                    <div
                      style={{
                        borderTop: '1px solid var(--rule-soft)',
                        paddingTop: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      {latestQuiz.passed && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ok)', fontWeight: 700 }}>
                          <CheckCircle2 size={17} />
                          <span>迁移检验通过！这道题已加入你的间隔复习计划。</span>
                        </div>
                      )}
                      {latestQuiz.feedbackBlocks.map((b, i) => (
                        <RichBlock key={`qfb_${i}`} block={b} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
