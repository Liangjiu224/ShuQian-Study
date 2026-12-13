import { useEffect, useRef } from 'react';

interface BackEntry {
  id: number;
  order: number;
  priority: number;
  onBack: () => void;
}

const entries = new Map<number, BackEntry>();
let nextId = 1;
let nextOrder = 1;

/**
 * Registers an active UI sub-layer (modal, lightbox, drawer, menu, sub-pane)
 * on the global LIFO back-navigation stack. Returns an unregister callback.
 */
export function registerBackLayer(onBack: () => void, priority = 20): () => void {
  const id = nextId++;
  const order = nextOrder++;
  entries.set(id, { id, order, priority, onBack });
  return () => {
    entries.delete(id);
  };
}

/**
 * Invokes and consumes the topmost active back-layer handler.
 * Picks the highest priority first, then most recently mounted (highest order).
 */
export function consumeTopBackLayer(): boolean {
  let top: BackEntry | null = null;
  for (const item of entries.values()) {
    if (
      !top ||
      item.priority > top.priority ||
      (item.priority === top.priority && item.order > top.order)
    ) {
      top = item;
    }
  }
  if (!top) return false;
  entries.delete(top.id);
  top.onBack();
  return true;
}

export function getActiveBackLayerCount(): number {
  return entries.size;
}

export function resetBackStackForTest(): void {
  entries.clear();
  nextId = 1;
  nextOrder = 1;
}

/**
 * Declaratively binds an open overlay/drawer/pane to hardware Back gestures & Escape key.
 */
export function useBackLayer(active: boolean, onBack: () => void, priority = 20): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    return registerBackLayer(() => onBackRef.current(), priority);
  }, [active, priority]);
}
