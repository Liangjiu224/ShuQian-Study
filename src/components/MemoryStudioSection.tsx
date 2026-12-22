import React, { useMemo, useState } from 'react';
import { AutoGrowField } from './AutoGrowField';
import { MemoryUndoToast } from './MemoryUndoToast';
import { MathInline } from './RichBlock';
import { SpringPillBg } from './SpringPillBg';
import {
  ArrowUpRight,
  Brain,
  CheckCircle2,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from './ShuQianIcons';
import { MemoryDemoteUndoSnapshot, useStore } from '../core/store/store';
import type { LearnerMemoryItem, MemoryCategory } from '../core/types';

type MemoryFilter = 'all' | MemoryCategory;

export interface MemoryStudioSectionProps {
  embedded?: boolean;
  onOpenQuestion?: (materialId: string, questionId: string) => void;
  onOpenExplore?: (topicId: string, lessonId?: string) => void;
}

const CATEGORY_META: Record<MemoryCategory, { label: string; tagClass: string }> = {
  mastered: { label: '已稳固掌握', tagClass: 'ok' },
  weak: { label: '模糊 / 易错', tagClass: 'err' },
  habit: { label: '学习习惯', tagClass: 'accent' },
};

export const MemoryStudioSection: React.FC<MemoryStudioSectionProps> = ({
  embedded = false,
  onOpenQuestion,
  onOpenExplore,
}) => {
  const {
    db,
    updateSettings,
    upsertMemories,
    updateMemoryItem,
    markMemoryNotMastered,
    undoMarkMemoryNotMastered,
    deleteMemoryItem,
    clearMemories,
  } = useStore();
  const memories = db.learnerMemories || [];
  const enabled = db.settings.memory?.enabled !== false;

  const [filter, setFilter] = useState<MemoryFilter>('all');
  const [query, setQuery] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('weak');
  const [newSubject, setNewSubject] = useState('数学');
  const [newConcept, setNewConcept] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [undoSnap, setUndoSnap] = useState<MemoryDemoteUndoSnapshot | null>(null);

  const counts = useMemo(() => {
    let mastered = 0;
    let weak = 0;
    let habit = 0;
    for (const m of memories) {
      if (m.category === 'mastered') mastered++;
      else if (m.category === 'weak') weak++;
      else habit++;
    }
    return { all: memories.length, mastered, weak, habit };
  }, [memories]);

  const visibleMemories = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...memories]
      .filter((m) => (filter === 'all' ? true : m.category === filter))
      .filter((m) => {
        if (!q) return true;
        return `${m.subject} ${m.concept} ${m.detail}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [memories, filter, query]);

  const handleAddManual = () => {
    const concept = newConcept.trim();
    if (!concept) return;
    upsertMemories([
      {
        subject: newSubject.trim() || '综合',
        concept,
        detail: newDetail.trim() || concept,
        category: newCategory,
        confidence: newCategory === 'mastered' ? 5 : 2,
        source: 'manual',
      },
    ]);
    setNewConcept('');
    setNewDetail('');
  };

  const handleToggleCategory = (item: LearnerMemoryItem) => {
    if (item.category === 'habit') return;
    if (item.category === 'mastered') {
      const snap = markMemoryNotMastered({ memoryId: item.id });
      if (snap) setUndoSnap(snap);
      return;
    }
    updateMemoryItem(item.id, {
      category: 'mastered',
      confidence: 4,
      source: 'manual',
      manualLock: { category: 'mastered', lockedAt: Date.now() },
      nextMemoryReviewAt: undefined,
    });
  };

  return (
    <section
      id="wl-memory-studio"
      className="wl-card"
      style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 15 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Brain size={18} color="var(--accent)" />
          <strong style={{ fontSize: 16 }}>舒芊学习记忆库</strong>
          <span className="wl-tag ok">已记住 {memories.length} 条</span>
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--ink)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            style={{ accentColor: 'var(--accent)' }}
            checked={enabled}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                memory: { enabled: e.target.checked },
              }))
            }
          />
          <span>{enabled ? '已开启：静默记录 & 辅助日常教学' : '已关闭长期学习记忆'}</span>
        </label>
      </div>

      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>
        讲题时自动跳过已稳固基础、紧盯易错点并顺带巩固旧知，每条均支持直接跳回原题现场。
      </p>

      {/* Filter Tabs + Search */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div className="wl-seg-group" role="tablist" aria-label="学习记忆分类">
          {(
            [
              { id: 'all' as MemoryFilter, label: `全部 (${counts.all})` },
              { id: 'mastered' as MemoryFilter, label: `已稳固掌握 (${counts.mastered})` },
              { id: 'weak' as MemoryFilter, label: `模糊 / 易错 (${counts.weak})` },
              { id: 'habit' as MemoryFilter, label: `学习习惯 (${counts.habit})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              className={`wl-seg-btn ${filter === tab.id ? 'active' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              {filter === tab.id && <SpringPillBg layoutId="wl-seg-memory-filter" />}
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '0 1 260px', minWidth: 180 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={13}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)', pointerEvents: 'none' }}
            />
            <input
              className="wl-input"
              style={{ padding: '6px 10px 6px 29px', fontSize: 12.5 }}
              placeholder="检索知识点或习惯…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {memories.length > 0 && (
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              style={{ color: confirmClear ? 'var(--err)' : 'var(--ink-3)', flexShrink: 0 }}
              onClick={() => {
                if (confirmClear) {
                  clearMemories();
                  setConfirmClear(false);
                } else {
                  setConfirmClear(true);
                  window.setTimeout(() => setConfirmClear(false), 3500);
                }
              }}
            >
              {confirmClear ? '再点清空全部' : '清空记忆'}
            </button>
          )}
        </div>
      </div>

      {/* Quick Manual Add Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: '10px 12px',
          borderRadius: 12,
          background: 'var(--card-bg-sub)',
          border: '1px solid var(--rule-soft)',
        }}
      >
        <select
          className="wl-select"
          aria-label="记忆类型"
          style={{ width: 'auto', minWidth: 120, padding: '6px 10px', fontSize: 12.5 }}
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
        >
          <option value="weak">模糊 / 易错点</option>
          <option value="mastered">已稳固掌握</option>
          <option value="habit">学习习惯偏好</option>
        </select>
        <input
          className="wl-input"
          aria-label="所属学科"
          style={{ width: 92, padding: '6px 10px', fontSize: 12.5 }}
          placeholder="学科"
          value={newSubject}
          onChange={(e) => setNewSubject(e.target.value)}
        />
        <div style={{ flex: '1 1 160px', minWidth: 140 }}>
          <AutoGrowField
            minRows={1}
            submitOnEnter
            ariaLabel="知识点名称"
            modalTitle="编辑记忆知识点或习惯"
            style={{ fontSize: 12.5 }}
            placeholder="知识点或习惯（如：对数换底公式 / 喜欢先看生活类比）"
            value={newConcept}
            onChange={setNewConcept}
            onSubmit={handleAddManual}
          />
        </div>
        <div style={{ flex: '1.2 1 180px', minWidth: 150 }}>
          <AutoGrowField
            minRows={1}
            submitOnEnter
            ariaLabel="具体说明"
            modalTitle="编辑记忆补充细节"
            style={{ fontSize: 12.5 }}
            placeholder="补充细节（选填，如：能熟练消元，不用重复讲）"
            value={newDetail}
            onChange={setNewDetail}
            onSubmit={handleAddManual}
          />
        </div>
        <button
          type="button"
          className="wl-btn wl-btn-soft wl-btn-sm"
          disabled={!newConcept.trim()}
          onClick={handleAddManual}
        >
          <Plus size={13} />
          <span>手动记一条</span>
        </button>
      </div>

      {/* Stored Memory Items */}
      {visibleMemories.length === 0 ? (
        <div
          style={{
            padding: '18px 16px',
            borderRadius: 12,
            border: '1px dashed var(--rule-crisp)',
            textAlign: 'center',
            color: 'var(--ink-3)',
            fontSize: 13,
          }}
        >
          {memories.length === 0
            ? '舒芊还没有攒下长期学习记忆。正常做几道题、点几轮微课或划词追问后，这里会自动慢慢生长出你的专属知识底细档案。'
            : '当前筛选下没有匹配的记忆条目。'}
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            ...(embedded ? {} : { maxHeight: 340, overflowY: 'auto' as const, paddingRight: 2 }),
          }}
        >
          {visibleMemories.map((item) => {
            const meta = CATEGORY_META[item.category];
            const canJumpQuestion = Boolean(
              onOpenQuestion &&
                item.sourceMaterialId &&
                item.sourceQuestionId &&
                db.materials.some(
                  (m) =>
                    m.id === item.sourceMaterialId &&
                    m.questions.some((q) => q.id === item.sourceQuestionId)
                )
            );
            const canJumpExplore = Boolean(
              onOpenExplore &&
                item.sourceExploreTopicId &&
                db.explorations.some((ex) => ex.id === item.sourceExploreTopicId)
            );
            return (
              <div
                key={item.id}
                className="wl-memory-item"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 13px',
                  borderRadius: 11,
                  border: '1px solid var(--rule-soft)',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`wl-tag ${meta.tagClass}`} style={{ fontSize: '0.72rem' }}>
                      {meta.label}
                    </span>
                    <span className="wl-tag" style={{ fontSize: '0.72rem' }}>
                      {item.subject}
                    </span>
                    <strong style={{ fontSize: 13.5 }}>{item.concept}</strong>
                    {item.category === 'weak' && item.manualLock?.category === 'weak' && (
                      <span
                        className="wl-tag warn"
                        style={{ fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                        title="已开启防自动覆盖锁，仅在你显式通过抽查/复述或手动确认后才会升回已掌握"
                      >
                        <Lock size={10} />
                        <span>待巩固锁定</span>
                      </span>
                    )}
                    {item.hitCount > 1 && (
                      <span style={{ fontSize: 11.5, color: 'var(--ink-3)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Sparkles size={11} /> 实战强化 {item.hitCount} 次
                      </span>
                    )}
                    {item.sourceLabel && (
                      <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                        · 来源：{item.sourceLabel}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
                    <MathInline text={item.detail} />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  {canJumpQuestion && (
                    <button
                      type="button"
                      className="wl-btn wl-btn-soft wl-btn-xs"
                      style={{ fontSize: 11.5, padding: '3px 9px' }}
                      onClick={() => onOpenQuestion?.(item.sourceMaterialId!, item.sourceQuestionId!)}
                      title="跳回产生此记忆的原题"
                    >
                      <span>回到原题</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                  {!canJumpQuestion && canJumpExplore && (
                    <button
                      type="button"
                      className="wl-btn wl-btn-soft wl-btn-xs"
                      style={{ fontSize: 11.5, padding: '3px 9px' }}
                      onClick={() => onOpenExplore?.(item.sourceExploreTopicId!, item.sourceLessonId)}
                      title="跳回产生此记忆的探索课程"
                    >
                      <span>回到探索</span>
                      <ArrowUpRight size={12} />
                    </button>
                  )}
                  {item.category !== 'habit' && (
                    <button
                      type="button"
                      className={
                        item.category === 'mastered'
                          ? 'wl-btn wl-btn-not-mastered wl-btn-xs'
                          : 'wl-btn wl-btn-ghost wl-btn-xs'
                      }
                      onClick={() => handleToggleCategory(item)}
                      title={
                        item.category === 'mastered'
                          ? '改标为还没掌握：后续讲题将重新细讲，并立即加入今日待温习'
                          : '改标为已稳固掌握（下次跳过重复铺垫）'
                      }
                    >
                      {item.category === 'mastered' ? (
                        <RotateCcw size={12} />
                      ) : (
                        <CheckCircle2 size={12} color="var(--ok)" />
                      )}
                      <span>{item.category === 'mastered' ? '我还没掌握' : '标为已掌握'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="wl-win-btn"
                    title="删除此条记忆"
                    onClick={() => deleteMemoryItem(item.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <MemoryUndoToast
        snapshot={undoSnap}
        onUndo={(snap) => undoMarkMemoryNotMastered(snap)}
        onDismiss={() => setUndoSnap(null)}
      />
    </section>
  );
};
