import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LayoutGroup, usePresence } from 'motion/react';

export type StageTransitionDir = 'forward' | 'backward' | 'fade' | 'up' | 'down';
export type StageTransitionKind = 'tab' | 'drill-in' | 'drill-out';

export interface StageTransitionSignal {
  dir: StageTransitionDir;
  kind: StageTransitionKind;
}

export interface TransitionStageProps {
  stageKey: string;
  className?: string;
  dir: StageTransitionDir;
  kind?: StageTransitionKind;
  /** Optional ref holding the latest navigation direction/kind so exiting panes glide in the live exit direction */
  latestSignalRef?: React.RefObject<StageTransitionSignal>;
  animated: boolean;
  /** Optional override for exit animation (e.g. initial boot page skips enter animation, yet still glides out on first navigation) */
  exitAnimated?: boolean;
  enterMs: number;
  exitMs: number;
  travelPx: number;
  /** 'sync' overlaps entering & exiting panes (default for full pages); 'wait' plays exit before entering (inline panels) */
  mode?: 'sync' | 'wait';
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

interface ExitingSnapshot {
  id: number;
  stageKey: string;
  node: React.ReactNode;
  className: string;
  style?: React.CSSProperties;
  dir: StageTransitionDir;
  kind: StageTransitionKind;
  exitMs: number;
  travelPx: number;
}

/**
 * Deadlock-proof, Zero-Backdrop-Root directional page & sub-view transition stage.
 *
 * Why this replaces `motion/react`'s `<AnimatePresence>` for page stages:
 * 1. `<AnimatePresence>` injects `PresenceContext` into EVERY descendant `<motion.*>` element
 *    (including `<SpringPillBg layoutId="..." />`). When two sibling pages sharing a `layoutId`
 *    overlap during rapid navigation (e.g. StudyRoom Q2 -> Q1 -> Settings), `ExitAnimationFeature`
 *    can deadlock and leave exited pages permanently stuck in the DOM on top of the active page.
 * 2. `<TransitionStage>` never injects `PresenceContext`, keeps at most ONE exiting pane at a time,
 *    preserves the exiting pane's exact React key (zero remount/scroll reset), isolates per-page
 *    `layoutId` scopes via `<LayoutGroup id={stageKey}>`, and unconditionally unmounts the exiting
 *    pane via a deterministic timer (`exitMs + 28ms`).
 * 3. CRITICAL (W3C Filter Effects Level 2): Stage wrappers NEVER animate their own `transform` or
 *    `opacity < 1`, so descendant `backdrop-filter: blur(...)` glass cards stay live from Frame 0.
 */
export const TransitionStage: React.FC<TransitionStageProps> = ({
  stageKey,
  className = '',
  dir,
  kind = 'tab',
  latestSignalRef,
  animated,
  exitAnimated,
  enterMs,
  exitMs,
  travelPx,
  mode = 'sync',
  style,
  children,
}) => {
  const exitSeqRef = useRef(0);
  const latestActiveRef = useRef<{
    node: React.ReactNode;
    className: string;
    style?: React.CSSProperties;
  }>({
    node: children,
    className,
    style,
  });

  const [tracked, setTracked] = useState<{
    activeKey: string;
    exiting: ExitingSnapshot | null;
  }>({
    activeKey: stageKey,
    exiting: null,
  });

  if (tracked.activeKey !== stageKey) {
    const canExit = exitAnimated ?? animated;
    const sig = latestSignalRef?.current ? { ...latestSignalRef.current } : { dir, kind };
    const prevSnap = latestActiveRef.current;
    const nextExiting: ExitingSnapshot | null =
      canExit && exitMs > 0
        ? {
            id: ++exitSeqRef.current,
            stageKey: tracked.activeKey,
            node: prevSnap.node,
            className: prevSnap.className,
            style: prevSnap.style,
            dir: sig.dir,
            kind: sig.kind,
            exitMs,
            travelPx,
          }
        : null;
    setTracked({
      activeKey: stageKey,
      exiting: nextExiting,
    });
  }

  useLayoutEffect(() => {
    latestActiveRef.current = { node: children, className, style };
  });

  const exitingId = tracked.exiting?.id ?? null;
  const exitingDur = tracked.exiting?.exitMs ?? 0;

  useEffect(() => {
    if (exitingId === null) return;
    const timer = window.setTimeout(() => {
      setTracked((cur) => (cur.exiting?.id === exitingId ? { ...cur, exiting: null } : cur));
    }, Math.max(16, exitingDur) + 28);
    return () => window.clearTimeout(timer);
  }, [exitingId, exitingDur]);

  const exiting = tracked.exiting && tracked.exiting.stageKey !== stageKey ? tracked.exiting : null;
  const showActive = mode === 'sync' || !exiting;

  const activeStageStyle: React.CSSProperties = {
    ...style,
    pointerEvents: 'auto',
    zIndex: 2,
    ...(animated
      ? {
          ['--page-enter-ms' as string]: `${enterMs}ms`,
          ['--page-exit-ms' as string]: `${exitMs}ms`,
          ['--page-travel' as string]: `${travelPx}px`,
        }
      : {}),
  };

  return (
    <>
      {exiting && (
        <div
          key={exiting.stageKey}
          className={exiting.className}
          data-stage-state="exit"
          data-dir={exiting.dir}
          data-kind={exiting.kind}
          data-route-anim="1"
          aria-hidden="true"
          style={{
            ...exiting.style,
            pointerEvents: 'none',
            zIndex: 1,
            ['--page-enter-ms' as string]: `${enterMs}ms`,
            ['--page-exit-ms' as string]: `${exiting.exitMs}ms`,
            ['--page-travel' as string]: `${exiting.travelPx}px`,
          }}
        >
          <LayoutGroup id={`stage-${exiting.stageKey}`}>{exiting.node}</LayoutGroup>
        </div>
      )}
      {showActive && (
        <div
          key={stageKey}
          className={className}
          data-stage-state="enter"
          data-dir={dir}
          data-kind={kind}
          data-route-anim={animated ? '1' : '0'}
          style={activeStageStyle}
        >
          <LayoutGroup id={`stage-${stageKey}`}>{children}</LayoutGroup>
        </div>
      )}
    </>
  );
};

export interface PageTransitionPaneProps {
  className?: string;
  dir: StageTransitionDir;
  kind?: StageTransitionKind;
  /** Optional ref holding the latest navigation direction/kind so exiting panes glide in the live exit direction */
  latestSignalRef?: React.RefObject<StageTransitionSignal>;
  animated: boolean;
  /** Optional override for exit animation (e.g. initial boot page skips enter animation, yet still glides out on first navigation) */
  exitAnimated?: boolean;
  enterMs: number;
  exitMs: number;
  travelPx: number;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

/**
 * Zero-Backdrop-Root directional page & sub-view transition stage.
 *
 * CRITICAL (W3C Filter Effects Level 2):
 * Any ancestor with `transform != none` or `opacity < 1` creates a Backdrop Root that blocks
 * descendant `backdrop-filter: blur(...)` cards from blurring the wallpaper until the animation ends.
 * Therefore this wrapper NEVER animates its own `transform` or `opacity`; instead, leaf cards/panes
 * inside it animate themselves directly via CSS variables so frosted glass stays 100% live from Frame 0.
 */
export const PageTransitionPane: React.FC<PageTransitionPaneProps> = ({
  className = '',
  dir,
  kind = 'tab',
  latestSignalRef,
  animated,
  exitAnimated,
  enterMs,
  exitMs,
  travelPx,
  style,
  children,
}) => {
  const [isPresent, safeToRemove] = usePresence();
  const exitSignalRef = useRef<StageTransitionSignal | null>(null);
  const safeToRemoveRef = useRef(safeToRemove);
  safeToRemoveRef.current = safeToRemove;
  const exitConfigRef = useRef({ canExitAnimate: exitAnimated ?? animated, exitMs });
  exitConfigRef.current = { canExitAnimate: exitAnimated ?? animated, exitMs };
  const canExitAnimate = exitAnimated ?? animated;

  if (!isPresent && !exitSignalRef.current) {
    exitSignalRef.current = latestSignalRef?.current
      ? { ...latestSignalRef.current }
      : { dir, kind };
  }

  useEffect(() => {
    if (isPresent) return;
    const { canExitAnimate: allowExit, exitMs: dur } = exitConfigRef.current;
    if (!allowExit || dur <= 0) {
      safeToRemoveRef.current?.();
      return;
    }
    const timer = window.setTimeout(() => {
      safeToRemoveRef.current?.();
    }, dur + 24);
    return () => window.clearTimeout(timer);
  }, [isPresent]);

  const effectiveDir = isPresent ? dir : (exitSignalRef.current?.dir ?? dir);
  const effectiveKind = isPresent ? kind : (exitSignalRef.current?.kind ?? kind);
  const effectiveAnimated = isPresent ? animated : canExitAnimate;

  const stageStyle: React.CSSProperties = {
    ...style,
    pointerEvents: isPresent ? 'auto' : 'none',
    zIndex: isPresent ? 2 : 1,
    ...(effectiveAnimated
      ? {
          ['--page-enter-ms' as string]: `${enterMs}ms`,
          ['--page-exit-ms' as string]: `${exitMs}ms`,
          ['--page-travel' as string]: `${travelPx}px`,
        }
      : {}),
  };

  return (
    <div
      className={className}
      data-stage-state={isPresent ? 'enter' : 'exit'}
      data-dir={effectiveDir}
      data-kind={effectiveKind}
      data-route-anim={effectiveAnimated ? '1' : '0'}
      style={stageStyle}
    >
      {children}
    </div>
  );
};
