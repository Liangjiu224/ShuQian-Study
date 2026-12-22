import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  X,
  Zap,
} from '../components/ShuQianIcons';
import { MaterialReviewModal } from '../components/MaterialReviewModal';
import { MathInline, MathMarkdown } from '../components/RichBlock';
import { SmoothCollapse } from '../components/SmoothCollapse';
import { useAnimatedPresence } from '../components/useAnimatedPresence';
import { createId } from '../core/ingest/queue';
import { useBackLayer } from '../core/navigation/back-stack';
import { createInitialReviewSchedule } from '../core/pedagogy/mastery';
import { getMaterialFinalReviewEligibility } from '../core/pedagogy/material-review';
import { safeTruncateWithMath } from '../core/pedagogy/memory';
import {
  computeMaterialProgress,
  hasMaterialStartedStudy,
  isQuestionCompleted,
  isQuestionInProgress,
  pickContinueQuestion,
} from '../core/pedagogy/progress';
import { useStore } from '../core/store/store';
import { MaterialReviewCheckpoint, QuestionItem, StudyMaterial } from '../core/types';

interface MaterialPageProps {
  material: StudyMaterial;
  onBack: () => void;
  onOpenQuestion: (questionId: string) => void;
  onReanalyze?: (material: StudyMaterial) => void;
  onOpenSettings?: () => void;
}

const STATUS_META: Record<QuestionItem['masteryStatus'], { label: string; cls: string }> = {
  not_started: { label: '待学习', cls: '' },
  learning: { label: '学习中', cls: 'warn' },
  verified: { label: '已检验', cls: 'accent' },
  mastered: { label: '已掌握', cls: 'ok' },
};

