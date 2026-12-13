import React, { useState } from 'react';
import { Check, CheckCircle2, Lock, MessageSquarePlus, Send, X } from './ShuQianIcons';
import type { ConcreteSpeechLang } from '../core/speech/tts';
import type { CheckBlock } from '../core/types';
import { MathInline, MathMarkdown } from './RichBlock';
import { SmoothCollapse } from './SmoothCollapse';

const CONFIDENCE_OPTIONS = [
  { id: 'guess', label: '蒙的' },
  { id: 'fuzzy', label: '有点模糊' },
  { id: 'sure', label: '很有把握' },
] as const;

const QUICK_THOUGHT_CHIPS = ['为什么不选另一个？', '这步逻辑还没太转过来'] as const;

type ConfidenceId = (typeof CONFIDENCE_OPTIONS)[number]['id'];

interface TurnCheckGroupProps {
  turnId: string;
  checks: CheckBlock[];
  /** True when the learner has already replied to this turn -> permanently locks options */
  isAnswered: boolean;
  /** The subsequent user message text so we can highlight previously selected option(s) */
  answeredUserText?: string;
  disabled?: boolean;
  contextLang?: ConcreteSpeechLang;
  compact?: boolean;
  onSubmitAnswers?: (formattedReply: string) => void;
}

function optionWasChosen(opt: string, userText?: string): boolean {
  if (!userText) return false;
  const cleanOpt = opt.trim();
  if (!cleanOpt) return false;
  return userText.includes(cleanOpt);
}

/**
 * Renders 1 or multiple `check` questions inside an AI turn with:
 * - Click-to-select (never fires accidentally on mis-tap!)
 * - Multi-question staging in one turn (e.g., 2 co-plan questions submitted together!)
 * - Optional 1-click Confidence Rail (inspired by LearnHarness)
 * - Permanent read-only lock once answered
 */
