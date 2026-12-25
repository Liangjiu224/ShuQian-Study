import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StageTransitionSignal, TransitionStage } from '../components/PageTransitionPane';
import { SpringPillBg } from '../components/SpringPillBg';
import { useLongPressCardSort } from '../components/useLongPressCardSort';
import {
  ArrowUpRight,
  BookOpen,
  Brain,
  BrainCircuit,
  Check,
  Clock,
  Compass,
  FileDown,
  Layers,
  Search,
  Sparkles,
  Trash2,
} from '../components/ShuQianIcons';
import { DailyReviewModal } from '../components/DailyReviewModal';
import { MemoryStudioSection } from '../components/MemoryStudioSection';
import { MathInline, MathMarkdown, RichBlock } from '../components/RichBlock';
import { SpeakButton } from '../components/SpeakButton';
import { exportMentalModelToMarkdown, sanitizeFileName } from '../core/export/markdown-export';
import { getDict } from '../core/i18n/translations';
import {
  advanceReviewSchedule,
  buildDailyReviewQueue,
  formatRelativeReview,
  isDueForReview,
} from '../core/pedagogy/mastery';
import { mergeReorderedSubsetIds, sortMentalModels } from '../core/pedagogy/scroll-policy';
import { inferStudyContextLang, isForeignLanguageStudy } from '../core/speech/tts';
import { triggerFileDownload } from '../core/store/backup';
import { useStore } from '../core/store/store';
import { computePageTransitionTiming, normalizeAppearance } from '../core/theme/themes';
import { MentalModelCard, TeachingBlock } from '../core/types';

export interface ModelsPageProps {
  initialTab?: 'models' | 'memory';
  initialFilter?: 'all' | 'due';
  onOpenQuestion?: (materialId: string, questionId: string) => void;
  onOpenExplore?: (topicId: string, lessonId?: string) => void;
  onOpenSettings?: () => void;
}

type ModelCategoryFilter = 'all' | 'due' | 'visual' | 'question' | 'explore';

