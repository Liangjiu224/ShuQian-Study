import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Brain,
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
import { getDict } from '../core/i18n/translations';
import { sortTasksByPinnedAndRecent } from '../core/pedagogy/scroll-policy';
import { useStore } from '../core/store/store';
import { normalizeAppearance } from '../core/theme/themes';
import { StudyMaterial } from '../core/types';

interface HomePageProps {
  onOpenUpload: () => void;
  onOpenMaterial: (materialId: string) => void;
  onOpenQuestion: (materialId: string, questionId: string) => void;
  onOpenExplore: (topicId?: string) => void;
  onOpenModels: (tab?: 'models' | 'memory') => void;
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
  const { db, deleteMaterial, togglePinMaterial } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const isClean4A = effAppearance.uiLayoutStyle === 'clean4a';
  const sortedMaterials = sortTasksByPinnedAndRecent(db.materials);
  const sortedExplorations = sortTasksByPinnedAndRecent(db.explorations);
  const t = getDict(effAppearance.language);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

  const hasApi =
    Boolean(db.settings.mainProvider.apiKey.trim()) ||
    db.settings.mainProvider.baseUrl.includes('127.0.0.1') ||
    db.settings.mainProvider.baseUrl.includes('localhost');

  const countMastered = (mat: StudyMaterial) =>
    mat.questions.filter((q) => q.masteryStatus === 'mastered').length;
  const totalQuestions = db.materials.reduce((sum, m) => sum + m.questions.length, 0);
  const totalMastered = db.materials.reduce((sum, m) => sum + countMastered(m), 0);

