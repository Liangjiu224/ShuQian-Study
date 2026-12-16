import React, { useState } from 'react';
import { Brain, ChevronDown, ChevronUp } from './ShuQianIcons';
import type { MemoryCategory, MemoryRecallSummary } from '../core/types';

interface MemoryRecallPillProps {
  recall?: MemoryRecallSummary;
}

const CAT_LABEL: Record<MemoryCategory, string> = {
  mastered: '已稳固',
  weak: '易错点',
  habit: '偏好',
};

export const MemoryRecallPill: React.FC<MemoryRecallPillProps> = ({ recall }) => {
  const [expanded, setExpanded] = useState(false);

  if (!recall || recall.count <= 0) return null;

  return (
    <div className="wl-memory-recall-wrap">
      <button
        type="button"
        className="wl-memory-recall-pill"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        title="点击查看本次结合的学习记忆明细"
      >
        <Brain size={12} />
        <span className="wl-memory-recall-text">{recall.label}</span>
        {recall.concepts.length > 0 && (
          <span className="wl-memory-recall-caret" aria-hidden="true">
            {expanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </span>
        )}
      </button>
      {expanded && recall.concepts.length > 0 && (
        <div className="wl-memory-recall-detail" role="region" aria-label="已结合的学习记忆">
          {recall.concepts.map((item, idx) => (
            <span key={`${item.concept}-${idx}`} className={`wl-memory-recall-chip is-${item.category}`}>
              <span className="wl-memory-recall-cat">{CAT_LABEL[item.category]}</span>
              <span>{item.concept}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
