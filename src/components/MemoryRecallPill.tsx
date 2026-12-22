import React, { useState } from 'react';
import { Brain, ChevronDown, ChevronUp, RotateCcw, Sparkles } from './ShuQianIcons';
import { MemoryUndoToast } from './MemoryUndoToast';
import { useAnimatedPresence } from './useAnimatedPresence';
import { normalizeConceptKey } from '../core/pedagogy/memory';
import { MemoryDemoteUndoSnapshot, useStore } from '../core/store/store';
import type { MemoryCategory, MemoryRecallSummary } from '../core/types';

interface MemoryRecallPillProps {
  recall?: MemoryRecallSummary;
  onReExplainConcept?: (concept: string) => void;
  reExplainDisabled?: boolean;
}

const CAT_LABEL: Record<MemoryCategory, string> = {
  mastered: '已稳固',
  weak: '需巩固',
  habit: '偏好',
};

export const MemoryRecallPill: React.FC<MemoryRecallPillProps> = ({
  recall,
  onReExplainConcept,
  reExplainDisabled = false,
}) => {
  const { db, markMemoryNotMastered, undoMarkMemoryNotMastered } = useStore();
  const [expanded, setExpanded] = useState(false);
  const [undoSnap, setUndoSnap] = useState<MemoryDemoteUndoSnapshot | null>(null);
  const detailOpen = Boolean(expanded && recall && recall.concepts.length > 0);
  const detailPresence = useAnimatedPresence(detailOpen, '--motion-popover-ms', 200);

  if (!recall || recall.count <= 0) return null;

  const memories = db.learnerMemories || [];

  const findLiveMemory = (item: MemoryRecallSummary['concepts'][number]) => {
    if (item.memoryId) {
      const byId = memories.find((m) => m.id === item.memoryId);
      if (byId) return byId;
    }
    const fullKey = item.subject ? normalizeConceptKey(item.subject, item.concept) : '';
    if (fullKey) {
      const byFull = memories.find((m) => normalizeConceptKey(m.subject, m.concept) === fullKey);
      if (byFull) return byFull;
    }
    const cKey = normalizeConceptKey('', item.concept);
    return memories.find((m) => normalizeConceptKey('', m.concept) === cKey);
  };

  return (
    <div className="wl-memory-recall-wrap">
      <button
        type="button"
        className="wl-memory-recall-pill"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        title="点击查看本次结合的学习记忆明细，可随时就地纠偏"
      >
        <Brain size={12} />
        <span className="wl-memory-recall-text">{recall.label}</span>
        {recall.concepts.length > 0 && (
          <span className="wl-memory-recall-caret" aria-hidden="true">
            {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </span>
        )}
      </button>
      {detailPresence.mounted && recall.concepts.length > 0 && (
        <div
          className="wl-memory-recall-detail"
          data-motion-state={detailPresence.state}
          role="region"
          aria-label="已结合的学习记忆"
        >
          {recall.concepts.map((item, idx) => {
            const liveMem = findLiveMemory(item);
            const liveCategory: MemoryCategory = liveMem?.category ?? item.category;
            return (
              <span key={`${item.memoryId || item.concept}-${idx}`} className={`wl-memory-recall-chip is-${liveCategory}`}>
                <span className="wl-memory-recall-cat">{CAT_LABEL[liveCategory]}</span>
                <span className="wl-memory-recall-name">{item.concept}</span>
                {liveCategory === 'mastered' && (
                  <button
                    type="button"
                    className="wl-recall-chip-action is-demote"
                    onClick={() => {
                      const snap = markMemoryNotMastered({
                        memoryId: liveMem?.id ?? item.memoryId,
                        concept: item.concept,
                        subject: liveMem?.subject ?? item.subject,
                      });
                      if (snap) setUndoSnap(snap);
                    }}
                    title="改标为还没掌握（加防覆盖锁并加入今日待温习）"
                  >
                    <RotateCcw size={11} />
                    <span>我还没掌握</span>
                  </button>
                )}
                {liveCategory !== 'habit' && onReExplainConcept && (
                  <button
                    type="button"
                    className="wl-recall-chip-action is-reexplain"
                    disabled={reExplainDisabled}
                    onClick={() => onReExplainConcept(item.concept)}
                    title={`请舒芊不要跳过，重新细讲「${item.concept}」`}
                  >
                    <Sparkles size={11} />
                    <span>重新细讲这块</span>
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
      <MemoryUndoToast
        snapshot={undoSnap}
        onUndo={(snap) => undoMarkMemoryNotMastered(snap)}
        onDismiss={() => setUndoSnap(null)}
      />
    </div>
  );
};
