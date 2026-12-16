import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Zap,
} from '../components/ShuQianIcons';
import { MathInline, MathMarkdown } from '../components/RichBlock';
import { SmoothCollapse } from '../components/SmoothCollapse';
import { createId } from '../core/ingest/queue';
import { createInitialReviewSchedule } from '../core/pedagogy/mastery';
import { computeMaterialProgress, isQuestionCompleted, pickContinueQuestion } from '../core/pedagogy/progress';
import { useStore } from '../core/store/store';
import { QuestionItem, StudyMaterial } from '../core/types';

interface MaterialPageProps {
  material: StudyMaterial;
  onBack: () => void;
  onOpenQuestion: (questionId: string) => void;
  onReanalyze?: (material: StudyMaterial) => void;
}

type MaterialTab = 'overview' | 'questions';

const STATUS_META: Record<QuestionItem['masteryStatus'], { label: string; cls: string }> = {
  not_started: { label: '待学习', cls: '' },
  learning: { label: '学习中', cls: 'warn' },
  verified: { label: '已检验', cls: 'accent' },
  mastered: { label: '已掌握', cls: 'ok' },
};

export const MaterialPage: React.FC<MaterialPageProps> = ({
  material,
  onBack,
  onOpenQuestion,
  onReanalyze,
}) => {
  const { db, updateMaterial, addMentalModel, deleteMentalModel } = useStore();
  const [activeTab, setActiveTab] = useState<MaterialTab>('overview');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterTag, setFilterTag] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllTags, setShowAllTags] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [showImages, setShowImages] = useState(false);

  const PAGE_SIZE = 15;
  const types = useMemo(
    () => Array.from(new Set(material.questions.map((q) => q.questionType))),
    [material.questions]
  );
  const subjectTags = useMemo(
    () => Array.from(new Set(material.questions.map((q) => q.subjectTag).filter(Boolean))),
    [material.questions]
  );

  const filteredQuestions = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    return material.questions.filter((q) => {
      if (types.includes(filterType) && q.questionType !== filterType) return false;
      if (subjectTags.includes(filterTag) && q.subjectTag !== filterTag) return false;
      if (keyword) {
        const hay = `${q.indexLabel} ${q.subjectTag} ${q.stem} ${(q.options || []).join(' ')}`.toLowerCase();
        if (!hay.includes(keyword)) return false;
      }
      return true;
    });
  }, [material.questions, filterType, filterTag, searchQuery, types, subjectTags]);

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

  const masteredCount = computeMaterialProgress(material).completed;

  const firstUnfinished = pickContinueQuestion(material);

  return (
    <div className="wl-scroll-page">
      <div className="wl-container wl-container-material">
        {/* Clean Top Action Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 20,
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <button className="wl-btn wl-btn-ghost wl-btn-sm" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>返回书桌</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {material.sourceImages && material.sourceImages.length > 0 && (
              <button className="wl-btn wl-btn-ghost wl-btn-sm" onClick={() => setShowImages((v) => !v)}>
                <ImageIcon size={14} />
                <span>{showImages ? '收起原卷扫描' : `原卷扫描 (${material.sourceImages.length}页)`}</span>
              </button>
            )}
            {onReanalyze && hasApi && material.sourceType !== 'demo' && (
              <button
                className="wl-btn wl-btn-soft wl-btn-sm"
                disabled={busy || !material.rawExtractedText}
                onClick={() => onReanalyze(material)}
              >
                <RefreshCw size={14} />
                <span>{busy ? '评估中…' : '重新整卷评估'}</span>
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
              marginBottom: 18,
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
              <button className="wl-btn wl-btn-primary wl-btn-sm" disabled={busy} onClick={() => onReanalyze(material)}>
                <RefreshCw size={14} />
                <span>立即重新评估</span>
              </button>
            )}
          </div>
        )}

        {busy && (
          <div
            className="wl-card"
            style={{
              padding: '16px 20px',
              marginBottom: 20,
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
              <span>{material.progressPercent}%</span>
            </div>
            <div className="wl-progress-track">
              <div className="wl-progress-fill" style={{ width: `${Math.max(8, material.progressPercent)}%` }} />
            </div>
          </div>
        )}

        {/* Airy Compact Title Header */}
        <header style={{ marginBottom: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            {material.status !== 'error' && <span className="wl-tag accent">{material.subject}</span>}
            {material.extractionMethod && <span className="wl-tag">{material.extractionMethod}</span>}
            <span className="wl-tag ok">共 {material.questions.length} 题 · 已掌握 {masteredCount} 题</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: '1.65rem', lineHeight: 1.35 }}>{material.title}</h1>
            {firstUnfinished && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button
                    className="wl-btn wl-btn-primary"
                    onClick={() => {
                      updateMaterial(material.id, { autoQuickSolve: false, autoZeroBase: false });
                      onOpenQuestion(firstUnfinished.id);
                    }}
                    title="整份资料采用由浅入深 AI 引导，自动结合学习历史跳过已稳固内容、精准补漏"
                  >
                    <Play size={15} />
                    <span>{masteredCount > 0 ? `继续学习 · AI 引导（${firstUnfinished.indexLabel}）` : '开始学习（全卷 AI 引导）'}</span>
                  </button>
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft"
                    onClick={() => {
                      updateMaterial(material.id, { autoQuickSolve: true, autoZeroBase: false });
                      onOpenQuestion(firstUnfinished.id);
                    }}
                    title="适合期末/考前突击：整份资料直接学解题套路与拿分模板"
                  >
                    <Zap size={15} />
                    <span>期末速通（全卷解题套路）</span>
                  </button>
                </div>
                <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                  点「开始学习」整份默认 AI 引导带学，点「期末速通」整份走题型套路速通，进教室后不再逐题打断询问
                </span>
              </div>
            )}
          </div>
        </header>

        {material.sourceImages && material.sourceImages.length > 0 && (
          <SmoothCollapse open={showImages}>
            <div className="wl-card" style={{ padding: 16, marginBottom: 20 }}>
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

        {/* Clean 2-Tab Navigation (Overview + Questions) */}
        <div className="wl-subtabs" role="tablist" aria-label="资料评估分页">
          <button
            role="tab"
            aria-selected={activeTab === 'overview'}
            className={`wl-subtab ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            {activeTab === 'overview' && (
              <motion.span
                layoutId="wl-material-subtab-bg"
                className="wl-subtab-pill-bg"
                transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.75 }}
                aria-hidden="true"
              />
            )}
            <FileText size={15} />
            <span>整卷体检</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'questions'}
            className={`wl-subtab ${activeTab === 'questions' ? 'active' : ''}`}
            onClick={() => setActiveTab('questions')}
          >
            {activeTab === 'questions' && (
              <motion.span
                layoutId="wl-material-subtab-bg"
                className="wl-subtab-pill-bg"
                transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.75 }}
                aria-hidden="true"
              />
            )}
            <BookOpenCheck size={15} />
            <span>按题练习 ({material.questions.length})</span>
          </button>
        </div>

        {/* TAB 1: Whole-Paper Overview */}
        {activeTab === 'overview' && (
          <div key="tab-overview" className="wl-tab-panel" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <section className="wl-card" style={{ padding: '28px 30px' }}>
              <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem' }}>整卷概览</h2>
              {material.userNote && (
                <div
                  style={{
                    marginBottom: 16,
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--accent-border)',
                    fontSize: '0.9rem',
                    color: 'var(--ink)',
                    lineHeight: 1.6,
                  }}
                >
                  <strong style={{ color: 'var(--accent-hover)' }}>我的学习需求备注：</strong>
                  <span>{material.userNote}</span>
                </div>
              )}
              <p style={{ margin: '0 0 22px', color: 'var(--ink)', fontSize: '1.02rem', lineHeight: 1.85 }}>
                {material.assessment?.summary || '这份资料已经整理就绪，可以按模块或题号循序渐进掌握。'}
              </p>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
                  gap: 16,
                }}
              >
                <div style={{ background: 'var(--card-bg-sub)', borderRadius: 16, padding: '18px 20px', border: '1px solid var(--rule-soft)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.98rem', marginBottom: 12 }}>
                    <Compass size={16} color="var(--ok)" />
                    <span>题型结构与审题策略</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {(material.assessment?.questionTypes || []).map((qt, idx) => (
                      <div key={idx} style={{ fontSize: '0.94rem', lineHeight: 1.7 }}>
                        <strong>{qt.type}</strong>（{qt.count} 题）：
                        <span style={{ color: 'var(--ink-2)' }}>{qt.tip}</span>
                      </div>
                    ))}
                    {material.assessment?.difficultyOverview && (
                      <div style={{ fontSize: '0.9rem', color: 'var(--ink-2)', paddingTop: 6, borderTop: '1px dashed var(--rule)' }}>
                        难度分布：{material.assessment.difficultyOverview}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ background: 'var(--card-bg-accent)', borderRadius: 16, padding: '18px 20px', border: '1px solid var(--accent-border)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.98rem', color: 'var(--accent-hover)' }}>
                    <Compass size={16} />
                    <span>学习建议</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.95rem', lineHeight: 1.8, color: 'var(--ink)' }}>
                    {material.assessment?.studyAdvice || '建议直接点击右上角「开始学习（全卷 AI 引导）」由舒芊结合记忆拆解补漏，或点「期末速通」直接学解题套路。'}
                  </p>
                  <div style={{ marginTop: 'auto', display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
                    <button className="wl-btn wl-btn-primary wl-btn-sm" onClick={() => setActiveTab('questions')}>
                      <span>按题列表选择练习</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: Questions List (Clean Filters + Spacious Typography + Pagination) */}
        {activeTab === 'questions' && (
          <div key="tab-questions" className="wl-tab-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              className="wl-card"
              style={{
                padding: '16px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
                  <Search size={15} color="var(--ink-3)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    className="wl-input"
                    style={{ padding: '8px 14px 8px 36px', fontSize: '0.92rem' }}
                    placeholder="搜索题号、考点或关键词..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPageIdx(0);
                    }}
                  />
                </div>
                <div style={{ fontSize: '0.88rem', color: 'var(--ink-2)' }}>
                  当前显示 <strong>{filteredQuestions.length}</strong> / {material.questions.length} 题
                  {(searchQuery || filterTag !== 'ALL' || filterType !== 'ALL') && (
                    <button
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      style={{ marginLeft: 10, padding: '4px 10px' }}
                      onClick={() => {
                        setSearchQuery('');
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
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                  {types.length > 1 && (
                    <>
                      <button
                        className={`wl-check-pill ${!types.includes(filterType) ? 'wl-btn-soft' : ''}`}
                        style={{ padding: '5px 12px', fontSize: '0.84rem' }}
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
                          className={`wl-check-pill ${filterType === t ? 'wl-btn-soft' : ''}`}
                          style={{ padding: '5px 12px', fontSize: '0.84rem' }}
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
                        className={`wl-check-pill ${!subjectTags.includes(filterTag) ? 'wl-btn-soft' : ''}`}
                        style={{ padding: '5px 12px', fontSize: '0.84rem' }}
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
                          className={`wl-check-pill ${filterTag === tag ? 'wl-btn-soft' : ''}`}
                          style={{ padding: '5px 12px', fontSize: '0.84rem' }}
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
                          className="wl-btn wl-btn-ghost wl-btn-sm"
                          style={{ padding: '4px 10px', fontSize: '0.82rem' }}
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
                <span style={{ fontSize: '0.86rem', color: 'var(--ink-3)', marginRight: 2 }}>分页浏览：</span>
                {Array.from({ length: totalPages }, (_, i) => {
                  const from = i * PAGE_SIZE + 1;
                  const to = Math.min(filteredQuestions.length, (i + 1) * PAGE_SIZE);
                  return (
                    <button
                      key={i}
                      className={`wl-check-pill ${safePageIdx === i ? 'wl-btn-soft' : ''}`}
                      style={{ padding: '5px 13px', fontSize: '0.85rem' }}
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
                  <div
                    key={q.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`进入 ${q.indexLabel} 伴学室`}
                    className="wl-card wl-card-interactive wl-material-q-card"
                    onClick={() => onOpenQuestion(q.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenQuestion(q.id);
                      }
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
                        <span className="wl-tag warn">含 {q.branches.length} 条侧栏追问</span>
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
                        className="wl-btn wl-btn-primary wl-btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenQuestion(q.id);
                        }}
                      >
                        <Play size={13} />
                        <span>{q.turns.length > 0 ? '继续学习' : '进入讲题'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
