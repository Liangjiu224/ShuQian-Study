import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X } from './ShuQianIcons';
import { useBackLayer } from '../core/navigation/back-stack';

export interface AutoGrowFieldProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  minRows?: number;
  maxDesktopPx?: number;
  maxMobilePx?: number;
  isCode?: boolean;
  enableExpandModal?: boolean;
  modalTitle?: string;
  submitOnEnter?: boolean;
  submitOnCtrlEnter?: boolean;
  onSubmit?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Shared auto-growing, internally scrollable input field with optional full-screen/modal
 * large-text editor (2A). Replaces cramped single-line `<input>` & fixed `<textarea>` fields
 * across Explore preferences, diagnostics, VerifyModal, UploadModal, MemoryStudio, and PlanGraph.
 */
export const AutoGrowField: React.FC<AutoGrowFieldProps> = ({
  id,
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled = false,
  minRows = 1,
  maxDesktopPx,
  maxMobilePx,
  isCode = false,
  enableExpandModal = true,
  modalTitle = '大字多行编辑窗口',
  submitOnEnter = false,
  submitOnCtrlEnter = false,
  onSubmit,
  className,
  style,
}) => {
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const modalTaRef = useRef<HTMLTextAreaElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const [isMultiLine, setIsMultiLine] = useState(false);

  const resizeField = () => {
    const el = taRef.current;
    if (!el) return;
    const isNarrow = typeof window !== 'undefined' && window.innerWidth <= 720;
    const defaultMax = isCode ? (isNarrow ? 180 : 240) : isNarrow ? 120 : 170;
    const cap = isNarrow ? (maxMobilePx ?? defaultMax) : (maxDesktopPx ?? defaultMax);
    el.style.height = 'auto';
    const natural = el.scrollHeight;
    const nextH = Math.min(natural, cap);
    el.style.height = `${nextH}px`;
    const isOver = natural > cap;
    el.style.overflowY = isOver ? 'auto' : 'hidden';
    setOverflowing(isOver);
    setIsMultiLine(natural > (minRows <= 1 ? 46 : minRows * 26 + 18));
  };

  useLayoutEffect(() => {
    resizeField();
  }, [value, minRows, isCode]);

  useEffect(() => {
    const onResize = () => resizeField();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [minRows, isCode]);

  useBackLayer(expanded, () => setExpanded(false), 40);

  useEffect(() => {
    if (!expanded) return;
    const timer = window.setTimeout(() => modalTaRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [expanded]);

  const showExpand =
    enableExpandModal && (overflowing || isMultiLine || value.includes('\n') || value.length >= 28);

  return (
    <>
      <div className={['wl-autogrow-field', showExpand ? 'has-expand' : '', className].filter(Boolean).join(' ')}>
        <textarea
          ref={taRef}
          id={id}
          rows={minRows}
          disabled={disabled}
          aria-label={ariaLabel || placeholder}
          placeholder={placeholder}
          value={value}
          style={style}
          className={[
            'wl-textarea',
            'wl-autogrow-ta',
            minRows === 1 ? 'is-compact-start' : '',
            isCode ? 'wl-code-textarea' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !onSubmit) return;
            if (submitOnEnter && e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSubmit();
            } else if (submitOnCtrlEnter && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              onSubmit();
            }
          }}
        />
        {showExpand && (
          <button
            type="button"
            className="wl-autogrow-expand-btn"
            disabled={disabled}
            aria-label="放大编辑内容"
            title="展开大字编辑浮窗"
            onClick={() => setExpanded(true)}
          >
            <Maximize2 size={13} />
          </button>
        )}
      </div>

      {expanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="wl-modal-backdrop wl-composer-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={modalTitle}
            onClick={(e) => {
              if (e.target === e.currentTarget) setExpanded(false);
            }}
          >
            <div className="wl-modal wl-card wl-composer-modal" onClick={(e) => e.stopPropagation()}>
              <header className="wl-modal-header">
                <strong style={{ fontSize: '0.98rem' }}>{modalTitle}</strong>
                <button
                  type="button"
                  className="wl-win-btn"
                  aria-label="收起编辑窗"
                  onClick={() => setExpanded(false)}
                >
                  <X size={16} />
                </button>
              </header>
              <div className="wl-modal-body wl-composer-modal-body" style={{ paddingTop: 10 }}>
                <textarea
                  ref={modalTaRef}
                  className={`wl-textarea wl-composer-modal-ta ${isCode ? 'wl-code-textarea' : ''}`}
                  value={value}
                  disabled={disabled}
                  placeholder={placeholder}
                  onChange={(e) => onChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing && onSubmit) {
                      e.preventDefault();
                      setExpanded(false);
                      onSubmit();
                    }
                  }}
                />
                <footer className="wl-composer-modal-footer">
                  <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
                    已输入 {value.length} 字 · 支持系统返回手势或点完成关闭
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="wl-btn wl-btn-soft wl-btn-sm"
                      onClick={() => setExpanded(false)}
                    >
                      完成
                    </button>
                    {onSubmit && value.trim() && (
                      <button
                        type="button"
                        className="wl-btn wl-btn-primary wl-btn-sm"
                        disabled={disabled}
                        onClick={() => {
                          setExpanded(false);
                          onSubmit();
                        }}
                      >
                        提交
                      </button>
                    )}
                  </div>
                </footer>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