  return (
    <div className="wl-scroll-page">
      <div className="wl-container">
        {isClean4A ? (
          <>
            {/* Scheme A Clean Utility Hero */}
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
                {!hasApi && (
                  <button className="wl-btn wl-btn-ghost" onClick={onOpenSettings}>
                    <Settings size={15} />
                    <span>{t.configureApi}</span>
                  </button>
                )}
              </div>
            </section>

            {db.materials.length === 0 ? (
              <div className="wl-card" style={{ padding: '44px 24px', textAlign: 'center', color: 'var(--ink-2)' }}>
                <p style={{ margin: '0 0 16px', fontSize: 15 }}>{t.emptyDesk}</p>
                <button className="wl-btn wl-btn-primary" onClick={onOpenUpload}>
                  <Plus size={16} />
                  <span>{t.uploadFirstBtn}</span>
                </button>
              </div>
            ) : (
              <div className="wl-material-grid wl-grid-4a-2col">
                {sortedMaterials.map((mat) => {
                  const busy = mat.status === 'queued' || mat.status === 'extracting' || mat.status === 'analyzing';
                  const mastered = countMastered(mat);
                  const total = mat.questions.length;
                  const ratio = total > 0 ? Math.round((mastered / total) * 100) : 0;
                  const summaryText = busy
                    ? mat.progressText
                    : mat.status === 'error'
                      ? mat.errorMessage
                      : mat.assessment?.summary || mat.fileName;

                  return (
                    <article
                      key={mat.id}
                      className="wl-material-card wl-card-4a"
                      onClick={() => {
                        if (!busy) onOpenMaterial(mat.id);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {mat.pinned && <span className="wl-tag accent">置顶</span>}
                          {mat.status !== 'error' && (
                            <span className="wl-tag">{mat.subject || '综合'}</span>
                          )}
                          {mat.sourceType === 'demo' && <span className="wl-tag">互动示范</span>}
                          {mat.status === 'ready' && (
                            <span className="wl-tag wl-mono-num">{total} 题</span>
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

                      <div style={{ fontWeight: 700, fontSize: '1.02rem', lineHeight: 1.4 }}>
                        {mat.title}
                      </div>
                      <div
                        className="wl-truncate-1"
                        title={summaryText}
                        style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}
                      >
                        {summaryText}
                      </div>

                      {busy ? (
                        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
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
                            <div className="wl-progress-fill" style={{ width: `${ratio}%`, background: 'var(--ok)' }} />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--ink-3)' }}>
                            <span className="wl-mono-num">已掌握 {String(mastered).padStart(2, '0')} / {total}</span>
                            <span style={{ color: 'var(--accent)', fontWeight: 700 }}>继续学习 →</span>
                          </div>
                        </div>
                      ) : mat.status === 'error' ? (
                        <div style={{ marginTop: 'auto', fontSize: 12.5, color: 'var(--accent)', fontWeight: 700 }}>
                          {t.reanalyzeLink}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}

            {/* 4A Exploration Preview (2-Column Balanced) */}
            {db.explorations.length > 0 && (
              <>
                <div className="wl-section-head" style={{ marginTop: 24 }}>
                  <h2>
                    <Compass size={17} color="var(--accent)" />
                    <span>自由探索足迹</span>
                    <span className="wl-section-count">{db.explorations.length}</span>
                  </h2>
                  <button className="wl-btn wl-btn-ghost wl-btn-sm wl-nowrap" onClick={() => onOpenExplore()}>
                    {t.enterExploreLobby}
                  </button>
                </div>
                <div className="wl-material-grid wl-grid-4a-2col">
                  {sortedExplorations.slice(0, effAppearance.contentWidth === 'standard' ? 2 : 3).map((topic) => (
                    <article
                      key={topic.id}
                      className="wl-material-card wl-card-4a"
                      onClick={() => onOpenExplore(topic.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {topic.pinned && <span className="wl-tag accent">置顶</span>}
                        <span className="wl-tag">
                          {topic.mode === 'concept' ? '概念漫游' : topic.mode === 'example' ? '实例研学' : '系统路线'}
                        </span>
                        {topic.domain && <span className="wl-tag">{topic.domain}</span>}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '1.0rem', lineHeight: 1.4 }}>{topic.title}</div>
                      <div
                        className="wl-truncate-1"
                        title={topic.overview || topic.initialGoal}
                        style={{ fontSize: '0.84rem', color: 'var(--ink-2)' }}
                      >
                        {topic.overview || topic.initialGoal}
                      </div>
                      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end', fontSize: 12.5 }}>
                        <span style={{ color: 'var(--accent)', fontWeight: 700 }}>继续探索 →</span>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}

            {/* 4A Mental Models Preview (2-Column Balanced) */}
            {db.mentalModels.length > 0 && (
              <>
                <div className="wl-section-head" style={{ marginTop: 24 }}>
                  <h2>
                    <Sparkles size={17} color="var(--accent)" />
                    <span>思维模型库</span>
                    <span className="wl-section-count">{db.mentalModels.length}</span>
                  </h2>
                  <button className="wl-btn wl-btn-ghost wl-btn-sm wl-nowrap" onClick={() => onOpenModels('models')}>
                    {t.viewAll}
                  </button>
                </div>
                <div className="wl-material-grid wl-grid-4a-2col">
                  {db.mentalModels.slice(0, effAppearance.contentWidth === 'standard' ? 2 : 3).map((model) => (
                    <div
                      key={model.id}
                      className="wl-material-card wl-card-4a"
                      onClick={() => onOpenModels('models')}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span className="wl-tag">{model.subject}</span>
                        <span className="wl-tag">
                          {model.kind === 'question'
                            ? '书桌原题'
                            : model.kind === 'explore-stage' || model.kind === 'explore-lesson'
                              ? '探索课程'
                              : '思维图解'}
                        </span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '0.98rem', lineHeight: 1.4 }}>{model.title}</div>
                      <div
                        className="wl-truncate-1"
                        title={model.summary}
                        style={{ fontSize: '0.84rem', color: 'var(--ink-2)' }}
                      >
                        {model.summary}
                      </div>
                      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end', fontSize: 12.5 }}>
                        <span style={{ color: 'var(--accent)', fontWeight: 700 }}>进入模型库 →</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <>
        {/* Literary Welcome Hero */}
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
            {!hasApi && (
              <button className="wl-btn wl-btn-ghost" onClick={onOpenSettings}>
                <Settings size={15} />
                <span>{t.configureApi}</span>
              </button>
            )}
          </div>
        </section>

        {/* Materials Library */}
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

        {db.materials.length === 0 ? (
          <div className="wl-card" style={{ padding: '44px 24px', textAlign: 'center', color: 'var(--ink-2)' }}>
            <p style={{ margin: '0 0 16px', fontSize: 15 }}>{t.emptyDesk}</p>
            <button className="wl-btn wl-btn-primary" onClick={onOpenUpload}>
              <Plus size={16} />
              <span>{t.uploadFirstBtn}</span>
            </button>
          </div>
        ) : (
          <div className="wl-material-grid">
            {sortedMaterials.map((mat) => {
              const busy = mat.status === 'queued' || mat.status === 'extracting' || mat.status === 'analyzing';
              const mastered = countMastered(mat);
              const total = mat.questions.length;
              const ratio = total > 0 ? Math.round((mastered / total) * 100) : 0;

              return (
                <article
                  key={mat.id}
                  className="wl-material-card"
                  onClick={() => {
                    if (!busy) onOpenMaterial(mat.id);
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {mat.pinned && <span className="wl-tag accent">置顶</span>}
                      {mat.status !== 'error' && (
                        <span className="wl-tag accent">{mat.subject || '综合'}</span>
                      )}
                      {mat.sourceType === 'demo' && <span className="wl-tag warn">互动示范</span>}
                      {mat.status === 'ready' && (
                        <span className="wl-tag ok">
                          <FileCheck2 size={12} /> {total} 题
                        </span>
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

                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 4, lineHeight: 1.4 }}>
                      {mat.title}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>
                      {busy
                        ? mat.progressText
                        : mat.status === 'error'
                          ? mat.errorMessage
                          : mat.assessment?.summary?.slice(0, 76) || mat.fileName}
                    </div>
                  </div>

                  {busy ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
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
                        <div className="wl-progress-fill" style={{ width: `${ratio}%`, background: 'var(--ok)' }} />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--ink-3)' }}>
                        <span>{t.masteredRatio(mastered, total)}</span>
                        <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{t.openStudyLink}</span>
                      </div>
                    </div>
                  ) : mat.status === 'error' ? (
                    <div style={{ marginTop: 'auto', fontSize: 12.5, color: 'var(--accent)', fontWeight: 600 }}>
                      {t.reanalyzeLink}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}

        {/* Free Exploration Preview */}
        {db.explorations.length > 0 && (
          <>
            <div className="wl-section-head">
              <h2>
                <Compass size={17} color="var(--accent)" />
                <span>自由探索足迹</span>
                <span className="wl-section-count">{db.explorations.length}</span>
              </h2>
              <button className="wl-btn wl-btn-ghost wl-btn-sm wl-nowrap" onClick={() => onOpenExplore()}>
                {t.enterExploreLobby}
              </button>
            </div>
            <div className="wl-material-grid">
              {sortedExplorations.slice(0, 3).map((topic) => (
                <article
                  key={topic.id}
                  className="wl-material-card"
                  style={{ padding: '18px 20px' }}
                  onClick={() => onOpenExplore(topic.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {topic.pinned && <span className="wl-tag accent">置顶</span>}
                    <span className="wl-tag accent">{topic.mode === 'roadmap' ? '系统路线' : '概念漫游'}</span>
                    {topic.domain && <span className="wl-tag">{topic.domain}</span>}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>{topic.title}</div>
                  <div style={{ fontSize: '0.88rem', color: 'var(--ink-2)' }}>
                    {topic.overview?.slice(0, 68) || topic.initialGoal}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {/* Saved Mental Models Preview */}
        {db.mentalModels.length > 0 && (
          <>
            <div className="wl-section-head">
              <h2>
                <Sparkles size={17} color="var(--ok)" />
                <span>思维模型库</span>
                <span className="wl-section-count">{db.mentalModels.length}</span>
              </h2>
              <button className="wl-btn wl-btn-ghost wl-btn-sm wl-nowrap" onClick={() => onOpenModels('models')}>
                {t.viewAll}
              </button>
            </div>
            <div className="wl-material-grid">
              {db.mentalModels.slice(0, 3).map((model) => (
                <div
                  key={model.id}
                  className="wl-material-card"
                  style={{ padding: 16 }}
                  onClick={() => onOpenModels('models')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span className="wl-tag ok">{model.subject}</span>
                    <span className="wl-tag">
                      {model.kind === 'question'
                        ? '书桌原题'
                        : model.kind === 'explore-stage' || model.kind === 'explore-lesson'
                          ? '探索课程'
                          : '思维图解'}
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{model.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>{model.summary}</div>
                </div>
              ))}
            </div>
          </>
        )}
          </>
        )}
      </div>
    </div>
  );
};
