import React, { useEffect, useRef, useState } from 'react';

interface SmoothCollapseProps {
  open: boolean;
  className?: string;
  innerClassName?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Smoothly animates expand/collapse via CSS grid-template-rows (0fr <-> 1fr) + opacity fade.
 */
export const SmoothCollapse: React.FC<SmoothCollapseProps> = ({
  open,
  className,
  innerClassName,
  style,
  children,
}) => (
  <div
    className={`wl-smooth-collapse ${open ? 'is-open' : ''}${className ? ` ${className}` : ''}`}
    aria-hidden={!open}
    style={style}
  >
    <div className={`wl-smooth-collapse-inner${innerClassName ? ` ${innerClassName}` : ''}`}>
      {children}
    </div>
  </div>
);

interface SmoothAccordionProps {
  defaultOpen?: boolean;
  forceOpen?: boolean;
  variant?: 'card' | 'inline';
  className?: string;
  summary: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Animated accordion replacing native `<details>` so both opening and closing ease smoothly.
 */
export const SmoothAccordion: React.FC<SmoothAccordionProps> = ({
  defaultOpen = false,
  forceOpen = false,
  variant = 'card',
  className,
  summary,
  hint,
  children,
}) => {
  const [open, setOpen] = useState(Boolean(defaultOpen || forceOpen));
  const prevForceRef = useRef(Boolean(forceOpen));

  useEffect(() => {
    if (forceOpen && !prevForceRef.current) {
      setOpen(true);
    }
    prevForceRef.current = Boolean(forceOpen);
  }, [forceOpen]);

  const isInline = variant === 'inline';
  const rootClass = isInline
    ? `wl-inline-details-4a ${open ? 'is-open' : ''}${className ? ` ${className}` : ''}`
    : `wl-card wl-collapse-card ${open ? 'is-open' : ''}${className ? ` ${className}` : ''}`;

  return (
    <div className={rootClass} data-open={open ? '1' : '0'}>
      <button
        type="button"
        className={isInline ? 'wl-inline-summary-4a' : 'wl-collapse-summary'}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {isInline ? (
          <span>{summary}</span>
        ) : (
          <>
            {summary}
            {hint ? <span className="wl-collapse-hint">{hint}</span> : null}
          </>
        )}
      </button>
      <SmoothCollapse open={open}>
        <div className={isInline ? 'wl-inline-body-4a' : 'wl-collapse-body'}>
          {children}
        </div>
      </SmoothCollapse>
    </div>
  );
};
