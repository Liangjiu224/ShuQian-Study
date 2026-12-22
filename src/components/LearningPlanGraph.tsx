import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AutoGrowField } from './AutoGrowField';
import { SpringPillBg } from './SpringPillBg';
import {
  ArrowRightLeft,
  CheckCircle2,
  Compass,
  Maximize2,
  Play,
  Plus,
  SkipForward,
  ZoomIn,
  ZoomOut,
} from './ShuQianIcons';
import type { ExplorationTopic, RoadmapLesson } from '../core/types';
import { isMobileNative } from '../core/platform';

export type DagOrientation = 'horizontal' | 'vertical';
const DAG_ORIENTATION_KEY = 'shuqian_dag_orientation';

export function resolveInitialDagOrientation(
  saved: string | null,
  isMobileViewport: boolean
): DagOrientation {
  if (saved === 'vertical' || saved === 'horizontal') return saved;
  return isMobileViewport ? 'vertical' : 'horizontal';
}

interface LearningPlanGraphProps {
  topic: ExplorationTopic;
  activeLessonId?: string;
  onEnterLesson: (lessonId: string) => void;
  onToggleMastered: (lessonId: string) => void;
  onAddLesson?: (title: string) => void;
}

export interface DagNodeLayout {
  id: string;
  lesson: RoadmapLesson;
  stageTitle: string;
  stageIdx: number;
  dependsOn: string[];
  rank: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DagLayoutResult {
  nodes: DagNodeLayout[];
  edges: Array<{ from: string; to: string }>;
  width: number;
  height: number;
}

const NODE_W = 228;
const NODE_H = 68;
const COL_GAP = 42;
const ROW_GAP = 54;
const PAD_X = 64;
const PAD_Y = 36;

const H_NODE_W = 220;
const H_NODE_H = 74;
const H_COL_GAP = 64;
const H_ROW_GAP = 24;
const H_PAD_X = 44;
const H_PAD_Y = 32;

/**
 * Computes a clean, deterministic layered DAG layout (Horizontal Left -> Right by default, or Vertical Top -> Down).
 * Supports both true branching/converging `dependsOn` graphs and legacy linear stage lists.
 */
export function computeLearningPlanLayout(
  topic: ExplorationTopic,
  orientation: DagOrientation = 'horizontal'
): DagLayoutResult {
  const flat: Array<{ lesson: RoadmapLesson; stageTitle: string; stageIdx: number }> = [];
  topic.stages.forEach((stage, stageIdx) => {
    stage.lessons.forEach((lesson) => {
      flat.push({ lesson, stageTitle: stage.title, stageIdx });
    });
  });

  if (!flat.length) {
    return { nodes: [], edges: [], width: 640, height: 320 };
  }

  const idSet = new Set(flat.map((item) => item.lesson.id));
  const hasExplicitDeps = flat.some((item) =>
    (item.lesson.dependsOn || []).some((dep) => idSet.has(dep) && dep !== item.lesson.id)
  );

  // Build normalized dependency lists
  const depMap = new Map<string, string[]>();
  flat.forEach((item, idx) => {
    if (hasExplicitDeps) {
      const valid = (item.lesson.dependsOn || []).filter((dep) => idSet.has(dep) && dep !== item.lesson.id);
      depMap.set(item.lesson.id, Array.from(new Set(valid)));
    } else {
      // Legacy fallback: connect cleanly to previous lesson
      depMap.set(item.lesson.id, idx > 0 ? [flat[idx - 1].lesson.id] : []);
    }
  });

  // Topological rank calculation with cycle guard
  const rankMap = new Map<string, number>();
  const visiting = new Set<string>();
  const getRank = (id: string): number => {
    if (rankMap.has(id)) return rankMap.get(id)!;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const deps = depMap.get(id) || [];
    let rank = 0;
    for (const d of deps) {
      rank = Math.max(rank, getRank(d) + 1);
    }
    visiting.delete(id);
    rankMap.set(id, rank);
    return rank;
  };

  flat.forEach((item) => getRank(item.lesson.id));

  // Group nodes by rank layer
  const layers = new Map<number, typeof flat>();
  let maxRank = 0;
  for (const item of flat) {
    const r = rankMap.get(item.lesson.id) || 0;
    maxRank = Math.max(maxRank, r);
    const arr = layers.get(r) || [];
    arr.push(item);
    layers.set(r, arr);
  }

  // Barycenter ordering within each layer to minimize edge crossings
  const xIndex = new Map<string, number>();
  const orderedLayers: Array<typeof flat> = [];
  let maxCols = 1;
  for (let r = 0; r <= maxRank; r++) {
    const items = [...(layers.get(r) || [])];
    if (r > 0) {
      items.sort((a, b) => {
        const avg = (id: string) => {
          const deps = depMap.get(id) || [];
          if (!deps.length) return 0;
          return deps.reduce((s, d) => s + (xIndex.get(d) ?? 0), 0) / deps.length;
        };
        return avg(a.lesson.id) - avg(b.lesson.id);
      });
    }
    items.forEach((item, col) => xIndex.set(item.lesson.id, col));
    maxCols = Math.max(maxCols, items.length);
    orderedLayers.push(items);
  }

  const nodes: DagNodeLayout[] = [];
  let canvasW: number;
  let canvasH: number;

  if (orientation === 'horizontal') {
    canvasW = Math.max(760, H_PAD_X * 2 + (maxRank + 1) * H_NODE_W + maxRank * H_COL_GAP);
    canvasH = Math.max(360, H_PAD_Y * 2 + maxCols * H_NODE_H + Math.max(0, maxCols - 1) * H_ROW_GAP);
    orderedLayers.forEach((items, r) => {
      const colH = items.length * H_NODE_H + Math.max(0, items.length - 1) * H_ROW_GAP;
      const startY = (canvasH - colH) / 2;
      const x = H_PAD_X + r * (H_NODE_W + H_COL_GAP);
      items.forEach((item, row) => {
        nodes.push({
          id: item.lesson.id,
          lesson: item.lesson,
          stageTitle: item.stageTitle,
          stageIdx: item.stageIdx,
          dependsOn: depMap.get(item.lesson.id) || [],
          rank: r,
          x: Math.round(x),
          y: Math.round(startY + row * (H_NODE_H + H_ROW_GAP)),
          width: H_NODE_W,
          height: H_NODE_H,
        });
      });
    });
  } else {
    canvasW = Math.max(760, PAD_X * 2 + maxCols * NODE_W + Math.max(0, maxCols - 1) * COL_GAP);
    canvasH = Math.max(420, PAD_Y * 2 + (maxRank + 1) * NODE_H + maxRank * ROW_GAP);
    orderedLayers.forEach((items, r) => {
      const rowW = items.length * NODE_W + Math.max(0, items.length - 1) * COL_GAP;
      const startX = (canvasW - rowW) / 2;
      const y = PAD_Y + r * (NODE_H + ROW_GAP);
      items.forEach((item, col) => {
        nodes.push({
          id: item.lesson.id,
          lesson: item.lesson,
          stageTitle: item.stageTitle,
          stageIdx: item.stageIdx,
          dependsOn: depMap.get(item.lesson.id) || [],
          rank: r,
          x: Math.round(startX + col * (NODE_W + COL_GAP)),
          y: Math.round(y),
          width: NODE_W,
          height: NODE_H,
        });
      });
    });
  }

  const edges: Array<{ from: string; to: string }> = [];
  for (const n of nodes) {
    for (const dep of n.dependsOn) {
      edges.push({ from: dep, to: n.id });
    }
  }

  return { nodes, edges, width: canvasW, height: canvasH };
}

export const LearningPlanGraph: React.FC<LearningPlanGraphProps> = ({
  topic,
  activeLessonId,
  onEnterLesson,
  onToggleMastered,
  onAddLesson,
}) => {
  const [orientation, setOrientation] = useState<DagOrientation>(() => {
    try {
      const mobileVp =
        isMobileNative() || (typeof window !== 'undefined' && window.innerWidth <= 768);
      return resolveInitialDagOrientation(localStorage.getItem(DAG_ORIENTATION_KEY), mobileVp);
    } catch {
      return isMobileNative() ? 'vertical' : 'horizontal';
    }
  });
  const layout = useMemo(() => computeLearningPlanLayout(topic, orientation), [topic, orientation]);
  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout.nodes]);

  const handleSetOrientation = (next: DagOrientation) => {
    setOrientation(next);
    try {
      localStorage.setItem(DAG_ORIENTATION_KEY, next);
    } catch {
      // Ignore storage error
    }
  };

  const [selectedId, setSelectedId] = useState<string>(() => activeLessonId || layout.nodes[0]?.id || '');
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [extraTitle, setExtraTitle] = useState('');
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const panRef = useRef(pan);
  panRef.current = pan;
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    scale: number;
    midX: number;
    midY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const suppressNodeClickUntilRef = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);

  const clampPan = (nx: number, ny: number, targetScale: number): { x: number; y: number } => {
    const vp = viewportRef.current;
    if (!vp) return { x: Math.round(nx), y: Math.round(ny) };
    const vw = vp.clientWidth || 390;
    const vh = vp.clientHeight || 320;
    const contentW = layout.width * targetScale;
    const contentH = layout.height * targetScale;
    const margin = 72;
    const minX = Math.min(margin, vw - contentW - margin);
    const maxX = Math.max(vw - margin, margin);
    const minY = Math.min(margin, vh - contentH - margin);
    const maxY = Math.max(vh - margin, margin);
    return {
      x: Math.round(Math.max(minX, Math.min(maxX, nx))),
      y: Math.round(Math.max(minY, Math.min(maxY, ny))),
    };
  };

  const commitPan = (nx: number, ny: number, targetScale = scaleRef.current) => {
    const clamped = clampPan(nx, ny, targetScale);
    panRef.current = clamped;
    setPan(clamped);
  };

  useEffect(() => {
    if (activeLessonId && nodeById.has(activeLessonId)) {
      setSelectedId(activeLessonId);
    }
  }, [activeLessonId, nodeById]);

  const fitToView = () => {
    const vp = viewportRef.current;
    if (!vp) {
      setScale(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const vw = vp.clientWidth || 860;
    const vh = vp.clientHeight || 520;
    const s = Math.min(1, Math.max(0.55, Math.min((vw - 40) / layout.width, (vh - 40) / layout.height)));
    const nextScale = Number(s.toFixed(2));
    scaleRef.current = nextScale;
    setScale(nextScale);
    const nextPan = {
      x: orientation === 'horizontal'
        ? Math.round(Math.max(20, (vw - layout.width * nextScale) / 2))
        : Math.round((vw - layout.width * nextScale) / 2),
      y: Math.round(Math.max(16, (vh - layout.height * nextScale) / 2)),
    };
    panRef.current = nextPan;
    setPan(nextPan);
  };

  useEffect(() => {
    fitToView();
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === 'undefined') return;
    let lastH = vp.clientHeight;
    let lastW = vp.clientWidth;
    const ro = new ResizeObserver(() => {
      if (Math.abs(vp.clientHeight - lastH) > 12 || Math.abs(vp.clientWidth - lastW) > 12) {
        lastH = vp.clientHeight;
        lastW = vp.clientWidth;
        fitToView();
      }
    });
    ro.observe(vp);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.width, layout.height, layout.nodes.length]);

  const zoomTo = (nextScale: number, anchor?: { x: number; y: number }) => {
    const curScale = scaleRef.current;
    const curPan = panRef.current;
    const clamped = Math.min(1.65, Math.max(0.45, Number(nextScale.toFixed(2))));
    if (clamped === curScale) return;
    const vp = viewportRef.current;
    const vw = vp?.clientWidth || 860;
    const vh = vp?.clientHeight || 520;
    // When clicking +/- buttons without a cursor anchor, zoom gently around the upper-center
    // (or selected node) so the root node at top of the DAG is NEVER shoved off-screen above y=0!
    const sel = nodeById.get(selectedId) || layout.nodes[0];
    const cx = anchor ? anchor.x : sel ? curPan.x + (sel.x + sel.width / 2) * curScale : vw / 2;
    const cy = anchor
      ? anchor.y
      : sel
        ? Math.max(48, Math.min(vh * 0.45, curPan.y + (sel.y + sel.height / 2) * curScale))
        : Math.min(vh * 0.28, 120);
    const ratio = clamped / curScale;
    let nextPanX = Math.round(cx - (cx - curPan.x) * ratio);
    let nextPanY = Math.round(cy - (cy - curPan.y) * ratio);
    // Keep starting root node comfortably visible inside the viewport when zooming via toolbar buttons
    if (!anchor && layout.nodes[0]) {
      if (orientation === 'horizontal') {
        const leftNodeX = nextPanX + layout.nodes[0].x * clamped;
        if (leftNodeX < 18) {
          nextPanX += Math.round(18 - leftNodeX);
        }
      } else {
        const topNodeY = nextPanY + layout.nodes[0].y * clamped;
        if (topNodeY < 18) {
          nextPanY += Math.round(18 - topNodeY);
        }
      }
    }
    scaleRef.current = clamped;
    setScale(clamped);
    commitPan(nextPanX, nextPanY, clamped);
  };

  // Native non-passive touch listeners so single-finger pan (even starting on top of a node!)
  // and two-finger pinch-zoom never get stolen by Android WebView vertical scroll.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const DRAG_THRESHOLD_PX = 8;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        const touch = e.touches[0];
        pinchStartRef.current = null;
        dragStartRef.current = {
          x: touch.clientX,
          y: touch.clientY,
          panX: panRef.current.x,
          panY: panRef.current.y,
          moved: false,
        };
      } else if (e.touches.length >= 2) {
        e.preventDefault();
        setDragging(false);
        dragStartRef.current = null;
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        const rect = vp.getBoundingClientRect();
        pinchStartRef.current = {
          dist,
          scale: scaleRef.current,
          midX: (t1.clientX + t2.clientX) / 2 - rect.left,
          midY: (t1.clientY + t2.clientY) / 2 - rect.top,
          panX: panRef.current.x,
          panY: panRef.current.y,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && dragStartRef.current) {
        const touch = e.touches[0];
        const dx = touch.clientX - dragStartRef.current.x;
        const dy = touch.clientY - dragStartRef.current.y;
        if (!dragStartRef.current.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          dragStartRef.current.moved = true;
          setDragging(true);
        }
        if (dragStartRef.current.moved) {
          e.preventDefault();
          commitPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy);
        }
      } else if (e.touches.length >= 2 && pinchStartRef.current) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        if (pinchStartRef.current.dist > 10) {
          const rect = vp.getBoundingClientRect();
          const curMidX = (t1.clientX + t2.clientX) / 2 - rect.left;
          const curMidY = (t1.clientY + t2.clientY) / 2 - rect.top;
          const nextS = Math.min(
            1.65,
            Math.max(0.45, Number((pinchStartRef.current.scale * (dist / pinchStartRef.current.dist)).toFixed(2)))
          );
          const ratio = nextS / pinchStartRef.current.scale;
          const nx = curMidX - (pinchStartRef.current.midX - pinchStartRef.current.panX) * ratio;
          const ny = curMidY - (pinchStartRef.current.midY - pinchStartRef.current.panY) * ratio;
          scaleRef.current = nextS;
          setScale(nextS);
          commitPan(nx, ny, nextS);
          suppressNodeClickUntilRef.current = Date.now() + 260;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (dragStartRef.current?.moved) {
        suppressNodeClickUntilRef.current = Date.now() + 260;
      }
      if (e.touches.length === 1) {
        // Remaining finger after pinch: re-anchor cleanly for seamless pan
        const touch = e.touches[0];
        pinchStartRef.current = null;
        dragStartRef.current = {
          x: touch.clientX,
          y: touch.clientY,
          panX: panRef.current.x,
          panY: panRef.current.y,
          moved: true,
        };
        setDragging(true);
        return;
      }
      setDragging(false);
      dragStartRef.current = null;
      pinchStartRef.current = null;
    };

    vp.addEventListener('touchstart', onTouchStart, { passive: false });
    vp.addEventListener('touchmove', onTouchMove, { passive: false });
    vp.addEventListener('touchend', onTouchEnd, { passive: true });
    vp.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      vp.removeEventListener('touchstart', onTouchStart);
      vp.removeEventListener('touchmove', onTouchMove);
      vp.removeEventListener('touchend', onTouchEnd);
      vp.removeEventListener('touchcancel', onTouchEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.width, layout.height]);
  const selectedNode = nodeById.get(selectedId) || layout.nodes[0] || null;
  const completedCount = layout.nodes.filter((n) => n.lesson.status === 'completed').length;

  const isPrereqDone = (n: DagNodeLayout) =>
    n.dependsOn.length === 0 || n.dependsOn.every((depId) => nodeById.get(depId)?.lesson.status === 'completed');

  return (
    <section className="wl-dag-shell" aria-label="可视化学习计划图谱">
      {/* Top sync strip */}
      <div className="wl-dag-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Compass size={16} color="var(--accent)" />
          <strong style={{ fontSize: '0.94rem' }}>学习计划</strong>
          <span className="wl-dag-header-sub" style={{ fontSize: '0.82rem', color: 'var(--ink-2)' }}>
            实时同步
          </span>
          <span className="wl-tag ok">
            已掌握 {completedCount} / {layout.nodes.length}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="wl-seg-group" role="group" aria-label="图谱排列方向" style={{ marginRight: 4 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', padding: '0 4px', color: 'var(--ink-3)' }} aria-hidden="true">
              <ArrowRightLeft size={12} />
            </span>
            <button
              type="button"
              className={`wl-seg-btn ${orientation === 'horizontal' ? 'active' : ''}`}
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={() => handleSetOrientation('horizontal')}
              title="从左到右横向平铺（适合电脑宽屏）"
            >
              {orientation === 'horizontal' && <SpringPillBg layoutId="wl-seg-dag-orient" />}
              横向
            </button>
            <button
              type="button"
              className={`wl-seg-btn ${orientation === 'vertical' ? 'active' : ''}`}
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={() => handleSetOrientation('vertical')}
              title="从上到下纵向排布"
            >
              {orientation === 'vertical' && <SpringPillBg layoutId="wl-seg-dag-orient" />}
              纵向
            </button>
          </div>
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm"
            onClick={() => zoomTo(scale - 0.12)}
            title="缩小画布"
          >
            <ZoomOut size={14} />
          </button>
          <span style={{ fontSize: '0.78rem', color: 'var(--ink-2)', minWidth: 42, textAlign: 'center' }}>
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm"
            onClick={() => zoomTo(scale + 0.12)}
            title="放大画布"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="wl-btn wl-btn-soft wl-btn-sm"
            onClick={fitToView}
            title="居中适配全部节点"
          >
            <Maximize2 size={13} />
            <span>居中适配</span>
          </button>
        </div>
      </div>

      {/* Interactive Pan/Zoom DAG Canvas (full-surface drag including over nodes via 8px tap/drag threshold) */}
      <div
        ref={viewportRef}
        className={`wl-dag-viewport ${dragging ? 'is-dragging' : ''}`}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          dragStartRef.current = { x: e.clientX, y: e.clientY, panX: panRef.current.x, panY: panRef.current.y, moved: false };
        }}
        onMouseMove={(e) => {
          if (!dragStartRef.current) return;
          const dx = e.clientX - dragStartRef.current.x;
          const dy = e.clientY - dragStartRef.current.y;
          if (!dragStartRef.current.moved && Math.hypot(dx, dy) >= 8) {
            dragStartRef.current.moved = true;
            setDragging(true);
          }
          if (dragStartRef.current.moved) {
            commitPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy);
          }
        }}
        onMouseUp={() => {
          if (dragStartRef.current?.moved) {
            suppressNodeClickUntilRef.current = Date.now() + 220;
          }
          setDragging(false);
          dragStartRef.current = null;
        }}
        onMouseLeave={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
        onWheel={(e) => {
          if (e.ctrlKey || Math.abs(e.deltaY) > 0) {
            e.preventDefault();
            const rect = viewportRef.current?.getBoundingClientRect();
            const anchor = rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : undefined;
            const delta = e.deltaY > 0 ? -0.08 : 0.08;
            zoomTo(scaleRef.current + delta, anchor);
          }
        }}
      >
        <div
          className="wl-dag-stage"
          style={
            {
              width: Math.round(layout.width * scale),
              height: Math.round(layout.height * scale),
              transform: `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px)`,
              '--dag-s': scale,
            } as React.CSSProperties
          }
        >
          {/* Curved Dependency Edges (Vector-scaled via width/height + viewBox -> razor sharp at any zoom!) */}
          <svg
            className="wl-dag-edges"
            width={Math.round(layout.width * scale)}
            height={Math.round(layout.height * scale)}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
          >
            <defs>
              <marker
                id="wl-dag-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--dag-edge, var(--ink-3))" />
              </marker>
              <marker
                id="wl-dag-arrow-done"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--ok)" />
              </marker>
            </defs>

            {layout.edges.map((edge, idx) => {
              const from = nodeById.get(edge.from);
              const to = nodeById.get(edge.to);
              if (!from || !to) return null;
              let d: string;
              if (orientation === 'horizontal') {
                const x1 = from.x + from.width;
                const y1 = from.y + from.height / 2;
                const x2 = to.x;
                const y2 = to.y + to.height / 2;
                const dx = Math.max(28, (x2 - x1) * 0.52);
                d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 3} ${y2}`;
              } else {
                const x1 = from.x + from.width / 2;
                const y1 = from.y + from.height;
                const x2 = to.x + to.width / 2;
                const y2 = to.y;
                const dy = Math.max(28, (y2 - y1) * 0.52);
                d = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2 - 3}`;
              }
              const edgeDone = from.lesson.status === 'completed';
              const edgeActive = edge.from === selectedId || edge.to === selectedId;
              return (
                <path
                  key={`${edge.from}-${edge.to}-${idx}`}
                  d={d}
                  fill="none"
                  stroke={edgeDone ? 'var(--ok)' : edgeActive ? 'var(--accent)' : 'var(--dag-edge, var(--rule-crisp))'}
                  strokeWidth={edgeActive ? 2.2 : 1.6}
                  strokeOpacity={edgeDone ? 0.78 : edgeActive ? 0.9 : 0.65}
                  markerEnd={edgeDone ? 'url(#wl-dag-arrow-done)' : 'url(#wl-dag-arrow)'}
                />
              );
            })}
          </svg>

          {/* Interactive Lesson Nodes */}
          {layout.nodes.map((node) => {
            const isActive = node.id === activeLessonId;
            const isSelected = node.id === selectedNode?.id;
            const isDone = node.lesson.status === 'completed';
            const isReady = !isDone && isPrereqDone(node);
            return (
              <button
                key={node.id}
                type="button"
                className={[
                  'wl-dag-node',
                  isActive ? 'is-active' : '',
                  isSelected ? 'is-selected' : '',
                  isDone ? 'is-done' : isReady ? 'is-ready' : 'is-upcoming',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{
                  left: Math.round(node.x * scale),
                  top: Math.round(node.y * scale),
                  width: Math.round(node.width * scale),
                  minHeight: Math.round(node.height * scale),
                }}
                onClick={() => {
                  if (Date.now() < suppressNodeClickUntilRef.current) return;
                  setSelectedId(node.id);
                }}
                onDoubleClick={() => {
                  if (Date.now() < suppressNodeClickUntilRef.current) return;
                  onEnterLesson(node.id);
                }}
              >
                <div className="wl-dag-node-top">
                  <span className="wl-dag-node-stage">{node.stageTitle.split('：')[0]}</span>
                  {isDone ? (
                    <span className="wl-dag-node-pill done">
                      <CheckCircle2 size={11} />
                      <span>{node.lesson.skipped ? '已跳过' : '已掌握'}</span>
                    </span>
                  ) : isActive ? (
                    <span className="wl-dag-node-pill active">当前进行中</span>
                  ) : isReady ? (
                    <span className="wl-dag-node-pill ready">可开始</span>
                  ) : null}
                </div>
                <strong className="wl-dag-node-title">{node.lesson.title}</strong>
              </button>
            );
          })}
        </div>

        {/* Floating pan/zoom hint */}
        <div className="wl-dag-hint">拖动平移 · 滚轮缩放 · 双击节点直接进入教学</div>
      </div>

      {/* Bottom Selected Node Inspector & Quick Add */}
      {selectedNode && (
        <div className="wl-dag-inspector">
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <span className="wl-tag accent">{selectedNode.stageTitle}</span>
              <strong style={{ fontSize: '0.98rem' }}>{selectedNode.lesson.title}</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--ink-2)', lineHeight: 1.55 }}>
              {selectedNode.lesson.brief || '点击右侧「进入本节点教学」，舒芊会沿着你当前的理解边界一步步带你走通。'}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="wl-btn wl-btn-primary wl-btn-sm"
              onClick={() => onEnterLesson(selectedNode.id)}
            >
              <Play size={14} />
              <span>{selectedNode.id === activeLessonId ? '继续本节点教学' : '进入本节点教学'}</span>
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              onClick={() => onToggleMastered(selectedNode.id)}
            >
              <SkipForward size={14} />
              <span>
                {selectedNode.lesson.status === 'completed' ? '取消已掌握标记' : '我已掌握 · 标为跳过'}
              </span>
            </button>
          </div>
        </div>
      )}

      {onAddLesson && (
        <div className="wl-dag-add-bar">
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            <AutoGrowField
              minRows={1}
              submitOnEnter
              modalTitle="编辑新微课节点标题"
              style={{ fontSize: '0.86rem' }}
              placeholder="想在学习计划图谱末尾补充一个自定义微课节点？写下标题按回车添加…"
              value={extraTitle}
              onChange={setExtraTitle}
              onSubmit={() => {
                if (extraTitle.trim()) {
                  onAddLesson(extraTitle.trim());
                  setExtraTitle('');
                }
              }}
            />
          </div>
          <button
            type="button"
            className="wl-btn wl-btn-soft wl-btn-sm"
            disabled={!extraTitle.trim()}
            onClick={() => {
              if (!extraTitle.trim()) return;
              onAddLesson(extraTitle.trim());
              setExtraTitle('');
            }}
          >
            <Plus size={14} />
            <span>追加节点</span>
          </button>
        </div>
      )}
    </section>
  );
};