export const ModelsPage: React.FC<ModelsPageProps> = ({
  initialTab = 'models',
  initialFilter,
  onOpenQuestion,
  onOpenExplore,
  onOpenSettings,
}) => {
  const { db, updateMentalModel, deleteMentalModel, reorderMentalModels } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const allowMotion = effAppearance.ambientMotion !== false && !reducedMotion;
  const modelsTiming = computePageTransitionTiming(effAppearance.transitionMs, allowMotion, false);
  const t = getDict(effAppearance.language);
  const [section, setSection] = useState<'models' | 'memory'>(initialTab);
  const [sectionSwitchNonce, setSectionSwitchNonce] = useState(0);
  const prevSectionTabRef = useRef(section);
  useEffect(() => {
    if (prevSectionTabRef.current !== section) {
      prevSectionTabRef.current = section;
      setSectionSwitchNonce((n) => n + 1);
    }
  }, [section]);
  const sectionSignalRef = useRef<StageTransitionSignal>({
    dir: initialTab === 'memory' ? 'forward' : 'backward',
    kind: 'tab',
  });
  sectionSignalRef.current = {
    dir: section === 'memory' ? 'forward' : 'backward',
    kind: 'tab',
  };
  const [filter, setFilter] = useState<ModelCategoryFilter>(initialFilter || 'all');
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dailyReviewOpen, setDailyReviewOpen] = useState(false);

  const dailyReview = useMemo(
    () =>
      buildDailyReviewQueue({
        mentalModels: db.mentalModels,
        learnerMemories: db.learnerMemories,
        maxItems: 6,
      }),
    [db.mentalModels, db.learnerMemories]
  );

  useEffect(() => {
    if (initialTab) setSection(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialFilter) setFilter(initialFilter);
  }, [initialFilter]);

  const sorted = useMemo(
    () => sortMentalModels(db.mentalModels),
    [db.mentalModels]
  );

  const counts = useMemo(() => {
    let due = 0;
    let visual = 0;
    let question = 0;
    let explore = 0;
    for (const m of sorted) {
      if (isDueForReview(m.reviewSchedule)) due++;
      if (m.kind === 'question') question++;
      else if (m.kind === 'explore-stage' || m.kind === 'explore-lesson') explore++;
      else visual++;
    }
    return { all: sorted.length, due, visual, question, explore };
  }, [sorted]);

  const visibleModels = useMemo(() => {
    const byCat =
      filter === 'all'
        ? sorted
        : filter === 'due'
          ? sorted.filter((m) => isDueForReview(m.reviewSchedule))
          : filter === 'question'
            ? sorted.filter((m) => m.kind === 'question')
            : filter === 'explore'
              ? sorted.filter((m) => m.kind === 'explore-stage' || m.kind === 'explore-lesson')
              : sorted.filter((m) => m.kind === 'draw' || m.kind === 'steps' || m.kind === 'formula');
    const q = query.trim().toLowerCase();
    if (!q) return byCat;
    return byCat.filter((m) =>
      [m.title, m.subject, m.summary, m.keyTakeaway, m.questionStem]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [sorted, filter, query]);

  const toViewBlock = (model: MentalModelCard): TeachingBlock | null => {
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
  };

  const kindLabel = (kind: MentalModelCard['kind']) => {
    if (kind === 'question') return '书桌原题';
    if (kind === 'explore-stage') return '探索阶段';
    if (kind === 'explore-lesson') return '探索微课';
    if (kind === 'formula') return '核心公式';
    return '思维图解';
  };

  const modelsSort = useLongPressCardSort({
    items: visibleModels,
    onCommitOrder: (orderedVisibleIds) =>
      reorderMentalModels(mergeReorderedSubsetIds(sorted.map((m) => m.id), orderedVisibleIds)),
  });

  const canJumpQuestion = (m: MentalModelCard) =>
    Boolean(
      onOpenQuestion &&
        m.sourceMaterialId &&
        m.sourceQuestionId &&
        db.materials.some(
          (mat) =>
            mat.id === m.sourceMaterialId && mat.questions.some((q) => q.id === m.sourceQuestionId)
        )
    );

  const canJumpExplore = (m: MentalModelCard) =>
    Boolean(
      onOpenExplore &&
        m.sourceExploreTopicId &&
        db.explorations.some((ex) => ex.id === m.sourceExploreTopicId)
    );

  return (
    <div className="wl-scroll-page">
      <div className="wl-container">
        <div className="wl-hero" style={{ padding: '20px 24px', marginBottom: 16 }}>
          <div>
            <h1 style={{ fontSize: 21, display: 'flex', alignItems: 'center', gap: 9 }}>
              <BrainCircuit size={22} color="var(--ok)" />
              <span>思维模型与学习记忆</span>
            </h1>
            <p>
              管理收藏的思维图解、重点原题与课程阶段，并随时查阅舒芊为你记下的知识底细。
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {dailyReview.totalDueCount > 0 && (
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                onClick={() => setDailyReviewOpen(true)}
                title={`立即抽查今日待温习的 ${dailyReview.dueModelCount} 张模型与 ${dailyReview.dueWeakMemoryCount} 条薄弱记忆`}
              >
                <Sparkles size={14} />
                <span className="wl-mono-num">3 分钟每日抽查 ({dailyReview.totalDueCount})</span>
              </button>
            )}
            <div className="wl-seg-group" role="tablist" aria-label="思维模型主分类">
            <button
              type="button"
              role="tab"
              aria-selected={section === 'models'}
              className={`wl-seg-btn ${section === 'models' ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px' }}
              onClick={() => setSection('models')}
            >
              {section === 'models' && <SpringPillBg layoutId="wl-seg-models-main" />}
              <BrainCircuit size={14} />
              <span>收藏夹 ({sorted.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'memory'}
              className={`wl-seg-btn ${section === 'memory' ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px' }}
              onClick={() => setSection('memory')}
            >
              {section === 'memory' && <SpringPillBg layoutId="wl-seg-models-main" />}
              <Brain size={14} />
              <span>学习记忆 ({db.learnerMemories?.length || 0})</span>
            </button>
          </div>
          </div>
        </div>

        <TransitionStage
          stageKey={section}
          mode="wait"
          className="wl-inline-stage-pane"
          dir={section === 'memory' ? 'forward' : 'backward'}
          kind="tab"
          latestSignalRef={sectionSignalRef}
          animated={allowMotion && sectionSwitchNonce > 0}
          exitAnimated={allowMotion}
          enterMs={Math.min(260, Math.round(modelsTiming.enterSec * 1000))}
          exitMs={Math.min(140, Math.round(modelsTiming.exitSec * 1000))}
          travelPx={22}
        >
        {section === 'memory' ? (
          <MemoryStudioSection
            embedded
            onOpenQuestion={onOpenQuestion}
            onOpenExplore={onOpenExplore}
          />
        ) : (
        <>
        {/* Category Filter Tabs + Quick Search */}
        {sorted.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
            <div className="wl-subtabs" role="tablist" aria-label="收藏分类筛选">
              {(
                [
                  { id: 'all' as const, label: `全部收藏 (${counts.all})`, icon: Layers },
                  ...(counts.due > 0 || filter === 'due'
                    ? [{ id: 'due' as const, label: `今日待温习 (${counts.due})`, icon: Clock }]
                    : []),
                  { id: 'visual' as const, label: `图解与公式 (${counts.visual})`, icon: BrainCircuit },
                  { id: 'question' as const, label: `书桌题目 (${counts.question})`, icon: BookOpen },
                  { id: 'explore' as const, label: `探索阶段 / 课程 (${counts.explore})`, icon: Compass },
                ] as const
              ).map((tabItem) => {
                const TabIcon = tabItem.icon;
                const active = filter === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`wl-subtab ${active ? 'active' : ''}`}
                    onClick={() => setFilter(tabItem.id)}
                  >
                    {active && (
                      <SpringPillBg
                        layoutId="wl-models-subtab-bg"
                        className="wl-subtab-pill-bg"
                      />
                    )}
                    <TabIcon size={14} />
                    <span>{tabItem.label}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ position: 'relative', flex: '0 1 250px', minWidth: 180 }}>
              <Search
                size={14}
                style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)', pointerEvents: 'none' }}
              />
              <input
                className="wl-input"
                style={{ padding: '7px 12px 7px 32px', fontSize: '0.86rem' }}
                placeholder="检索已收藏的图解、题目或课程…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
        )}

        {sorted.length === 0 ? (
          <div className="wl-card" style={{ padding: 42, textAlign: 'center', color: 'var(--ink-2)' }}>
            {t.modelsEmpty}
          </div>
        ) : visibleModels.length === 0 ? (
          <div className="wl-card" style={{ padding: 36, textAlign: 'center', color: 'var(--ink-2)' }}>
            这个分类下暂时还没有收藏。在书桌讲题页点击「收藏本题」、在自由探索侧栏点击阶段旁的「收藏阶段」，或点击图解卡片上的「收进思维模型」即可收录到这里。
          </div>
        ) : (
          <div key={filter} className="wl-models-grid wl-filter-fade">
            {modelsSort.displayItems.map((model) => {
              const block = toViewBlock(model);
              const jumpQ = canJumpQuestion(model);
              const jumpEx = canJumpExplore(model);
              const speechText =
                model.kind === 'question'
                  ? [model.questionStem, ...(model.questionOptions || []), model.keyTakeaway].filter(Boolean).join('。')
                  : model.kind === 'explore-stage'
                    ? [
                        model.title,
                        model.stageGoal || model.summary,
                        ...(model.stageLessons || []).map((l) => `${l.title}：${l.brief}`),
                      ]
                        .filter(Boolean)
                        .join('。')
                    : [model.title, model.summary, model.keyTakeaway].filter(Boolean).join('。');

              return (
                <section
                  key={model.id}
                  {...modelsSort.getCardProps(model.id)}
                  className="wl-card wl-model-card"
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className="wl-tag accent">{kindLabel(model.kind)}</span>
                      <span className="wl-tag ok">{model.subject}</span>
                      <strong style={{ fontSize: 16.5 }}>{model.title}</strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {(() => {
                        const modelLang = inferStudyContextLang(model.subject, model.title, model.summary);
                        return isForeignLanguageStudy(modelLang) ? (
                          <SpeakButton
                            id={`model-${model.id}`}
                            text={speechText}
                            overrideLang={modelLang}
                            contextLang={modelLang}
                            label="朗读外语"
                          />
                        ) : null;
                      })()}
                      {jumpQ && (
                        <button
                          type="button"
                          className="wl-btn wl-btn-soft wl-btn-sm"
                          onClick={() => onOpenQuestion?.(model.sourceMaterialId!, model.sourceQuestionId!)}
                        >
                          <span>回到书桌原题</span>
                          <ArrowUpRight size={14} />
                        </button>
                      )}
                      {jumpEx && (
                        <button
                          type="button"
                          className="wl-btn wl-btn-soft wl-btn-sm"
                          onClick={() => onOpenExplore?.(model.sourceExploreTopicId!, model.sourceLessonId)}
                        >
                          <span>{model.kind === 'explore-stage' ? '回到此探索阶段' : '回到本节微课'}</span>
                          <ArrowUpRight size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="wl-win-btn"
                        title="导出为 Markdown 笔记"
                        aria-label="导出笔记"
                        onClick={() => {
                          const md = exportMentalModelToMarkdown(model);
                          triggerFileDownload(
                            `${sanitizeFileName(model.title)}.md`,
                            md,
                            'text/markdown;charset=utf-8'
                          );
                          navigator.clipboard?.writeText(md).catch(() => {});
                        }}
                      >
                        <FileDown size={14} />
                      </button>
                      {confirmDeleteId === model.id && (
                        <button
                          type="button"
                          className="wl-btn wl-btn-ghost wl-btn-xs"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          取消
                        </button>
                      )}
                      <button
                        type="button"
                        className={confirmDeleteId === model.id ? 'wl-btn wl-btn-soft wl-btn-xs' : 'wl-icon-hit'}
                        title={confirmDeleteId === model.id ? '再次点击确认移出模型库' : '移出模型库'}
                        onClick={() => {
                          if (confirmDeleteId !== model.id) {
                            setConfirmDeleteId(model.id);
                            return;
                          }
                          deleteMentalModel(model.id);
                          setConfirmDeleteId(null);
                        }}
                      >
                        {confirmDeleteId === model.id ? '确认移除' : <Trash2 size={16} />}
                      </button>
                    </div>
                  </div>

                  {/* Visual Model Preview */}
                  {block && (
                    <>
                      <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)' }}>
                        <MathInline text={model.summary} />
                      </p>
                      <RichBlock block={block} />
                    </>
                  )}

                  {/* Bookmarked Desk Question Snapshot */}
                  {model.kind === 'question' && (
                    <div
                      style={{
                        padding: '15px 18px',
                        borderRadius: 14,
                        background: 'var(--card-bg-sub)',
                        border: '1px solid var(--rule-soft)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ fontSize: '0.98rem', lineHeight: 1.75, color: 'var(--ink)' }}>
                        <MathMarkdown content={model.questionStem || model.summary} />
                      </div>
                      {model.questionOptions && model.questionOptions.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {model.questionOptions.map((opt, idx) => (
                            <div
                              key={idx}
                              style={{
                                padding: '7px 12px',
                                borderRadius: 10,
                                background: 'var(--card-bg-control)',
                                border: '1px solid var(--rule-soft)',
                                fontSize: '0.92rem',
                              }}
                            >
                              <MathMarkdown content={opt} />
                            </div>
                          ))}
                        </div>
                      )}
                      {model.keyTakeaway && (
                        <div
                          style={{
                            padding: '9px 12px',
                            borderRadius: 10,
                            background: 'var(--accent-soft)',
                            border: '1px solid var(--accent-border)',
                            fontSize: '0.88rem',
                            color: 'var(--ink)',
                          }}
                        >
                          <strong style={{ color: 'var(--accent-hover)' }}>核心要点：</strong>
                          <MathInline text={model.keyTakeaway} />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Bookmarked Free Exploration Stage Snapshot */}
                  {model.kind === 'explore-stage' && (
                    <div
                      style={{
                        padding: '15px 18px',
                        borderRadius: 14,
                        background: 'var(--card-bg-sub)',
                        border: '1px solid var(--rule-soft)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      {(model.stageGoal || model.summary) && (
                        <p style={{ margin: 0, fontSize: '0.93rem', color: 'var(--ink-2)', lineHeight: 1.65 }}>
                          <MathInline text={model.stageGoal || model.summary} />
                        </p>
                      )}
                      {model.stageLessons && model.stageLessons.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                          {model.stageLessons.map((ls) => (
                            <div
                              key={ls.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '9px 13px',
                                borderRadius: 11,
                                background: 'var(--card-bg-control)',
                                border: '1px solid var(--rule-soft)',
                                flexWrap: 'wrap',
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{ls.title}</div>
                                {ls.brief && (
                                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 2 }}>{ls.brief}</div>
                                )}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                                <span className={`wl-tag ${ls.status === 'completed' ? 'ok' : ls.status === 'learning' ? 'warn' : ''}`}>
                                  {ls.status === 'completed' ? '✓ 已完成' : ls.status === 'learning' ? '进行中' : '未开始'}
                                </span>
                                {jumpEx && (
                                  <button
                                    type="button"
                                    className="wl-btn wl-btn-ghost wl-btn-xs"
                                    onClick={() => onOpenExplore?.(model.sourceExploreTopicId!, ls.id)}
                                  >
                                    打开本节 →
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Bookmarked Explore Lesson Snapshot */}
                  {model.kind === 'explore-lesson' && (
                    <div
                      style={{
                        padding: '14px 16px',
                        borderRadius: 14,
                        background: 'var(--card-bg-sub)',
                        border: '1px solid var(--rule-soft)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--ink)', lineHeight: 1.7 }}>
                        <MathInline text={model.summary} />
                      </p>
                      {model.keyTakeaway && (
                        <div style={{ fontSize: '0.88rem', color: 'var(--ink-2)', lineHeight: 1.6 }}>
                          <strong>本节小结：</strong>
                          <MathInline text={model.keyTakeaway} />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Spaced-Repetition Review Footer */}
                  <div className="wl-model-review-bar">
                    <span className="wl-model-review-status">
                      <Clock size={13} color={isDueForReview(model.reviewSchedule) ? 'var(--accent)' : 'var(--ink-3)'} />
                      <span>{formatRelativeReview(model.reviewSchedule)}</span>
                      <span className="wl-mono-num" style={{ color: 'var(--ink-3)' }}>
                        · 已温习 {model.reviewSchedule?.reviewCount || 0} 次
                      </span>
                    </span>
                    <div className="wl-model-review-actions" role="group" aria-label="记忆曲线温习打卡">
                      <button
                        type="button"
                        className="wl-btn wl-btn-ghost wl-btn-xs"
                        onClick={() =>
                          updateMentalModel(model.id, (prev) => ({
                            ...prev,
                            reviewSchedule: advanceReviewSchedule(prev.reviewSchedule, 'hard'),
                          }))
                        }
                      >
                        又模糊了 · 1天
                      </button>
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft wl-btn-xs"
                        onClick={() =>
                          updateMentalModel(model.id, (prev) => ({
                            ...prev,
                            reviewSchedule: advanceReviewSchedule(prev.reviewSchedule, 'good'),
                          }))
                        }
                      >
                        想起来了
                      </button>
                      <button
                        type="button"
                        className="wl-btn wl-btn-ok wl-btn-xs"
                        onClick={() =>
                          updateMentalModel(model.id, (prev) => ({
                            ...prev,
                            reviewSchedule: advanceReviewSchedule(prev.reviewSchedule, 'easy'),
                          }))
                        }
                      >
                        <Check size={12} />
                        <span>秒懂记牢</span>
                      </button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        )}
        </>
        )}
        </TransitionStage>
      </div>

      <DailyReviewModal
        open={dailyReviewOpen}
        onClose={() => setDailyReviewOpen(false)}
        onOpenQuestion={onOpenQuestion}
        onOpenExplore={onOpenExplore}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
};