export const TurnCheckGroup: React.FC<TurnCheckGroupProps> = ({
  turnId,
  checks,
  isAnswered,
  answeredUserText,
  disabled = false,
  contextLang,
  compact = false,
  onSubmitAnswers,
}) => {
  const [selectedMap, setSelectedMap] = useState<Record<number, string[]>>({});
  const [confidence, setConfidence] = useState<ConfidenceId | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [thoughtNote, setThoughtNote] = useState('');

  const selectedCount = checks.reduce(
    (acc, _c, idx) => ((selectedMap[idx]?.length || 0) > 0 ? acc + 1 : acc),
    0
  );
  const hasThought = Boolean(thoughtNote.trim());
  const canSubmit = !isAnswered && !disabled && Boolean(onSubmitAnswers) && (selectedCount > 0 || hasThought);

  const handleToggleOption = (qIdx: number, opt: string, isMulti?: boolean) => {
    if (isAnswered || disabled || !onSubmitAnswers) return;
    setSelectedMap((prev) => {
      const cur = prev[qIdx] || [];
      if (isMulti) {
        const next = cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt];
        return { ...prev, [qIdx]: next };
      }
      return {
        ...prev,
        [qIdx]: cur.includes(opt) ? [] : [opt],
      };
    });
  };

  const handleConfirm = () => {
    if (!canSubmit || !onSubmitAnswers) return;
    const parts: string[] = [];
    if (checks.length === 1) {
      const chosen = selectedMap[0] || [];
      if (chosen.length > 0) parts.push(chosen.join('、'));
    } else {
      checks.forEach((chk, idx) => {
        const chosen = selectedMap[idx] || [];
        if (chosen.length > 0) {
          const shortQ = chk.prompt.replace(/\s+/g, ' ').slice(0, 26);
          parts.push(`${idx + 1}. ${shortQ}${chk.prompt.length > 26 ? '…' : ''} → ${chosen.join('、')}`);
        }
      });
    }
    const confLabel = confidence ? CONFIDENCE_OPTIONS.find((c) => c.id === confidence)?.label : null;
    const cleanNote = thoughtNote.trim();
    if (!parts.length && !cleanNote) return;

    const suffix = parts.length && confLabel ? `（把握度：${confLabel}）` : '';
    const choiceLine = parts.length ? `${parts.join('\n')}${suffix}` : '';
    const noteLine = cleanNote ? `${choiceLine ? '\n' : ''}补充想法/疑问：${cleanNote}` : '';
    onSubmitAnswers(`${choiceLine}${noteLine}`);
  };

  const singleCheckChoice = checks.length === 1 ? (selectedMap[0] || []) : [];
  const isCloseBranchOption =
    compact &&
    singleCheckChoice.length === 1 &&
    (singleCheckChoice[0].includes('合上') || singleCheckChoice[0].includes('回主线'));

  return (
    <div
      className={`wl-check-group ${compact ? 'is-compact' : ''} ${isAnswered ? 'is-locked' : ''}`}
      data-turn-checks={turnId}
      data-unanswered-check={!isAnswered ? '1' : undefined}
    >
      {checks.map((block, qIdx) => (
        <section key={qIdx} className={`wl-check-card ${isAnswered ? 'is-answered' : ''}`}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 }}>
              <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                <MathMarkdown content={block.prompt} foreignLang={contextLang} />
              </div>
              {block.multi && (
                <span className="wl-tag accent" style={{ fontSize: '0.72rem', flexShrink: 0 }}>
                  可多选
                </span>
              )}
            </div>
            {isAnswered && (
              <span className="wl-tag ok wl-check-locked-badge" title="本轮选择已提交并锁定，防止误触">
                <Lock size={11} />
                <span>已作答</span>
              </span>
            )}
          </div>

          <div className="wl-check-options">
            {block.options.map((opt, oIdx) => {
              const chosen = isAnswered
                ? optionWasChosen(opt, answeredUserText)
                : (selectedMap[qIdx] || []).includes(opt);
              return (
                <button
                  key={oIdx}
                  type="button"
                  className={`wl-check-pill ${block.multi ? 'is-multi' : ''} ${chosen ? 'is-selected' : ''} ${isAnswered ? 'is-locked' : ''}`}
                  disabled={isAnswered || disabled || !onSubmitAnswers}
                  aria-pressed={chosen}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleOption(qIdx, opt, block.multi);
                  }}
                >
                  {block.multi ? (
                    <span
                      className={`wl-multi-box ${chosen ? 'checked' : ''}`}
                      aria-hidden="true"
                    >
                      {chosen && <Check size={11} />}
                    </span>
                  ) : (
                    chosen && <Check size={13} style={{ flexShrink: 0 }} />
                  )}
                  <MathInline text={opt} foreignLang={contextLang} />
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {!isAnswered && onSubmitAnswers && (
        compact ? (
          <div className="wl-check-confirm-wrap is-compact">
            <div className="wl-check-confirm-bar is-compact">
              <span className="wl-check-compact-hint">
                {selectedCount > 0 ? `已选 ${singleCheckChoice.length || selectedCount} 项` : '点选后确认，防止误触'}
              </span>
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-xs"
                disabled={!canSubmit}
                onClick={(e) => {
                  e.stopPropagation();
                  handleConfirm();
                }}
              >
                {checks.length > 1 ? <CheckCircle2 size={13} /> : <Send size={12} />}
                <span>
                  {checks.length > 1
                    ? `确认提交 (${selectedCount}/${checks.length})`
                    : isCloseBranchOption
                      ? '确认并标记已懂'
                      : '确认发送'}
                </span>
              </button>
            </div>
          </div>
        ) : (
        <div className="wl-check-confirm-wrap">
          <SmoothCollapse open={noteOpen}>
            <div className="wl-check-note-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-2)' }}>
                  附一句你的想法、猜想或疑问（AI 会优先回应你的疑问）
                </span>
                <button
                  type="button"
                  className="wl-win-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={() => {
                    setNoteOpen(false);
                    setThoughtNote('');
                  }}
                  title="收起并清空附言"
                >
                  <X size={13} />
                </button>
              </div>
              <textarea
                className="wl-textarea"
                rows={2}
                disabled={disabled}
                style={{ padding: '8px 11px', fontSize: '0.88rem', lineHeight: 1.55 }}
                placeholder="例如：我觉得选 A，但不太确定和 B 的区别在哪里…（Ctrl+Enter 直接提交）"
                value={thoughtNote}
                onChange={(e) => setThoughtNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing && canSubmit) {
                    e.preventDefault();
                    handleConfirm();
                  }
                }}
              />
              <div className="wl-note-chip-row">
                {QUICK_THOUGHT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={disabled}
                    className="wl-note-chip"
                    onClick={() => setThoughtNote((prev) => (prev.trim() ? `${prev.trim()}；${chip}` : chip))}
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>
          </SmoothCollapse>

          <div className="wl-check-confirm-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: '1 1 auto' }}>
              <div className="wl-confidence-rail" role="group" aria-label="把握度（选填）">
                <span className="wl-confidence-label">把握度（选填）：</span>
                {CONFIDENCE_OPTIONS.map((item) => {
                  const active = confidence === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      className={`wl-confidence-chip ${active ? 'active' : ''}`}
                      onClick={() => setConfidence((prev) => (prev === item.id ? null : item.id))}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={disabled}
                className={`wl-confidence-chip wl-check-note-toggle ${noteOpen || hasThought ? 'active' : ''}`}
                onClick={() => setNoteOpen((v) => !v)}
                title="作答的同时顺手写一句想法或疑问"
              >
                <MessageSquarePlus size={13} />
                <span>{hasThought ? '已附想法/疑问' : noteOpen ? '收起附言' : '附一句想法或疑问'}</span>
              </button>
            </div>

            <button
              type="button"
              className="wl-btn wl-btn-primary wl-btn-sm"
              disabled={!canSubmit}
              onClick={handleConfirm}
            >
              {checks.length > 1 ? <CheckCircle2 size={14} /> : <Send size={13} />}
              <span>
                {checks.length > 1
                  ? `确认提交选择 (${selectedCount}/${checks.length})`
                  : selectedCount > 0
                    ? hasThought
                      ? '提交选择与疑问'
                      : '确认提交选择'
                    : hasThought
                      ? '直接提交疑问'
                      : '请先点选上方选项'}
              </span>
            </button>
          </div>
        </div>
        )
      )}
    </div>
  );
};
