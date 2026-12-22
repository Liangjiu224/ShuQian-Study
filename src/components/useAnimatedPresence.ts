import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type MotionDurationToken =
  | '--motion-sheet-ms'
  | '--motion-modal-ms'
  | '--motion-popover-ms';

export type AnimatedPresenceState = 'entering' | 'open' | 'closing';

export function readMotionDurationMs(
  tokenVar: MotionDurationToken,
  fallbackMs: number
): number {
  if (typeof document === 'undefined' || typeof window === 'undefined') return 0;
  if (document.documentElement.dataset.ambient === '0') return 0;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 0;
  const inlineRaw = document.documentElement.style.getPropertyValue(tokenVar).trim();
  const raw =
    inlineRaw ||
    window.getComputedStyle?.(document.documentElement)?.getPropertyValue(tokenVar)?.trim() ||
    '';
  if (!raw) return fallbackMs;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed)) return fallbackMs;
  if (raw.endsWith('s') && !raw.endsWith('ms')) {
    return Math.max(0, Math.round(parsed * 1000));
  }
  return Math.max(0, Math.round(parsed));
}

/**
 * Bidirectional CSS-transition mount controller driven by site-wide `--motion-*-ms` tokens.
 * - Mounts immediately on `open: false -> true` and steps `'entering' -> 'open'` across frames
 *   so GPU start transforms commit before transitioning to resting geometry.
 * - Keeps content mounted during `'closing'` for `--motion-*-ms` so exit slides/fades never flash empty.
 * - Collapses cleanly to 0ms when `ambientMotion === false` or `prefers-reduced-motion: reduce`.
 */
export function useAnimatedPresence(
  open: boolean,
  tokenVar: MotionDurationToken,
  fallbackMs: number
): { mounted: boolean; state: AnimatedPresenceState } {
  const [mounted, setMounted] = useState(open);
  const [active, setActive] = useState(open);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  if (open && !mounted) {
    setMounted(true);
  }

  const clearScheduled = () => {
    if (raf1Ref.current !== null) {
      cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useLayoutEffect(() => {
    clearScheduled();
    const durationMs = readMotionDurationMs(tokenVar, fallbackMs);

    if (open) {
      if (!mounted) setMounted(true);
      if (durationMs <= 0 || typeof requestAnimationFrame !== 'function') {
        setActive(true);
        return;
      }
      if (!activeRef.current) {
        raf1Ref.current = requestAnimationFrame(() => {
          raf1Ref.current = null;
          raf2Ref.current = requestAnimationFrame(() => {
            raf2Ref.current = null;
            setActive(true);
          });
        });
      }
    } else if (mounted) {
      setActive(false);
      if (durationMs <= 0) {
        setMounted(false);
        return;
      }
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        setMounted(false);
      }, durationMs + 32);
    }

    return clearScheduled;
  }, [open, mounted, tokenVar, fallbackMs]);

  useEffect(() => clearScheduled, []);

  const state: AnimatedPresenceState = open
    ? active
      ? 'open'
      : 'entering'
    : 'closing';

  return { mounted, state };
}
