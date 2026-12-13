import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface QuickHintsBarProps {
  hints: string[];
  disabled?: boolean;
  onSelect: (hint: string) => void;
}

export const QuickHintsBar: React.FC<QuickHintsBarProps> = ({ hints, disabled, onSelect }) => {
  const listRef = useRef<HTMLDivElement>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const syncOverflow = useCallback(() => {
    const el = listRef.current;
    if (!el) {
      setCanScrollRight(false);
      return;
    }
    setCanScrollRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 8);
  }, []);

  useEffect(() => {
    syncOverflow();
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', syncOverflow);
      return () => window.removeEventListener('resize', syncOverflow);
    }
    const ro = new ResizeObserver(() => syncOverflow());
    ro.observe(el);
    window.addEventListener('resize', syncOverflow);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncOverflow);
    };
  }, [hints, syncOverflow]);

  if (!hints.length) return null;

  return (
    <div className="wl-quick-hints-shell">
      <div
        key={hints.join('|')}
        ref={listRef}
        className="wl-quick-hints"
        onScroll={syncOverflow}
      >
        {hints.map((quick) => (
          <button
            key={quick}
            type="button"
            className="wl-check-pill wl-quick-hint-pill"
            disabled={disabled}
            onClick={() => onSelect(quick)}
          >
            <span className="wl-hint-spark" aria-hidden="true">
              ✦
            </span>
            <span>{quick}</span>
          </button>
        ))}
      </div>
      {canScrollRight && (
        <button
          type="button"
          className="wl-quick-hints-more"
          aria-label="查看更多延伸追问"
          title="向右滑动查看更多"
          onClick={() => listRef.current?.scrollBy({ left: 150, behavior: 'smooth' })}
        >
          <span aria-hidden="true">›</span>
        </button>
      )}
    </div>
  );
};
