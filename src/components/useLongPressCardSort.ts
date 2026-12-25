import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

export interface SortableCardIdentity {
  id: string;
  pinned?: boolean;
}

export interface CardPinSyncPatch {
  id: string;
  pinned: boolean;
}

export interface UseLongPressCardSortOptions<T extends SortableCardIdentity> {
  items: T[];
  disabled?: boolean;
  /** Called once on drop when the order changed; receives the new ordered visible IDs and optional pin adoption */
  onCommitOrder: (orderedVisibleIds: string[], pinSync?: CardPinSyncPatch) => void;
}

export interface SortableCardBindProps {
  ref: (el: HTMLElement | null) => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void;
  onClickCapture: (e: React.MouseEvent<HTMLElement>) => void;
  'data-sortable-card': '1';
  'data-drag-id': string;
  'data-pressing': '0' | '1';
  'data-dragging': '0' | '1';
}

function moveIdInOrder(order: string[], fromId: string, toId: string): string[] {
  const fromIdx = order.indexOf(fromId);
  const toIdx = order.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return order;
  const next = [...order];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

function findScrollHost(el: HTMLElement | null): HTMLElement | null {
  let cur: HTMLElement | null = el?.parentElement || null;
  while (cur) {
    const style = window.getComputedStyle(cur);
    if (/(auto|scroll)/.test(style.overflowY) && cur.scrollHeight > cur.clientHeight + 4) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

/**
 * Cross-platform (Desktop Mouse + Mobile Touch) Long-Press Drag-to-Reorder hook for study card grids:
 * - Mouse hold 220ms / Touch hold 340ms lifts the card into a smooth floating GPU ghost;
 * - Cancels automatically if pointer moves >8px before hold completes so normal mobile scrolling never stutters;
 * - Ignores taps starting on child buttons (Pin / Delete / Speak / Review);
 * - Live FLIP neighbor gliding + viewport edge auto-scroll + subtle Android haptic feedback.
 */
export function useLongPressCardSort<T extends SortableCardIdentity>({
  items,
  disabled = false,
  onCommitOrder,
}: UseLongPressCardSortOptions<T>) {
  const [pressingId, setPressingId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<string[] | null>(null);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onCommitRef = useRef(onCommitOrder);
  onCommitRef.current = onCommitOrder;

  const cardElMapRef = useRef(new Map<string, HTMLElement>());
  const flipPrevRectsRef = useRef<Map<string, DOMRect> | null>(null);
  const suppressClickUntilRef = useRef(0);
  const previewOrderRef = useRef<string[] | null>(null);
  previewOrderRef.current = previewOrder;

  const sessionRef = useRef<{
    id: string;
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    active: boolean;
    initialOrder: string[];
    pendingPinSync?: CardPinSyncPatch;
    holdTimer: number | null;
    ghostEl: HTMLElement | null;
    scrollHost: HTMLElement | null;
    autoScrollRaf: number | null;
    cleanupListeners: (() => void) | null;
  } | null>(null);

  const displayItems = useMemo(() => {
    if (!previewOrder || !draggingId) return items;
    const byId = new Map(items.map((item) => [item.id, item]));
    const ordered: T[] = [];
    for (const id of previewOrder) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) ordered.push(rest);
    return ordered;
  }, [items, previewOrder, draggingId]);

  // Smooth FLIP glide for neighboring cards when previewOrder swaps live during drag
  useLayoutEffect(() => {
    const prevRects = flipPrevRectsRef.current;
    if (!prevRects) return;
    flipPrevRectsRef.current = null;

    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const ambientOff = typeof document !== 'undefined' && document.documentElement.dataset.ambient === '0';
    if (reduced || ambientOff) return;

    const moving: Array<{ el: HTMLElement; dx: number; dy: number }> = [];
    for (const [id, el] of cardElMapRef.current.entries()) {
      if (id === draggingId) continue;
      const oldRect = prevRects.get(id);
      if (!oldRect) continue;
      const newRect = el.getBoundingClientRect();
      const dx = oldRect.left - newRect.left;
      const dy = oldRect.top - newRect.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        moving.push({ el, dx, dy });
      }
    }
    if (moving.length === 0) return;

    for (const { el, dx, dy } of moving) {
      el.style.transition = 'none';
      el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    }
    // Single forced reflow before enabling smooth glide back to 0
    void document.body.offsetHeight;
    requestAnimationFrame(() => {
      for (const { el } of moving) {
        el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = '';
      }
      window.setTimeout(() => {
        for (const { el } of moving) {
          el.style.transition = '';
        }
      }, 240);
    });
  }, [previewOrder, draggingId]);

  const teardownSession = useCallback((commitChanges: boolean) => {
    const s = sessionRef.current;
    if (!s) return;
    sessionRef.current = null;

    if (s.holdTimer !== null) {
      window.clearTimeout(s.holdTimer);
      s.holdTimer = null;
    }
    if (s.autoScrollRaf !== null) {
      cancelAnimationFrame(s.autoScrollRaf);
      s.autoScrollRaf = null;
    }
    s.cleanupListeners?.();
    document.body.classList.remove('wl-card-dragging');

    const wasActive = s.active;
    const finalOrder = previewOrderRef.current;
    const ghost = s.ghostEl;

    if (wasActive) {
      suppressClickUntilRef.current = Date.now() + 320;
      if (ghost) {
        const slotEl = cardElMapRef.current.get(s.id);
        if (slotEl) {
          const targetRect = slotEl.getBoundingClientRect();
          const curRect = ghost.getBoundingClientRect();
          const dx = targetRect.left - curRect.left;
          const dy = targetRect.top - curRect.top;
          const baseTx = s.lastX - s.startX;
          const baseTy = s.lastY - s.startY;
          ghost.style.transition = 'transform 150ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease';
          ghost.style.transform = `translate3d(${(baseTx + dx).toFixed(1)}px, ${(baseTy + dy).toFixed(1)}px, 0) scale(1)`;
          ghost.style.opacity = '0.92';
          window.setTimeout(() => ghost.remove(), 165);
        } else {
          ghost.remove();
        }
      }
      if (commitChanges && finalOrder) {
        const changed =
          finalOrder.length === s.initialOrder.length &&
          finalOrder.some((id, idx) => id !== s.initialOrder[idx]);
        if (changed) {
          onCommitRef.current(finalOrder, s.pendingPinSync);
        }
      }
    } else if (ghost) {
      ghost.remove();
    }

    setPressingId(null);
    setDraggingId(null);
    setPreviewOrder(null);
  }, []);

  useEffect(() => {
    return () => {
      teardownSession(false);
    };
  }, [teardownSession]);

  const trySwapAtPoint = useCallback((clientX: number, clientY: number) => {
    const s = sessionRef.current;
    if (!s || !s.active) return;
    const curOrder = previewOrderRef.current || s.initialOrder;

    let hitId: string | null = null;
    for (const id of curOrder) {
      if (id === s.id) continue;
      const el = cardElMapRef.current.get(id);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      // 10% inward inset prevents jittery ping-pong along shared card borders
      const padX = Math.min(18, rect.width * 0.1);
      const padY = Math.min(18, rect.height * 0.1);
      if (
        clientX >= rect.left + padX &&
        clientX <= rect.right - padX &&
        clientY >= rect.top + padY &&
        clientY <= rect.bottom - padY
      ) {
        hitId = id;
        break;
      }
    }

    if (!hitId) return;
    const nextOrder = moveIdInOrder(curOrder, s.id, hitId);
    if (nextOrder === curOrder) return;

    // Capture current rects for FLIP neighbor glide
    const snapshot = new Map<string, DOMRect>();
    for (const [id, el] of cardElMapRef.current.entries()) {
      snapshot.set(id, el.getBoundingClientRect());
    }
    flipPrevRectsRef.current = snapshot;

    // If user drags across the pinned/unpinned boundary, adopt the target slot's pinned state
    // so the card always stays exactly where the user dropped it!
    const draggedItem = itemsRef.current.find((item) => item.id === s.id);
    const targetItem = itemsRef.current.find((item) => item.id === hitId);
    if (draggedItem && targetItem && Boolean(draggedItem.pinned) !== Boolean(targetItem.pinned)) {
      s.pendingPinSync = { id: s.id, pinned: Boolean(targetItem.pinned) };
    } else if (draggedItem && targetItem && s.pendingPinSync && Boolean(draggedItem.pinned) === Boolean(targetItem.pinned)) {
      s.pendingPinSync = undefined;
    }

    previewOrderRef.current = nextOrder;
    setPreviewOrder(nextOrder);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(8);
      } catch {
        // Ignore unsupported haptics
      }
    }
  }, []);

  const handlePointerDown = useCallback(
    (id: string, e: React.PointerEvent<HTMLElement>) => {
      if (disabled || itemsRef.current.length <= 1) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, textarea, select, [data-no-drag]')) {
        return;
      }

      teardownSession(false);

      const startX = e.clientX;
      const startY = e.clientY;
      const pointerId = e.pointerId;
      const pointerType = e.pointerType;
      const holdMs = pointerType === 'mouse' ? 220 : 340;
      const cardEl = cardElMapRef.current.get(id) || (e.currentTarget as HTMLElement);
      const scrollHost = findScrollHost(cardEl);

      const preventTouchScroll = (te: TouchEvent) => {
        if (sessionRef.current?.active) {
          te.preventDefault();
        }
      };

      const onWindowPointerMove = (pe: PointerEvent) => {
        const s = sessionRef.current;
        if (!s || pe.pointerId !== s.pointerId) return;
        s.lastX = pe.clientX;
        s.lastY = pe.clientY;

        if (!s.active) {
          if (Math.hypot(pe.clientX - s.startX, pe.clientY - s.startY) > 8) {
            teardownSession(false);
          }
          return;
        }

        if (s.ghostEl) {
          const dx = pe.clientX - s.startX;
          const dy = pe.clientY - s.startY;
          s.ghostEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.032)`;
        }
        trySwapAtPoint(pe.clientX, pe.clientY);
      };

      const onWindowPointerUp = (pe: PointerEvent) => {
        const s = sessionRef.current;
        if (!s || pe.pointerId !== s.pointerId) return;
        teardownSession(true);
      };

      const onWindowPointerCancel = (pe: PointerEvent) => {
        const s = sessionRef.current;
        if (!s || pe.pointerId !== s.pointerId) return;
        teardownSession(false);
      };

      const onHostScrollBeforeActive = () => {
        const s = sessionRef.current;
        if (s && !s.active) {
          teardownSession(false);
        }
      };

      const onKeyDown = (ke: KeyboardEvent) => {
        if (ke.key === 'Escape' && sessionRef.current) {
          teardownSession(false);
        }
      };

      window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
      window.addEventListener('pointerup', onWindowPointerUp, { passive: true });
      window.addEventListener('pointercancel', onWindowPointerCancel, { passive: true });
      window.addEventListener('keydown', onKeyDown);
      scrollHost?.addEventListener('scroll', onHostScrollBeforeActive, { passive: true });

      const cleanupListeners = () => {
        window.removeEventListener('pointermove', onWindowPointerMove);
        window.removeEventListener('pointerup', onWindowPointerUp);
        window.removeEventListener('pointercancel', onWindowPointerCancel);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('touchmove', preventTouchScroll);
        scrollHost?.removeEventListener('scroll', onHostScrollBeforeActive);
      };

      const session = {
        id,
        pointerId,
        pointerType,
        startX,
        startY,
        lastX: startX,
        lastY: startY,
        active: false,
        initialOrder: itemsRef.current.map((item) => item.id),
        pendingPinSync: undefined as CardPinSyncPatch | undefined,
        holdTimer: null as number | null,
        ghostEl: null as HTMLElement | null,
        scrollHost,
        autoScrollRaf: null as number | null,
        cleanupListeners,
      };
      sessionRef.current = session;
      setPressingId(id);

      session.holdTimer = window.setTimeout(() => {
        const s = sessionRef.current;
        if (!s || s !== session) return;
        s.holdTimer = null;
        s.active = true;

        const liveCard = cardElMapRef.current.get(id) || cardEl;
        if (liveCard && typeof document !== 'undefined') {
          const rect = liveCard.getBoundingClientRect();
          const clone = liveCard.cloneNode(true) as HTMLElement;
          clone.classList.add('wl-drag-ghost-card');
          clone.removeAttribute('data-dragging');
          clone.removeAttribute('data-pressing');
          clone.style.position = 'fixed';
          clone.style.left = `${rect.left}px`;
          clone.style.top = `${rect.top}px`;
          clone.style.width = `${rect.width}px`;
          clone.style.height = `${rect.height}px`;
          clone.style.margin = '0';
          clone.style.zIndex = '9999';
          clone.style.pointerEvents = 'none';
          clone.style.transform = `translate3d(${(s.lastX - s.startX).toFixed(1)}px, ${(s.lastY - s.startY).toFixed(1)}px, 0) scale(1.032)`;
          document.body.appendChild(clone);
          s.ghostEl = clone;
        }

        document.body.classList.add('wl-card-dragging');
        window.addEventListener('touchmove', preventTouchScroll, { passive: false });
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(18);
          } catch {
            // Ignore unsupported haptics
          }
        }

        previewOrderRef.current = s.initialOrder;
        setPressingId(null);
        setDraggingId(id);
        setPreviewOrder(s.initialOrder);

        // Edge auto-scroll loop for long desktop & mobile card lists
        const stepAutoScroll = () => {
          const cur = sessionRef.current;
          if (!cur || !cur.active) return;
          if (cur.scrollHost) {
            const hostRect = cur.scrollHost.getBoundingClientRect();
            const edgeZone = 74;
            let delta = 0;
            if (cur.lastY < hostRect.top + edgeZone) {
              const ratio = Math.min(1, (hostRect.top + edgeZone - cur.lastY) / edgeZone);
              delta = -Math.round(4 + ratio * 9);
            } else if (cur.lastY > hostRect.bottom - edgeZone) {
              const ratio = Math.min(1, (cur.lastY - (hostRect.bottom - edgeZone)) / edgeZone);
              delta = Math.round(4 + ratio * 9);
            }
            if (delta !== 0) {
              const before = cur.scrollHost.scrollTop;
              cur.scrollHost.scrollTop += delta;
              if (cur.scrollHost.scrollTop !== before) {
                trySwapAtPoint(cur.lastX, cur.lastY);
              }
            }
          }
          cur.autoScrollRaf = requestAnimationFrame(stepAutoScroll);
        };
        s.autoScrollRaf = requestAnimationFrame(stepAutoScroll);
      }, holdMs);
    },
    [disabled, teardownSession, trySwapAtPoint]
  );

  const getCardProps = useCallback(
    (id: string): SortableCardBindProps => ({
      ref: (el: HTMLElement | null) => {
        if (el) cardElMapRef.current.set(id, el);
        else cardElMapRef.current.delete(id);
      },
      onPointerDown: (e) => handlePointerDown(id, e),
      onContextMenu: (e) => {
        if (sessionRef.current?.id === id) {
          e.preventDefault();
        }
      },
      onClickCapture: (e) => {
        if (Date.now() < suppressClickUntilRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      'data-sortable-card': '1',
      'data-drag-id': id,
      'data-pressing': pressingId === id ? '1' : '0',
      'data-dragging': draggingId === id ? '1' : '0',
    }),
    [handlePointerDown, pressingId, draggingId]
  );

  return {
    displayItems,
    pressingId,
    draggingId,
    getCardProps,
  };
}
