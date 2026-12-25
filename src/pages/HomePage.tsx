import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Clock,
  Compass,
  FileCheck2,
  Loader2,
  Pin,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  AlertCircle,
} from '../components/ShuQianIcons';
import { ApiQuickStartCard } from '../components/ApiQuickStartCard';
import { DailyReviewModal } from '../components/DailyReviewModal';
import { MathInline } from '../components/RichBlock';
import { useLongPressCardSort } from '../components/useLongPressCardSort';
import { WeaknessBookModal } from '../components/WeaknessBookModal';
import { getDict } from '../core/i18n/translations';
import { buildDailyReviewQueue } from '../core/pedagogy/mastery';
import { computeMaterialProgress } from '../core/pedagogy/progress';
import { collectWeaknessBundle } from '../core/pedagogy/weakness';
import {
  mergeReorderedSubsetIds,
  sortMentalModels,
  sortTasksByPinnedAndRecent,
} from '../core/pedagogy/scroll-policy';
import { useStore } from '../core/store/store';
import { normalizeAppearance } from '../core/theme/themes';
import { StudyMaterial } from '../core/types';

interface HomePageProps {
  onOpenUpload: () => void;
  onOpenMaterial: (materialId: string) => void;
  onOpenQuestion: (materialId: string, questionId: string) => void;
  onOpenExplore: (topicId?: string, lessonId?: string) => void;
  onOpenModels: (tab?: 'models' | 'memory', filter?: 'all' | 'due') => void;
  onOpenSettings: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  onOpenUpload,
  onOpenMaterial,
  onOpenQuestion,
  onOpenExplore,
  onOpenModels,
  onOpenSettings,
}) => {
  const {
    db,
    deleteMaterial,
    togglePinMaterial,
    reorderMaterials,
    reorderExplorations,
    reorderMentalModels,
  } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const isClean4A = effAppearance.uiLayoutStyle === 'clean4a';
  const sortedMaterials = useMemo(() => sortTasksByPinnedAndRecent(db.materials), [db.materials]);
  const sortedExplorations = useMemo(() => sortTasksByPinnedAndRecent(db.explorations), [db.explorations]);
  const sortedModels = useMemo(() => sortMentalModels(db.mentalModels), [db.mentalModels]);
  const previewLimit = isClean4A ? (effAppearance.contentWidth === 'standard' ? 2 : 3) : 3;
  const previewExplorations = useMemo(
    () => sortedExplorations.slice(0, previewLimit),
    [sortedExplorations, previewLimit]
  );
  const previewModels = useMemo(
    () => sortedModels.slice(0, previewLimit),
    [sortedModels, previewLimit]
  );

  const materialSort = useLongPressCardSort({
    items: sortedMaterials,
    onCommitOrder: (orderedIds, pinSync) => reorderMaterials(orderedIds, pinSync),
  });
  const explorationPreviewSort = useLongPressCardSort({
    items: previewExplorations,
    onCommitOrder: (orderedIds, pinSync) =>
      reorderExplorations(
        mergeReorderedSubsetIds(sortedExplorations.map((e) => e.id), orderedIds),
        pinSync
      ),
  });
  const modelPreviewSort = useLongPressCardSort({
    items: previewModels,
    onCommitOrder: (orderedIds) =>
      reorderMentalModels(mergeReorderedSubsetIds(sortedModels.map((m) => m.id), orderedIds)),
  });
  const t = getDict(effAppearance.language);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [weaknessOpen, setWeaknessOpen] = useState(false);
  const [dailyReviewOpen, setDailyReviewOpen] = useState(false);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const hasApi =
    Boolean(db.settings.mainProvider.apiKey.trim()) ||
    db.settings.mainProvider.baseUrl.includes('127.0.0.1') ||
    db.settings.mainProvider.baseUrl.includes('localhost');

  const countMastered = (mat: StudyMaterial) => computeMaterialProgress(mat).completed;
  const totalQuestions = db.materials.reduce((sum, m) => sum + m.questions.length, 0);
  const totalMastered = db.materials.reduce((sum, m) => sum + countMastered(m), 0);
  const dailyReview = useMemo(
    () =>
      buildDailyReviewQueue({
        mentalModels: db.mentalModels,
        learnerMemories: db.learnerMemories,
        maxItems: 6,
      }),
    [db.mentalModels, db.learnerMemories]
  );
  const weaknessBundle = collectWeaknessBundle(db);
  const weaknessTotal = weaknessBundle.items.length;

  const firstPreviewLabel = (() => {
    const first = dailyReview.queue[0];
    if (!first) return '';
    return first.kind === 'model' ? first.model.title : first.memory.concept;
  })();

  const reviewReminderStrip =
    dailyReview.totalDueCount > 0 ? (
      <div className="wl-review-strip-shell" role="region" aria-label="今日待温习中心">
        <button
          type="button"
          className="wl-review-strip wl-review-strip-main"
          onClick={() => setDailyReviewOpen(true)}
          aria-label={`今日待温习：${dailyReview.dueModelCount} 张思维模型，${dailyReview.dueWeakMemoryCount} 条薄弱记忆，点击开启 3 分钟每日抽查`}
        >
          <span className="wl-review-strip-left">
            <Clock size={14} color="var(--accent)" style={{ flexShrink: 0 }} />
            <strong className="wl-review-strip-title">
              今日待温习
              {dailyReview.dueModelCount > 0 && (
                <>
                  {' · '}
                  <span className="wl-mono-num">{dailyReview.dueModelCount}</span> 张思维模型
                </>
              )}
              {dailyReview.dueWeakMemoryCount > 0 && (
                <>
                  {' · '}
                  <span className="wl-mono-num">{dailyReview.dueWeakMemoryCount}</span> 条薄弱记忆
                </>
              )}
            </strong>
            {firstPreviewLabel && (
              <span className="wl-review-strip-preview wl-hide-mobile">
                「{firstPreviewLabel}」{dailyReview.totalDueCount > 1 ? ` 等 ${dailyReview.totalDueCount} 项` : ''}
              </span>
            )}
          </span>
          <span className="wl-review-strip-cta">
            <Sparkles size={13} />
            <span>3 分钟抽查</span>
            <ArrowRight size={13} />
          </span>
        </button>
        <button
          type="button"
          className="wl-btn wl-btn-ghost wl-btn-xs wl-review-strip-lib-btn"
          onClick={() =>
            onOpenModels(dailyReview.dueModelCount > 0 ? 'models' : 'memory', 'due')
          }
          title="前往完整思维模型与学习记忆库"
        >
          模型库
        </button>
      </div>
    ) : null;

  const gridClass = isClean4A ? 'wl-material-grid wl-grid-4a-2col' : 'wl-material-grid';
  const cardClass = isClean4A ? 'wl-material-card wl-card-4a' : 'wl-material-card';

  const renderMaterialCard = (mat: StudyMaterial) => {
    const busy = mat.status === 'queued' || mat.status === 'extracting' || mat.status === 'analyzing';
    const prog = computeMaterialProgress(mat);
    const mastered = prog.completed;
    const total = prog.total;
    const ratio = prog.percent;
    const inProgress = prog.inProgress;
    const summaryText = busy
      ? mat.progressText
      : mat.status === 'error'
        ? mat.errorMessage
        : isClean4A
          ? mat.assessment?.summary || mat.fileName
          : mat.assessment?.summary?.slice(0, 76) || mat.fileName;

    const dragProps = materialSort.getCardProps(mat.id);
    return (
      <article
        key={mat.id}
        {...dragProps}
        className={cardClass}
        onClick={() => {
          if (!busy) onOpenMaterial(mat.id);
        }}
      >
        <div style={{ display: 'flex', alignItems: isClean4A ? 'center' : 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {mat.pinned && <span className="wl-tag accent">置顶</span>}
            {mat.status !== 'error' && (
              <span className={isClean4A ? 'wl-tag' : 'wl-tag accent'}>{mat.subject || '综合'}</span>
            )}
            {mat.sourceType === 'demo' && <span className={isClean4A ? 'wl-tag' : 'wl-tag warn'}>互动示范</span>}
            {mat.status === 'ready' && (
              isClean4A ? (
                <span className="wl-tag wl-mono-num">{total} 题</span>
              ) : (
                <span className="wl-tag ok">
                  <FileCheck2 size={12} /> {total} 题
                </span>
              )
            )}
            {mat.status === 'error' && (
              <span className="wl-tag err">
                <AlertCircle size={12} /> 识别中断
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
            <button
              type="button"
              className={`wl-icon-hit ${mat.pinned ? 'is-pinned' : ''}`}
              title={mat.pinned ? '取消置顶' : '置顶此资料'}
              aria-label={mat.pinned ? '取消置顶' : '置顶此资料'}
              onClick={(e) => {
                e.stopPropagation();
                togglePinMaterial(mat.id);
              }}
            >
              <Pin size={16} />
            </button>
            <button
              type="button"
              className="wl-icon-hit"
              title={confirmDeleteId === mat.id ? '再点一次确认删除' : '删除资料'}
              aria-label="删除资料"
              style={{
                color: confirmDeleteId === mat.id ? 'var(--err)' : undefined,
                width: confirmDeleteId === mat.id ? 'auto' : undefined,
                padding: confirmDeleteId === mat.id ? '0 8px' : undefined,
                fontSize: 12,
                fontWeight: 600,
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (confirmDeleteId === mat.id) {
                  deleteMaterial(mat.id);
                  setConfirmDeleteId(null);
                } else {
                  setConfirmDeleteId(mat.id);
                }
              }}
            >
              {confirmDeleteId === mat.id ? '确认删除' : <Trash2 size={16} />}
            </button>
          </div>
        </div>

        <div style={isClean4A ? undefined : { marginBottom: 0 }}>
          <div style={{ fontWeight: 700, fontSize: isClean4A ? '1.02rem' : 16, marginBottom: isClean4A ? 0 : 4, lineHeight: 1.4 }}>
            {mat.title}
          </div>
          <div
            className={isClean4A ? 'wl-truncate-1' : undefined}
            title={isClean4A ? summaryText : undefined}
            style={{ fontSize: isClean4A ? '0.84rem' : 13, color: 'var(--ink-2)', lineHeight: 1.5, marginTop: isClean4A ? 4 : 0 }}
          >
            {summaryText}
          </div>
        </div>

        {busy ? (
          <div style={{ marginTop: isClean4A ? 'auto' : undefined, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="wl-progress-track">
              <div className="wl-progress-fill" style={{ width: `${Math.max(8, mat.progressPercent)}%` }} />
            </div>
            <div style={{ fontSize: 12, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Loader2 size={13} className="wl-pulse" />
              <span>后台处理中 {mat.progressPercent}%</span>
            </div>
          </div>
        ) : mat.status === 'ready' ? (
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="wl-progress-track">
              <div
                className="wl-progress-fill"
                style={{
                  width: `${ratio > 0 ? ratio : inProgress > 0 ? Math.max(12, Math.round((inProgress / Math.max(1, total)) * 45)) : 0}%`,
                  background: ratio > 0 ? 'var(--ok)' : 'var(--accent)',
                }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--ink-3)', gap: 8 }}>
              <span className="wl-mono-num">
                {isClean4A ? `已掌握 ${String(mastered).padStart(2, '0')} / ${total}` : t.masteredRatio(mastered, total)}
                {inProgress > 0 && mastered < total ? ` · 学习中 ${inProgress}` : ''}
              </span>
              <span style={{ color: 'var(--accent)', fontWeight: isClean4A ? 700 : 600 }}>
                {isClean4A ? '继续学习 →' : t.openStudyLink}
              </span>
            </div>
          </div>
        ) : mat.status === 'error' ? (
          <div style={{ marginTop: 'auto', fontSize: 12.5, color: 'var(--accent)', fontWeight: isClean4A ? 700 : 600 }}>
            {t.reanalyzeLink}
          </div>
        ) : null}
      </article>
    );
  };

  const renderExplorationsSection = () =>
    db.explorations.length > 0 ? (
      <>
        <div className="wl-section-head" style={isClean4A ? { marginTop: 24 } : undefined}>
          <h2>
            <Compass size={17} color="var(--accent)" />
            <span>自由探索足迹</span>
            <span className="wl-section-count">{db.explorations.length}</span>
          </h2>
          <button className="wl-btn wl-btn-ghost wl-btn-sm wl-nowrap" onClick={() => onOpenExplore()}>
            {t.enterExploreLobby}
          </button>
        </div>
        <div className={gridClass}>
          {explorationPreviewSort.displayItems.map((topic) => (
            <article
              key={topic.id}
              {...explorationPreviewSort.getCardProps(topic.id)}
              className={cardClass}
              style={isClean4A ? undefined : { padding: '18px 20px' }}
              onClick={() => onOpenExplore(topic.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {topic.pinned && <span className="wl-tag accent">置顶</span>}
                <span className={isClean4A ? 'wl-tag' : 'wl-tag accent'}>
                  {topic.mode === 'concept' ? '概念漫游' : topic.mode === 'example' ? '实例研学' : '系统路线'}
                </span>
                {topic.domain && <span className="wl-tag">{topic.domain}</span>}
              </div>
              <div style={{ fontWeight: 700, fontSize: isClean4A ? '1.0rem' : '1.02rem', lineHeight: 1.4 }}>{topic.title}</div>
              <div
                className={isClean4A ? 'wl-truncate-1' : undefined}
                title={isClean4A ? topic.overview || topic.initialGoal : undefined}
                style={{ fontSize: isClean4A ? '0.84rem' : '0.88rem', color: 'var(--ink-2)' }}
              >
                {isClean4A ? topic.overview || topic.initialGoal : topic.overview?.slice(0, 68) || topic.initialGoal}
              </div>
              {isClean4A && (
                <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end', fontSize: 12.5 }}>
                  <span style={{ color: 'var(--accent)', fontWeight: 700 }}>继续探索 →</span>
                </div>
              )}
            </article>
          ))}
        </div>
      </>
    ) : null;

  const renderModelsSection = () =>
    db.mentalModels.length > 0 ? (
      <>
        <div className="wl-section-head" style={isClean4A ? { marginTop: 24 } : undefined}>
          <h2>
            <Sparkles size={17} color={isClean4A ? 'var(--accent)' : 'var(--ok)'} />
            <span>思维模型库</span>
            <span className="wl-section-count">{db.mentalModels.length}</span>
          </h2>
          <button className="wl-btn wl-btn-ghost wl-btn-sm wl-nowrap" onClick={() => onOpenModels('models')}>
            {t.viewAll}
          </button>
        </div>
        <div className={gridClass}>
          {modelPreviewSort.displayItems.map((model) => (
            <div
              key={model.id}
              {...modelPreviewSort.getCardProps(model.id)}
              className={cardClass}
              style={isClean4A ? undefined : { padding: 16 }}
              onClick={() => onOpenModels('models')}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span className={isClean4A ? 'wl-tag' : 'wl-tag ok'}>{model.subject}</span>
                <span className="wl-tag">
                  {model.kind === 'question'
                    ? '书桌原题'
                    : model.kind === 'explore-stage' || model.kind === 'explore-lesson'
                      ? '探索课程'
                      : '思维图解'}
                </span>
              </div>
              <div style={{ fontWeight: 700, fontSize: isClean4A ? '0.98rem' : 15, lineHeight: 1.4 }}>{model.title}</div>
              <div
                className={isClean4A ? 'wl-truncate-1' : undefined}
                title={isClean4A ? model.summary : undefined}
                style={{ fontSize: isClean4A ? '0.84rem' : 13, color: 'var(--ink-2)' }}
              >
                <MathInline text={model.summary} />
              </div>
              {isClean4A && (
                <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end', fontSize: 12.5 }}>
                  <span style={{ color: 'var(--accent)', fontWeight: 700 }}>进入模型库 →</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </>
    ) : null;

  return (
    <div className="wl-scroll-page">
      <div className="wl-container">
        {isClean4A ? (
          <section className="wl-hero wl-hero-4a">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: '1.22rem', margin: 0 }}>书桌资料</h1>
                <span className="wl-mono-badge">
                  {db.materials.length} 份资料 · {String(totalMastered).padStart(2, '0')} / {totalQuestions} 已掌握
                </span>
              </div>
              <p style={{ fontSize: '0.84rem', margin: 0 }}>支持 PNG / JPG / PDF / Word (.docx) / 源码批量收录</p>
            </div>
            <div className="wl-hero-actions">
              <button className="wl-btn wl-btn-primary" onClick={onOpenUpload}>
                <Plus size={16} />
                <span>收录新资料</span>
              </button>
              <button className="wl-btn wl-btn-soft" onClick={() => onOpenExplore()}>
                <Compass size={15} />
                <span>{t.exploreNew}</span>
              </button>
              {weaknessTotal > 0 && (
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost"
                  onClick={() => setWeaknessOpen(true)}
                  title="跨资料汇总模糊/易错题与思维模型，支持一键导出考前讲义"
                >
                  <AlertCircle size={15} />
                  <span>错题讲义</span>
                  <span className="wl-mono-num" style={{ fontSize: '0.8rem', opacity: 0.85 }}>
                    {weaknessTotal}
                  </span>
                </button>
              )}
              {!hasApi && (
                <button className="wl-btn wl-btn-ghost" onClick={onOpenSettings}>
                  <Settings size={15} />
                  <span>{t.configureApi}</span>
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className="wl-hero">
            <div>
              <h1>{t.homeTitle}</h1>
              <p>{t.homeSubtitle}</p>
            </div>
            <div className="wl-hero-actions">
              <button className="wl-btn wl-btn-primary" onClick={onOpenUpload}>
                <Plus size={17} />
                <span>{t.uploadMaterial}</span>
              </button>
              <button className="wl-btn wl-btn-soft" onClick={() => onOpenExplore()}>
                <Compass size={16} />
                <span>{t.exploreNew}</span>
              </button>
              <button
                className="wl-btn wl-btn-ghost"
                onClick={() => onOpenModels('memory')}
                title="查看并管理舒芊为你记录的「已掌握与易错知识点」记忆"
              >
                <Brain size={15} />
                <span>学习记忆 ({db.learnerMemories?.length || 0})</span>
              </button>
              {weaknessTotal > 0 && (
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost"
                  onClick={() => setWeaknessOpen(true)}
                  title="跨资料汇总模糊/易错题与思维模型，支持一键导出考前讲义"
                >
                  <AlertCircle size={15} />
                  <span>错题讲义 ({weaknessTotal})</span>
                </button>
              )}
              {!hasApi && (
                <button className="wl-btn wl-btn-ghost" onClick={onOpenSettings}>
                  <Settings size={15} />
                  <span>{t.configureApi}</span>
                </button>
              )}
            </div>
          </section>
        )}

        {reviewReminderStrip}
        {!hasApi && <ApiQuickStartCard variant="compact" onOpenSettings={onOpenSettings} />}

        {!isClean4A && (
          <div className="wl-section-head">
            <h2>
              <BookOpen size={18} color="var(--accent)" />
              <span>{t.myMaterials(db.materials.length)}</span>
            </h2>
            <button className="wl-btn wl-btn-ghost wl-btn-sm" onClick={onOpenUpload}>
              <Plus size={14} />
              <span>{t.addMaterialBtn}</span>
            </button>
          </div>
        )}

        {db.materials.length === 0 ? (
          <div className="wl-card" style={{ padding: '44px 24px', textAlign: 'center', color: 'var(--ink-2)' }}>
            <p style={{ margin: '0 0 16px', fontSize: 15 }}>{t.emptyDesk}</p>
            <button className="wl-btn wl-btn-primary" onClick={onOpenUpload}>
              <Plus size={16} />
              <span>{t.uploadFirstBtn}</span>
            </button>
          </div>
        ) : (
          <div className={gridClass}>
            {materialSort.displayItems.map(renderMaterialCard)}
          </div>
        )}

        {renderExplorationsSection()}
        {renderModelsSection()}
      </div>

      <WeaknessBookModal
        open={weaknessOpen}
        onClose={() => setWeaknessOpen(false)}
        onOpenQuestion={onOpenQuestion}
      />

      <DailyReviewModal
        open={dailyReviewOpen}
        onClose={() => setDailyReviewOpen(false)}
        onOpenQuestion={onOpenQuestion}
        onOpenExplore={onOpenExplore}
        onOpenModels={onOpenModels}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
};
