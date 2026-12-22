import React, { useRef } from 'react';
import { Highlighter, MessageSquarePlus, Volume2, X } from './ShuQianIcons';
import { useAnimatedPresence } from './useAnimatedPresence';
import { getDict } from '../core/i18n/translations';
import { isMobileNative } from '../core/platform';
import { AppLanguage } from '../core/types';

export interface SelectionMenuState {
  text: string;
  speakText?: string;
  speakKana?: string;
  isForeign?: boolean;
  x: number;
  y: number;
  bottom?: number;
  source: 'question' | 'turn';
  sourceId?: string;
}

export type SelectionDockPlacement = 'floating-above' | 'floating-below' | 'dock-bottom' | 'dock-top';

/**
 * Resolves where the text-selection action toolbar should appear.
 * On touch/mobile devices, anchors cleanly away from Android/iOS native copy/select-all menus.
 */
export function resolveSelectionDockPlacement(params: {
  isMobileDock: boolean;
  y: number;
  bottom?: number;
  viewportHeight: number;
}): SelectionDockPlacement {
  if (params.isMobileDock) {
    return (params.bottom ?? params.y) > params.viewportHeight - 185 ? 'dock-top' : 'dock-bottom';
  }
  return params.y < 126 ? 'floating-below' : 'floating-above';
}

interface SelectionToolbarProps {
  selection: SelectionMenuState | null;
  language?: AppLanguage;
  onAskSide: (sel: SelectionMenuState) => void;
  onHighlight: (sel: SelectionMenuState) => void;
  onSpeak?: (sel: SelectionMenuState) => void;
  onDismiss?: () => void;
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  selection,
  language,
  onAskSide,
  onHighlight,
  onSpeak,
  onDismiss,
}) => {
  const presence = useAnimatedPresence(Boolean(selection), '--motion-popover-ms', 200);
  const lastSelRef = useRef<SelectionMenuState | null>(selection);
  if (selection) {
    lastSelRef.current = selection;
  }
  const activeSel = selection || lastSelRef.current;

  if (!presence.mounted || !activeSel) return null;

  const lang = language || (document.documentElement.lang as AppLanguage) || 'zh-CN';
  const t = getDict(lang);
  const isCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const isMobileDock = isMobileNative() || window.innerWidth <= 768 || isCoarsePointer;
  const placement = resolveSelectionDockPlacement({
    isMobileDock,
    y: activeSel.y,
    bottom: activeSel.bottom,
    viewportHeight: window.innerHeight,
  });

  const handleDismiss = () => {
    if (onDismiss) {
      onDismiss();
    } else {
      window.getSelection()?.removeAllRanges();
    }
  };

  if (isMobileDock) {
    const compactQuote =
      activeSel.text.length > 14 ? `${activeSel.text.slice(0, 14)}…` : activeSel.text;
    return (
      <div
        className={`wl-selection-toolbar is-mobile-dock ${placement === 'dock-top' ? 'dock-top' : 'dock-bottom'}`}
        data-motion-state={presence.state}
        role="toolbar"
        aria-label="划词操作栏"
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <span className="wl-sel-quote" title={activeSel.text}>
          “{compactQuote}”
        </span>
        <div className="wl-sel-actions">
          <button type="button" className="wl-sel-btn primary" onClick={() => onAskSide(activeSel)}>
            <MessageSquarePlus size={14} />
            <span>{t.sideAsk}</span>
          </button>
          {onSpeak && activeSel.isForeign && (
            <button
              type="button"
              className="wl-sel-btn"
              onClick={() => onSpeak(activeSel)}
              title="朗读所选外语词句（自动剥离重复假名）"
            >
              <Volume2 size={14} />
              <span>朗读</span>
            </button>
          )}
          <button type="button" className="wl-sel-btn" onClick={() => onHighlight(activeSel)}>
            <Highlighter size={14} />
            <span>{t.highlightYellow}</span>
          </button>
          <button
            type="button"
            className="wl-sel-close"
            onClick={handleDismiss}
            aria-label="关闭划词操作栏"
            title="关闭"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  const halfPad = Math.min(148, Math.max(96, Math.round(window.innerWidth * 0.28)));
  const clampedX = Math.max(halfPad, Math.min(window.innerWidth - halfPad, activeSel.x));
  const showBelow = placement === 'floating-below';
  const clampedY = showBelow
    ? Math.min(window.innerHeight - 64, activeSel.y + 34)
    : Math.max(66, Math.min(window.innerHeight - 108, activeSel.y - 12));

  return (
    <div
      className={`wl-selection-toolbar ${showBelow ? 'is-below' : ''}`}
      data-motion-state={presence.state}
      style={{ left: clampedX, top: clampedY }}
      onMouseDown={(e) => e.preventDefault()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <button type="button" className="wl-sel-btn primary" onClick={() => onAskSide(activeSel)}>
        <MessageSquarePlus size={14} />
        <span>{t.sideAsk}</span>
      </button>
      {onSpeak && activeSel.isForeign && (
        <button type="button" className="wl-sel-btn" onClick={() => onSpeak(activeSel)} title="朗读所选外语词句（自动剥离重复假名）">
          <Volume2 size={14} />
          <span>朗读</span>
        </button>
      )}
      <button type="button" className="wl-sel-btn" onClick={() => onHighlight(activeSel)}>
        <Highlighter size={14} />
        <span>{t.highlightYellow}</span>
      </button>
    </div>
  );
};