function stripInlineMarkup(raw: string): string {
  return (raw || '')
    .replace(/::(?:red|yellow|green|blue)\[([^\]]+)\](?:::)?/g, '$1')
    .replace(/==|!!|\*\*|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const MaterialPage: React.FC<MaterialPageProps> = ({
  material,
  onBack,
  onOpenQuestion,
  onReanalyze,
  onOpenSettings,
}) => {
  const { db, updateMaterial, addMentalModel, deleteMentalModel } = useStore();
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterTag, setFilterTag] = useState<string>('ALL');
  const [showAllTags, setShowAllTags] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [showImages, setShowImages] = useState(false);
  const [finalReviewModal, setFinalReviewModal] = useState<{
    open: boolean;
    initialCheckpoint?: MaterialReviewCheckpoint | null;
  }>({ open: false, initialCheckpoint: null });
  const finalEligibility = useMemo(() => getMaterialFinalReviewEligibility(material), [material]);

  // Frosted Quick Question Jumper popover state (replaces vertical-space search bar)
  const [jumperOpen, setJumperOpen] = useState(false);
  const [jumperFilter, setJumperFilter] = useState('');
  const jumperWrapRef = useRef<HTMLDivElement | null>(null);
  const jumperInputRef = useRef<HTMLInputElement | null>(null);

  useBackLayer(jumperOpen, () => setJumperOpen(false), 32);
  const jumperPresence = useAnimatedPresence(jumperOpen, '--motion-popover-ms', 200);

  useEffect(() => {
    if (!jumperOpen) {
      setJumperFilter('');
      return;
    }
    const onDocDown = (e: MouseEvent) => {
      if (jumperWrapRef.current && !jumperWrapRef.current.contains(e.target as Node)) {
        setJumperOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    if (material.questions.length > 20) {
      window.setTimeout(() => jumperInputRef.current?.focus(), 40);
    }
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [jumperOpen, material.questions.length]);

  const PAGE_SIZE = 15;
  const types = useMemo(
    () => Array.from(new Set(material.questions.map((q) => q.questionType).filter(Boolean))),
    [material.questions]
  );
  const subjectTags = useMemo(
    () => Array.from(new Set(material.questions.map((q) => q.subjectTag).filter(Boolean))),
    [material.questions]
  );

  const filteredQuestions = useMemo(() => {
    return material.questions.filter((q) => {
      if (types.includes(filterType) && q.questionType !== filterType) return false;
      if (subjectTags.includes(filterTag) && q.subjectTag !== filterTag) return false;
      return true;
    });
  }, [material.questions, filterType, filterTag, types, subjectTags]);

  const jumperQuestions = useMemo(() => {
    const kw = jumperFilter.trim().toLowerCase();
    if (!kw) return material.questions;
    return material.questions.filter((q) => {
      const hay = `${q.indexLabel} ${q.subjectTag} ${q.questionType} ${q.stem}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [material.questions, jumperFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePageIdx = Math.min(pageIdx, totalPages - 1);
  const visibleQuestions =
    filteredQuestions.length > PAGE_SIZE
      ? filteredQuestions.slice(safePageIdx * PAGE_SIZE, (safePageIdx + 1) * PAGE_SIZE)
      : filteredQuestions;

  const provider = db.settings.mainProvider;
  const hasApi =
    Boolean(provider.apiKey.trim()) ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1');
  const busy =
    material.status === 'analyzing' ||
    material.status === 'extracting' ||
    material.status === 'queued';

  const progress = computeMaterialProgress(material);
  const firstUnfinished = pickContinueQuestion(material);
  const started = hasMaterialStartedStudy(material);
  const currentModeLabel = material.autoQuickSolve ? '期末速通' : 'AI 引导';

  const openQuestionWithModeMemory = (questionId: string, explicitQuickSolve?: boolean) => {
    if (typeof explicitQuickSolve === 'boolean') {
      updateMaterial(material.id, {
        autoQuickSolve: explicitQuickSolve,
        autoZeroBase: false,
        modeChosen: true,
      });
    } else if (!material.modeChosen) {
      updateMaterial(material.id, {
        autoQuickSolve: Boolean(material.autoQuickSolve),
        autoZeroBase: false,
        modeChosen: true,
      });
    }
    onOpenQuestion(questionId);
  };

  return (
    <div className="wl-scroll-page">
      <div className="wl-container wl-container-material">
        {/* Clean Top Action Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 18,
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <button type="button" className="wl-btn wl-btn-ghost wl-btn-sm" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>返回书桌</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {material.sourceImages && material.sourceImages.length > 0 && (
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-sm"
                onClick={() => setShowImages((v) => !v)}
              >
                <ImageIcon size={14} />
                <span>{showImages ? '收起原卷扫描' : `原卷扫描 (${material.sourceImages.length}页)`}</span>
              </button>
            )}
            {onReanalyze && hasApi && material.sourceType !== 'demo' && (
              <button
                type="button"
                className="wl-btn wl-btn-soft wl-btn-sm"
                disabled={busy || !material.rawExtractedText}
                onClick={() => onReanalyze(material)}
              >
                <RefreshCw size={14} />
                <span>{busy ? '整理中…' : '重新识别整理'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Error / Live Progress Banners */}
        {material.status === 'error' && (
          <div
            role="alert"
            className="wl-card"
            style={{
              padding: '15px 20px',
              marginBottom: 16,
              background: 'var(--err-soft)',
              borderColor: 'var(--err-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--err)', fontSize: '0.92rem', flex: 1 }}>
              <AlertCircle size={17} style={{ flexShrink: 0 }} />
              <span>{material.errorMessage || '上次识别解析中断，请重试。'}</span>
            </div>
            {onReanalyze && hasApi && material.rawExtractedText && (
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                disabled={busy}
                onClick={() => onReanalyze(material)}
              >
                <RefreshCw size={14} />
                <span>立即重新整理</span>
              </button>
            )}
          </div>
        )}

        {busy && (
          <div
            className="wl-card"
            style={{
              padding: '16px 20px',
              marginBottom: 18,
              background: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.92rem', color: 'var(--accent-hover)', fontWeight: 600 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Loader2 size={15} className="wl-pulse" />
                {material.progressText || 'AI 正在后台分批整理试卷...'}
              </span>
              <span className="wl-mono-num">{material.progressPercent}%</span>
            </div>
            <div className="wl-progress-track">
              <div className="wl-progress-fill" style={{ width: `${Math.max(8, material.progressPercent)}%` }} />
            </div>
          </div>
        )}

        {/* Compact Title Header + Mode Memory CTA */}
        <header style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            {material.status !== 'error' && <span className="wl-tag accent">{material.subject}</span>}
            {material.extractionMethod && <span className="wl-tag">{material.extractionMethod}</span>}
            <span className="wl-tag ok wl-mono-num">
              共 {progress.total} 题 · 已完成 {progress.completed} 题
            </span>
          </div>

          <div className="wl-material-head-row">
            <h1 style={{ margin: 0, fontSize: '1.58rem', lineHeight: 1.35, minWidth: 0, flex: '1 1 260px', textWrap: 'balance' }}>
              {material.title}
            </h1>

            {firstUnfinished && (
              <div className="wl-material-mode-cta-wrap">
                {!started ? (
                  <>
                    <div className="wl-material-dual-cta">
                      <button
                        type="button"
                        className="wl-btn wl-btn-primary"
                        onClick={() => openQuestionWithModeMemory(firstUnfinished.id, false)}
                        title="由浅入深 AI 引导带学，结合学习记忆自动跳过已掌握内容"
                      >
                        <Play size={15} />
                        <span>开始学习（AI 引导）</span>
                      </button>
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft"
                        onClick={() => openQuestionWithModeMemory(firstUnfinished.id, true)}
                        title="考前冲刺：直接拆解解题套路与高频拿分步骤"
                      >
                        <Zap size={15} />
                        <span>期末速通（解题套路）</span>
                      </button>
                    </div>
                    <span className="wl-material-mode-hint">
                      首次选择学习节奏后自动记忆，教室顶栏可随时一键切换
                    </span>
                  </>
                ) : (
                  <button
                    type="button"
                    className="wl-btn wl-btn-primary wl-material-continue-btn"
                    onClick={() => openQuestionWithModeMemory(firstUnfinished.id)}
                    title={`沿用已选「${currentModeLabel}」模式继续学习`}
                  >
                    {material.autoQuickSolve ? <Zap size={15} /> : <Play size={15} />}
                    <span>
                      继续学习 · {firstUnfinished.indexLabel}（当前：{currentModeLabel}）
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Optional User Note Strip */}
        {material.userNote && (
          <div className="wl-material-note-strip" role="note">
            <strong style={{ color: 'var(--accent-hover)' }}>我的学习备注：</strong>
            <span>{material.userNote}</span>
          </div>
        )}

        {/* Collapsible Original Scan Images */}
        {material.sourceImages && material.sourceImages.length > 0 && (
          <SmoothCollapse open={showImages}>
            <div className="wl-card" style={{ padding: 16, marginBottom: 18 }}>
              <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 6 }}>
                {material.sourceImages.map((img, i) => (
                  <img
                    key={i}
                    src={img}
                    alt={`原卷第 ${i + 1} 页`}
                    style={{ maxHeight: 360, borderRadius: 12, border: '1px solid var(--rule)' }}
                  />
                ))}
              </div>
            </div>
          </SmoothCollapse>
        )}

        {/* Whole-Paper Final Comprehensive Exam Banner (100% Highlighted / >=70% Early Lightweight Entry) */}
        {(finalEligibility.isFullComplete || finalEligibility.canEarlyFinal) && (
          <section
            className={`wl-final-review-banner ${finalEligibility.isFullComplete ? 'is-complete' : 'is-early'}`}
            aria-label="整卷综合验收"
          >
            <div className="wl-final-review-copy">
              <span className="wl-final-review-icon" aria-hidden="true">
                <Award size={finalEligibility.isFullComplete ? 19 : 17} />
              </span>
              <div className="wl-final-review-text">
                <strong>
                  {finalEligibility.isFullComplete
                    ? `整卷 ${progress.total} 题已全部学完 · 准备好了就来一场整卷综合验收`
                    : `已完成 ${progress.percent}%（${progress.completed}/${progress.total} 题）· 考前可随时提前验收`}
                </strong>
                <span>
                  {finalEligibility.latestFinalCheckpoint
                    ? `最近一次综合验收正确率 ${finalEligibility.latestFinalCheckpoint.scorePercent}%，支持查看掌握体检单或重新抽题巩固。`
                    : '可选「薄弱点专攻（3 题）」或「全卷交错综合考（5 题）」，交卷生成整卷掌握体检单。'}
                </span>
              </div>
            </div>
            <div className="wl-final-review-actions">
              {finalEligibility.latestFinalCheckpoint && (
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() =>
                    setFinalReviewModal({
                      open: true,
                      initialCheckpoint: finalEligibility.latestFinalCheckpoint,
                    })
                  }
                >
                  <BookOpenCheck size={14} />
                  <span>查看掌握体检单</span>
                </button>
              )}
              <button
                type="button"
                className={`wl-btn ${finalEligibility.isFullComplete ? 'wl-btn-primary' : 'wl-btn-soft'} wl-btn-sm`}
                onClick={() => setFinalReviewModal({ open: true, initialCheckpoint: null })}
              >
                <Sparkles size={14} />
                <span>整卷综合验收</span>
              </button>
            </div>
          </section>
        )}

        {/* Direct Extracted Question List with Quick Question Jumper (Zero Overview Tab / Zero Search Box) */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }} aria-label="原题列表">
          <div className="wl-card wl-material-toolbar-card">
            <div className="wl-material-jumper-row">
              <div className="wl-qjumper-wrap" ref={jumperWrapRef}>
                <button
                  type="button"
                  className={`wl-qjumper-trigger ${jumperOpen ? 'is-open' : ''}`}
                  aria-expanded={jumperOpen}
                  aria-haspopup="listbox"
                  disabled={material.questions.length === 0}
                  onClick={() => setJumperOpen((v) => !v)}
                >
                  <BookOpenCheck size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
                  <span className="wl-qjumper-trigger-label">
                    快捷跳题
                    {firstUnfinished ? ` · ${firstUnfinished.indexLabel}` : ''}
                    {firstUnfinished?.subjectTag ? ` · ${firstUnfinished.subjectTag}` : ''}
                  </span>
                  <span className="wl-mono-badge wl-mono-num" style={{ flexShrink: 0 }}>
                    {material.questions.length} 题
                  </span>
                  <ChevronDown size={14} style={{ flexShrink: 0 }} />
                </button>

                {jumperPresence.mounted && (
                  <div
                    className="wl-qjumper-popover"
                    data-motion-state={jumperPresence.state}
                    role="listbox"
                    aria-label="快速跳转题目"
                  >
                    {material.questions.length > 20 && (
                      <div className="wl-qjumper-filter-wrap">
                        <Search size={14} color="var(--ink-3)" style={{ flexShrink: 0 }} />
                        <input
                          ref={jumperInputRef}
                          type="text"
                          className="wl-qjumper-filter-input"
                          placeholder="输入题号或考点快速定位…"
                          value={jumperFilter}
                          onChange={(e) => setJumperFilter(e.target.value)}
                        />
                        {jumperFilter && (
                          <button
                            type="button"
                            className="wl-win-btn"
                            style={{ width: 24, height: 24 }}
                            onClick={() => setJumperFilter('')}
                            aria-label="清空过滤"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    )}

                    <div className="wl-qjumper-list">
                      {jumperQuestions.length === 0 ? (
                        <div style={{ padding: '14px 12px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--ink-3)' }}>
                          未匹配到相关题目
                        </div>
                      ) : (
                        jumperQuestions.map((q) => {
                          const completed = isQuestionCompleted(q);
                          const learning = isQuestionInProgress(q);
                          const dotCls = completed ? 'is-done' : learning ? 'is-learning' : 'is-idle';
                          const statusLabel = completed ? '已掌握' : learning ? '学习中' : '待学';
                          const preview = safeTruncateWithMath(stripInlineMarkup(q.stem), 28);
                          return (
                            <button
                              key={q.id}
                              type="button"
                              role="option"
                              aria-selected={firstUnfinished?.id === q.id}
                              className={`wl-qjumper-item ${firstUnfinished?.id === q.id ? 'is-next' : ''}`}
                              onClick={() => {
                                setJumperOpen(false);
                                openQuestionWithModeMemory(q.id);
                              }}
                            >
                              <span className={`wl-qjumper-dot ${dotCls}`} aria-hidden="true" />
                              <span className="wl-qjumper-item-body">
                                <span className="wl-qjumper-item-top">
                                  <strong>{q.indexLabel}</strong>
                                  {q.subjectTag && <span className="wl-qjumper-tag">{q.subjectTag}</span>}
                                </span>
                                <span className="wl-qjumper-preview">
                                  <MathInline text={preview} />
                                </span>
                              </span>
                              <span className="wl-qjumper-item-meta">
                                {q.branches.length > 0 && (
                                  <span className="wl-qjumper-branch-badge wl-mono-num" title={`含 ${q.branches.length} 条侧栏追问`}>
                                    <MessageSquareText size={11} />
                                    {q.branches.length}
                                  </span>
                                )}
                                <span className={`wl-qjumper-status ${dotCls}`}>{statusLabel}</span>
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="wl-material-count-summary wl-mono-num">
                显示 <strong>{filteredQuestions.length}</strong> / {material.questions.length} 题
                {(filterTag !== 'ALL' || filterType !== 'ALL') && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-xs"
                    style={{ marginLeft: 8 }}
                    onClick={() => {
                      setFilterTag('ALL');
                      setFilterType('ALL');
                      setPageIdx(0);
                    }}
                  >
                    清空筛选
                  </button>
                )}
              </div>
            </div>

            {(types.length > 1 || subjectTags.length > 1) && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {types.length > 1 && (
                  <>
                    <button
                      type="button"
                      className={`wl-check-pill ${!types.includes(filterType) ? 'wl-btn-soft' : ''}`}
                      style={{ padding: '4px 11px', fontSize: '0.82rem' }}
                      onClick={() => {
                        setFilterType('ALL');
                        setPageIdx(0);
                      }}
                    >
                      全部题型
                    </button>
                    {types.map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`wl-check-pill ${filterType === t ? 'wl-btn-soft' : ''}`}
                        style={{ padding: '4px 11px', fontSize: '0.82rem' }}
                        onClick={() => {
                          setFilterType(t);
                          setPageIdx(0);
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </>
                )}

                {subjectTags.length > 1 && (
                  <>
                    <button
                      type="button"
                      className={`wl-check-pill ${!subjectTags.includes(filterTag) ? 'wl-btn-soft' : ''}`}
                      style={{ padding: '4px 11px', fontSize: '0.82rem' }}
                      onClick={() => {
                        setFilterTag('ALL');
                        setPageIdx(0);
                      }}
                    >
                      全部考点
                    </button>
                    {(showAllTags ? subjectTags : subjectTags.slice(0, 8)).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={`wl-check-pill ${filterTag === tag ? 'wl-btn-soft' : ''}`}
                        style={{ padding: '4px 11px', fontSize: '0.82rem' }}
                        onClick={() => {
                          setFilterTag(tag);
                          setPageIdx(0);
                        }}
                      >
                        {tag}
                      </button>
                    ))}
                    {subjectTags.length > 8 && (
                      <button
                        type="button"
                        className="wl-btn wl-btn-ghost wl-btn-xs"
                        onClick={() => setShowAllTags((v) => !v)}
                      >
                        {showAllTags ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        <span>{showAllTags ? '收起考点' : `展开其余 ${subjectTags.length - 8} 个`}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {totalPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-3)', marginRight: 2 }}>分页：</span>
              {Array.from({ length: totalPages }, (_, i) => {
                const from = i * PAGE_SIZE + 1;
                const to = Math.min(filteredQuestions.length, (i + 1) * PAGE_SIZE);
                return (
                  <button
                    key={i}
                    type="button"
                    className={`wl-check-pill wl-mono-num ${safePageIdx === i ? 'wl-btn-soft' : ''}`}
                    style={{ padding: '4px 12px', fontSize: '0.83rem' }}
                    onClick={() => setPageIdx(i)}
                  >
                    第 {from}-{to} 题
                  </button>
                );
              })}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {visibleQuestions.map((q) => {
              const meta = STATUS_META[q.masteryStatus];
              const savedModel = db.mentalModels.find(
                (m) => m.kind === 'question' && m.sourceMaterialId === material.id && m.sourceQuestionId === q.id
              );
              return (
                <article
                  key={q.id}
                  className="wl-card wl-card-interactive wl-material-q-card"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, a')) return;
                    openQuestionWithModeMemory(q.id);
                  }}
                >
                  <div className="wl-material-q-meta">
                    <strong style={{ fontSize: '1.05rem' }}>{q.indexLabel}</strong>
                    <span className="wl-tag accent">{q.subjectTag}</span>
                    <span className="wl-tag">{q.difficulty}</span>
                    <span className={`wl-tag ${meta.cls}`}>
                      {isQuestionCompleted(q) && <CheckCircle2 size={12} />}
                      {meta.label}
                    </span>
                    {q.branches.length > 0 && (
                      <span className="wl-tag warn wl-mono-num">含 {q.branches.length} 条侧栏追问</span>
                    )}
                  </div>

                  <div className="wl-material-q-stem">
                    <MathMarkdown content={q.stem} />
                  </div>

                  <div className="wl-material-q-actions">
                    <button
                      type="button"
                      className={`wl-btn wl-btn-sm ${savedModel ? 'wl-btn-soft is-saved-pop' : 'wl-btn-ghost'}`}
                      title={savedModel ? '已收藏到思维模型库（点击取消）' : '收藏本题到思维模型库'}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (savedModel) {
                          deleteMentalModel(savedModel.id);
                        } else {
                          addMentalModel({
                            id: createId('model'),
                            title: `${q.indexLabel} · ${q.subjectTag || material.title}`,
                            subject: q.subjectTag || material.subject || '综合',
                            summary: q.hiddenScaffold?.keyInsight || q.stem.slice(0, 120),
                            kind: 'question',
                            questionIndexLabel: q.indexLabel,
                            questionStem: q.stem,
                            questionOptions: q.options,
                            keyTakeaway: q.hiddenScaffold?.keyInsight || undefined,
                            sourceMaterialId: material.id,
                            sourceQuestionId: q.id,
                            createdAt: Date.now(),
                            reviewSchedule: createInitialReviewSchedule(),
                          });
                        }
                      }}
                    >
                      {savedModel ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                      <span>{savedModel ? '已收藏' : '收藏'}</span>
                    </button>
                    <button
                      type="button"
                      className="wl-btn wl-btn-primary wl-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openQuestionWithModeMemory(q.id);
                      }}
                    >
                      <Play size={13} />
                      <span>{q.turns.length > 0 ? '继续学习' : '进入讲题'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      <MaterialReviewModal
        open={finalReviewModal.open}
        kind="final"
        material={material}
        initialCheckpoint={finalReviewModal.initialCheckpoint}
        onClose={() => setFinalReviewModal({ open: false, initialCheckpoint: null })}
        onJumpToQuestion={(qId) => {
          setFinalReviewModal({ open: false, initialCheckpoint: null });
          openQuestionWithModeMemory(qId);
        }}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
};
