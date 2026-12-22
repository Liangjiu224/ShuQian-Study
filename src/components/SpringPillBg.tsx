import React from 'react';
import { motion } from 'motion/react';

export const SPRING_PILL_TRANSITION = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 34,
  mass: 0.75,
};

function isSpringMotionDisabled(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false;
  if (document.documentElement.dataset.ambient === '0') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export interface SpringPillBgProps {
  layoutId: string;
  className?: string;
}

/**
 * Shared spring-gliding active pill indicator (Scheme 7A).
 * Reproduces the lively spring capsule transition from ModelsPage across all
 * segmented controls, mode pills, filter tabs, and settings selectors, while
 * collapsing cleanly to a static span in Static / reduced-motion mode.
 */
export const SpringPillBg: React.FC<SpringPillBgProps> = ({
  layoutId,
  className = 'wl-seg-pill-bg',
}) => {
  if (isSpringMotionDisabled()) {
    return <span className={className} aria-hidden="true" />;
  }
  return (
    <motion.span
      layoutId={layoutId}
      className={className}
      transition={SPRING_PILL_TRANSITION}
      aria-hidden="true"
    />
  );
};
