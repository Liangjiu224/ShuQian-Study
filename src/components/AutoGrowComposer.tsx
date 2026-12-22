import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, Maximize2, Square, X } from './ShuQianIcons';
import { useBackLayer } from '../core/navigation/back-stack';

export interface AutoGrowComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  mobilePlaceholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  canSend?: boolean;
  streaming?: boolean;
  onStop?: () => void;
  stopTitle?: string;
  sendTitle?: string;
  compact?: boolean;
  enableExpandModal?: boolean;
  topSlot?: React.ReactNode;
  bottomLeftSlot?: React.ReactNode;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}

/**
 * Shared auto-growing composer textarea with scrollable overflow cap (A2) and
 * an optional expand-to-modal editor for long-form multi-line input on mobile & desktop.
 * Supports optional unified single-shell mode via `topSlot` + `bottomLeftSlot`.
 */
export const AutoGrowComposer: React.FC<AutoGrowComposerProps> = ({
  value,
  onChange,
  onSubmit,
  placeholder,
  mobilePlaceholder,
  ariaLabel,
  disabled,
  canSend,
  streaming,
  onStop,
  stopTitle = '停止生成',
  sendTitle = '发送',
  compact = false,
  enableExpandModal = false,
  topSlot,
  bottomLeftSlot,
  textareaRef,
}) => {
  const internalTaRef = useRef<HTMLTextAreaElement | null>(null);
  const taRef = textareaRef || internalTaRef;
  const modalTaRef = useRef<HTMLTextAreaElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const [isMultiLine, setIsMultiLine] = useState(false);
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 720
  );

  const resizeTextarea = () => {
    const el = taRef.current;
    if (!el) return;
    const narrow = typeof window !== 'undefined' && window.innerWidth <= 720;
    if (!value) {
      // Keep empty textarea strictly single-line even if placeholder text is long.
      el.style.height = '';
      el.style.overflowY = 'hidden';
      setOverflowing(false);
      setIsMultiLine(false);
      return;
    }
    const maxH = compact ? 96 : narrow ? 116 : 180;
    el.style.height = 'auto';
    const natural = el.scrollHeight;
    const nextH = Math.min(natural, maxH);
    el.style.height = `${nextH}px`;
    const isOverflow = natural > maxH;
    el.style.overflowY = isOverflow ? 'auto' : 'hidden';
    setOverflowing(isOverflow);
    setIsMultiLine(natural > (compact ? 42 : 54));
  };

  const resizeRef = useRef<() => void>(() => {});
  resizeRef.current = resizeTextarea;

  useLayoutEffect(() => {
    resizeTextarea();
  }, [value, compact, isNarrow]);

  useEffect(() => {
    const onResize = () => {
      setIsNarrow(window.innerWidth <= 720);
      resizeRef.current();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useBackLayer(expanded, () => setExpanded(false), 40);

  useEffect(() => {
    if (!expanded) return;
    const timer = window.setTimeout(() => {
      modalTaRef.current?.focus();
    }, 40);
    return () => {
      window.clearTimeout(timer);
    };
  }, [expanded]);

  const allowSend = canSend !== undefined ? canSend : Boolean(value.trim()) && !disabled;
  const showExpandBtn =
    enableExpandModal && (overflowing || isMultiLine || value.includes('\n') || value.length >= 36);
  const unified = Boolean(topSlot || bottomLeftSlot);
  const activePlaceholder = isNarrow && mobilePlaceholder ? mobilePlaceholder : placeholder;

  const actionCircle = streaming ? (
    <button
      type="button"
      className="wl-send-circle stop"
      style={compact ? { width: 30, height: 30 } : undefined}
      aria-label={stopTitle}
      title={stopTitle}
      onClick={onStop}
    >
      <Square size={compact ? 12 : 14} />
    </button>
  ) : (
    <button
      type="button"
      className="wl-send-circle"
      style={compact ? { width: 30, height: 30 } : undefined}
      aria-label={sendTitle}
      title={sendTitle}
      disabled={!allowSend}
      onClick={onSubmit}
    >
      <ArrowUp size={compact ? 14 : 17} />
    </button>
  );

  return (
    <>
      {unified ? (
        <div
          className={`wl-composer is-unified ${topSlot ? 'has-top' : ''} ${compact ? 'is-compact' : ''}`}
        >
          {topSlot && <div className="wl-composer-top">{topSlot}</div>}
          <div className="wl-composer-input-row">
            <textarea
              ref={taRef}
              rows={1}
              aria-label={ariaLabel || placeholder}
              placeholder={activePlaceholder}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!streaming && allowSend) onSubmit();
                }
              }}
            />
            {showExpandBtn && (
              <button
                type="button"
                className="wl-composer-expand-btn"
                aria-label="展开大输入框"
                title="展开大字多行编辑窗"
                onClick={() => setExpanded(true)}
              >
                <Maximize2 size={14} />
              </button>
            )}
          </div>
          <div className="wl-composer-toolbar">
            <div className="wl-composer-toolbar-left">{bottomLeftSlot}</div>
            <div className="wl-composer-toolbar-right">{actionCircle}</div>
          </div>
        </div>
      ) : (
        <div className={`wl-composer ${compact ? 'is-compact' : ''}`}>
          <textarea
            ref={taRef}
            rows={1}
            aria-label={ariaLabel || placeholder}
            placeholder={activePlaceholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!streaming && allowSend) onSubmit();
              }
            }}
          />
          {showExpandBtn && (
            <button
              type="button"
              className="wl-composer-expand-btn"
              aria-label="展开大输入框"
              title="展开大字多行编辑窗"
              onClick={() => setExpanded(true)}
            >
              <Maximize2 size={14} />
            </button>
          )}
          {actionCircle}
        </div>
      )}

      {expanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="wl-modal-backdrop wl-composer-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="展开编辑输入内容"
            onClick={(e) => {
              if (e.target === e.currentTarget) setExpanded(false);
            }}
          >
            <div className="wl-modal wl-composer-modal">
              <div className="wl-modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Maximize2 size={15} color="var(--accent)" />
                  <strong>长文输入编辑窗</strong>
                </div>
                <button
                  type="button"
                  className="wl-win-btn"
                  aria-label="收起编辑窗"
                  onClick={() => setExpanded(false)}
                >
                  <X size={17} />
                </button>
              </div>
              <div className="wl-modal-body wl-composer-modal-body">
                <textarea
                  ref={modalTaRef}
                  className="wl-composer-modal-ta"
                  placeholder={placeholder}
                  value={value}
                  onChange={(e) => onChange(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (!streaming && allowSend) {
                        setExpanded(false);
                        onSubmit();
                      }
                    }
                  }}
                />
                <div className="wl-composer-modal-footer">
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                    已输入 {value.length} 字 · 支持 Ctrl / Cmd + Enter 发送
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      onClick={() => setExpanded(false)}
                    >
                      收起
                    </button>
                    <button
                      type="button"
                      className="wl-btn wl-btn-primary wl-btn-sm"
                      disabled={Boolean(streaming) || !allowSend}
                      onClick={() => {
                        setExpanded(false);
                        onSubmit();
                      }}
                    >
                      <ArrowUp size={14} />
                      <span>立即发送</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
