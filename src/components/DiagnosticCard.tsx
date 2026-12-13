import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Compass, HelpCircle, Sparkles, Zap } from './ShuQianIcons';
import { ConceptKnowledgeState, DiagnosticLevel, DiagnosticResult, QuestionItem } from '../core/types';
import { MathInline } from './RichBlock';

interface DiagnosticCardProps {
  question: QuestionItem;
  confusedQuote?: string;
  onComplete: (result: DiagnosticResult) => void;
}

const MODES: {
  id: Extract<DiagnosticLevel, 'guided_probe' | 'quick_solve'>;
  badge: string;
  title: string;
  desc: string;
  bullets: string[];
  icon: React.ReactNode;
}[] = [
  {
    id: 'guided_probe',
    badge: '推荐 · 零压力',
    title: 'AI 引导摸底 · 一步步弄透',
    desc: '不必自己先绞尽脑汁想「到底哪里不会」——由舒芊先拆题干，再用 1~2 道轻量点选小题精准定位你的知识断层。',
    bullets: ['会的直接跳过不啰嗦', '只针对真卡点画图补漏', '顺着把原题彻底走通'],
    icon: <Compass size={18} color="var(--accent)" />,
  },
  {
    id: 'quick_solve',
    badge: '期末 / 考前突击',
    title: '期末速通 · 直接学解题套路',
    desc: '跳过摸底与深层原理推导，面向只想快速会做这类题型的场景，直接给出可套用的拿分模板。',
    bullets: ['题型识别信号一眼看穿', '固定 2~3 步标准套路与带入', '点破 1 个高频易错坑即可练手'],
    icon: <Zap size={18} color="var(--accent)" />,
  },
];

export const DiagnosticCard: React.FC<DiagnosticCardProps> = ({
  question,
  confusedQuote,
  onComplete,
}) => {
  const [level, setLevel] = useState<'guided_probe' | 'quick_solve'>('guided_probe');
  const [noteOpen, setNoteOpen] = useState(Boolean(confusedQuote));
  const [stuckNote, setStuckNote] = useState('');

  const handleSubmit = (chosenLevel: 'guided_probe' | 'quick_solve' = level) => {
    const conceptStates: Record<string, ConceptKnowledgeState> = {};
    for (const p of question.prerequisites) {
      conceptStates[p.id] = 'fuzzy';
    }

    onComplete({
      completed: true,
      level: chosenLevel,
      conceptStates,
      unfamiliarConceptIds: [],
      stuckNote: stuckNote.trim() || undefined,
      confusedQuote: confusedQuote?.trim() || undefined,
      completedAt: Date.now(),
    });
  };

  return (
    <div className="wl-diag-card">
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
          <Compass size={20} color="var(--accent)" />
          <strong style={{ fontSize: '1.12rem' }}>选择这道题的学习方式</strong>
        </div>
        <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--ink-2)', lineHeight: 1.6 }}>
          不需要自己先分析哪里不会——想真正弄懂可选左侧由 AI 一步步点选摸底，考前赶时间想直接会做题型可选右侧速通。
        </p>
      </div>

      {/* Crisp 2-Mode Choice */}
      <div className="wl-level-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        {MODES.map((item) => {
          const selected = level === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`wl-level-option ${selected ? 'selected' : ''}`}
              style={{ gap: 8, padding: '16px 18px' }}
              onClick={() => setLevel(item.id)}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, width: '100%', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.93rem', whiteSpace: 'nowrap' }}>
                  {item.icon}
                  <span>{item.title}</span>
                </div>
                <span className={`wl-tag ${selected ? 'accent' : ''}`} style={{ fontSize: '0.7rem', padding: '1px 7px', flexShrink: 0 }}>
                  {item.badge}
                </span>
              </div>
              <span style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.55 }}>{item.desc}</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                {item.bullets.map((b) => (
                  <span
                    key={b}
                    style={{
                      fontSize: '0.76rem',
                      color: 'var(--ink-2)',
                      background: 'var(--card-bg-sub)',
                      border: '1px solid var(--rule-soft)',
                      padding: '2px 8px',
                      borderRadius: 6,
                    }}
                  >
                    · {b}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Preview of detected prerequisites (pure lightweight info, zero forced tagging!) */}
      {question.prerequisites.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--ink-2)' }}>
          <span style={{ fontWeight: 600 }}>本题涉及要点：</span>
          {question.prerequisites.map((p) => (
            <span key={p.id} className="wl-tag" style={{ fontSize: '0.78rem' }}>
              <MathInline text={p.name} />
            </span>
          ))}
        </div>
      )}

      {/* Folded optional note (zero cognitive burden when left closed!) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-xs"
            style={{ padding: '4px 10px', fontSize: '0.83rem', color: 'var(--ink-2)' }}
            onClick={() => setNoteOpen((v) => !v)}
          >
            {noteOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            <span>{noteOpen ? '收起补充说明' : '已有明确卡点？顺手附一句备注（完全选填）'}</span>
          </button>
          <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <HelpCircle size={13} /> 也可以直接鼠标划选左侧原题文字
          </span>
        </div>

        {confusedQuote && (
          <div className="wl-branch-quote">
            已标记原题疑问片段：「{confusedQuote}」
          </div>
        )}

        {noteOpen && (
          <textarea
            className="wl-textarea"
            rows={3}
            style={{ minHeight: 78, fontSize: '0.9rem', lineHeight: 1.65 }}
            placeholder="有具体没读懂的地方再写，没有直接留空点下方按钮即可（Ctrl+Enter 快速开始）..."
            value={stuckNote}
            onChange={(e) => setStuckNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="wl-btn wl-btn-primary" onClick={() => handleSubmit(level)}>
          {level === 'quick_solve' ? <Zap size={15} /> : <Sparkles size={15} />}
          <span>{level === 'quick_solve' ? '直接学这套题解法（期末速通）' : '开始 AI 引导摸底'}</span>
        </button>
      </div>
    </div>
  );
};
