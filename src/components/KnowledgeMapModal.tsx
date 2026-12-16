import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  BrainCircuit,
  Compass,
  Maximize2,
  Network,
  X,
  ZoomIn,
  ZoomOut,
} from './ShuQianIcons';
import { useBackLayer } from '../core/navigation/back-stack';
import {
  buildGlobalKnowledgeGraph,
  computeGraphFitTransform,
  GraphCameraTransform,
  KnowledgeGraphNode,
} from '../core/pedagogy/knowledge-map';
import { useStore } from '../core/store/store';

export interface KnowledgeMapModalProps {
  open: boolean;
  onClose: () => void;
  onOpenExploreTopic: (topicId: string) => void;
  onOpenModels?: () => void;
}

const MIN_SCALE = 0.14;
const MAX_SCALE = 2.8;

function clampScale(s: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(s.toFixed(4))));
}

export const KnowledgeMapModal: React.FC<KnowledgeMapModalProps> = ({
  open,
  onClose,
  onOpenExploreTopic,
  onOpenModels,
}) => {
  const { db } = useStore();
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [camera, setCamera] = useState<GraphCameraTransform>({ x: 0, y: 0, scale: 1 });
  const [isPanning, setIsPanning] = useState(false);

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  // Pointer tracking for unified mouse (right-drag / blank left-drag / middle-drag) & touch (1-finger pan, 2-finger pinch)
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragModeRef = useRef<'none' | 'pan' | 'pinch'>('none');
  const dragMovedRef = useRef(false);
  const lastPanPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    camX: number;
    camY: number;
    scale: number;
  } | null>(null);

  useBackLayer(open, onClose, 43);

  const graph = useMemo(
    () => buildGlobalKnowledgeGraph(db.explorations || [], db.mentalModels || []),
    [db.explorations, db.mentalModels]
  );

  const visibleNodes = useMemo(() => {
    if (domainFilter === 'ALL') return graph.nodes;
    return graph.nodes.filter((n) => n.domain === domainFilter);
  }, [graph.nodes, domainFilter]);

  const visibleClusters = useMemo(() => {
    if (domainFilter === 'ALL') return graph.clusters;
    return graph.clusters.filter((c) => c.domain === domainFilter);
  }, [graph.clusters, domainFilter]);

  const visibleIdSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => graph.edges.filter((e) => visibleIdSet.has(e.from) && visibleIdSet.has(e.to)),
    [graph.edges, visibleIdSet]
  );

  const nodeMap = useMemo(() => {
    const map = new Map<string, KnowledgeGraphNode>();
    for (const n of graph.nodes) map.set(n.id, n);
    return map;
  }, [graph.nodes]);

  const activeNode =
    (selectedId && visibleIdSet.has(selectedId) ? nodeMap.get(selectedId) : null) ||
    visibleNodes.find((n) => n.kind !== 'domain') ||
    visibleNodes[0] ||
    null;

  const fitToViewport = useCallback(() => {
    const el = canvasWrapRef.current;
    if (!el || visibleNodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padding = rect.width < 520 ? 32 : 52;
    setCamera(computeGraphFitTransform(visibleNodes, rect.width, rect.height, padding));
  }, [visibleNodes]);

  // Auto-fit when modal opens, domain filter switches, or viewport resizes
  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => fitToViewport());
    const el = canvasWrapRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        fitToViewport();
      });
      ro.observe(el);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [open, fitToViewport]);

  // Zoom around a viewport-local focal point (fx, fy)
  const zoomAroundPoint = useCallback((nextScaleRaw: number, fx: number, fy: number) => {
    setCamera((prev) => {
      const nextScale = clampScale(nextScaleRaw);
      if (nextScale === prev.scale) return prev;
      const ratio = nextScale / prev.scale;
      return {
        x: fx - (fx - prev.x) * ratio,
        y: fy - (fy - prev.y) * ratio,
        scale: nextScale,
      };
    });
  }, []);

  const zoomAtCenter = useCallback(
    (factor: number) => {
      const el = canvasWrapRef.current;
      const rect = el?.getBoundingClientRect();
      const cx = rect ? rect.width / 2 : 360;
      const cy = rect ? rect.height / 2 : 240;
      zoomAroundPoint(cameraRef.current.scale * factor, cx, cy);
    },
    [zoomAroundPoint]
  );

  // Non-passive wheel listener for smooth cursor-centered desktop zoom
  useEffect(() => {
    if (!open) return;
    const el = canvasWrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const fx = e.clientX - rect.left;
      const fy = e.clientY - rect.top;
      // Smooth exponential wheel zoom (supports both mouse wheel notches & trackpad pinch)
      const delta = Math.max(-180, Math.min(180, e.deltaY));
      const factor = Math.exp(-delta * 0.0018);
      zoomAroundPoint(cameraRef.current.scale * factor, fx, fy);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [open, zoomAroundPoint]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = canvasWrapRef.current;
    if (!el) return;

    // Mouse: allow right-click (button 2) anywhere, middle-click (button 1) anywhere,
    // or left-click (button 0) on blank canvas background to pan.
    if (e.pointerType === 'mouse') {
      const isNodeTarget = Boolean((e.target as HTMLElement | null)?.closest?.('.wl-kmap-node'));
      const canPan = e.button === 2 || e.button === 1 || (e.button === 0 && !isNodeTarget);
      if (!canPan) return;
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragModeRef.current = 'pan';
      dragMovedRef.current = false;
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      setIsPanning(true);
      return;
    }

    // Touch / Pen: support 1-finger pan and 2-finger pinch-to-zoom
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (activePointersRef.current.size === 1) {
      dragModeRef.current = 'pan';
      dragMovedRef.current = false;
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      setIsPanning(true);
    } else if (activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values()).slice(0, 2);
      const rect = el.getBoundingClientRect();
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      dragModeRef.current = 'pinch';
      dragMovedRef.current = true;
      pinchStartRef.current = {
        dist,
        midX,
        midY,
        camX: cameraRef.current.x,
        camY: cameraRef.current.y,
        scale: cameraRef.current.scale,
      };
      setIsPanning(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (dragModeRef.current === 'pinch' && activePointersRef.current.size >= 2 && pinchStartRef.current) {
      const el = canvasWrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pts = Array.from(activePointersRef.current.values()).slice(0, 2);
      const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const curMidX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const curMidY = (pts[0].y + pts[1].y) / 2 - rect.top;

      const start = pinchStartRef.current;
      const nextScale = clampScale(start.scale * (curDist / start.dist));
      const ratio = nextScale / start.scale;
      const nextX = curMidX - (start.midX - start.camX) * ratio;
      const nextY = curMidY - (start.midY - start.camY) * ratio;
      setCamera({ x: nextX, y: nextY, scale: nextScale });
      return;
    }

    if (dragModeRef.current === 'pan') {
      const dx = e.clientX - lastPanPosRef.current.x;
      const dy = e.clientY - lastPanPosRef.current.y;
      if (Math.hypot(dx, dy) > 4) {
        dragMovedRef.current = true;
      }
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      setCamera((prev) => ({
        ...prev,
        x: prev.x + dx,
        y: prev.y + dy,
      }));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 1) {
      const remaining = Array.from(activePointersRef.current.values())[0];
      dragModeRef.current = 'pan';
      pinchStartRef.current = null;
      lastPanPosRef.current = { x: remaining.x, y: remaining.y };
    } else if (activePointersRef.current.size === 0) {
      dragModeRef.current = 'none';
      pinchStartRef.current = null;
      setIsPanning(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  const focusId = hoverId || selectedId;

  return createPortal(
    <div
      className="wl-modal-backdrop"
      style={{ zIndex: 122 }}
      role="dialog"
      aria-modal="true"
      aria-label="全局知识地图"
      onClick={onClose}
    >
      <div className="wl-modal wl-kmap-modal" onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Network size={18} color="var(--accent)" />
            <strong style={{ fontSize: 15.5 }}>全局知识地图</strong>
            <span className="wl-mono-badge">
              {graph.domains.length} 领域 · {db.explorations.length} 探索 · {db.mentalModels.length} 模型
            </span>
          </div>
          <button type="button" className="wl-win-btn" onClick={onClose} aria-label="关闭知识地图">
            <X size={16} />
          </button>
        </div>

        <div className="wl-modal-body wl-kmap-body">
          <div className="wl-kmap-toolbar">
            <div className="wl-kmap-filters" role="tablist" aria-label="按领域筛选">
              <button
                type="button"
                role="tab"
                aria-selected={domainFilter === 'ALL'}
                className={`wl-check-pill ${domainFilter === 'ALL' ? 'wl-btn-soft' : ''}`}
                style={{ padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                onClick={() => setDomainFilter('ALL')}
              >
                全部领域
              </button>
              {graph.domains.map((dom) => (
                <button
                  key={dom}
                  type="button"
                  role="tab"
                  aria-selected={domainFilter === dom}
                  className={`wl-check-pill ${domainFilter === dom ? 'wl-btn-soft' : ''}`}
                  style={{ padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0 }}
                  onClick={() => setDomainFilter(dom)}
                >
                  {dom}
                </button>
              ))}
            </div>

            <div className="wl-kmap-zoom">
              <span className="wl-kmap-gesture-hint wl-hide-mobile">滚轮缩放 · 右键拖拽</span>
              <span className="wl-kmap-gesture-hint wl-show-mobile-inline">双指缩放 · 拖动浏览</span>
              <button
                type="button"
                className="wl-win-btn"
                onClick={() => zoomAtCenter(1 / 1.22)}
                title="缩小"
                aria-label="缩小图谱"
              >
                <ZoomOut size={14} />
              </button>
              <span className="wl-mono-num" style={{ fontSize: 12, minWidth: 42, textAlign: 'center' }}>
                {Math.round(camera.scale * 100)}%
              </span>
              <button
                type="button"
                className="wl-win-btn"
                onClick={() => zoomAtCenter(1.22)}
                title="放大"
                aria-label="放大图谱"
              >
                <ZoomIn size={14} />
              </button>
              <button
                type="button"
                className="wl-win-btn"
                onClick={fitToViewport}
                title="居中适配全图"
                aria-label="适应画布"
              >
                <Maximize2 size={13} />
              </button>
            </div>
          </div>

          {visibleNodes.length === 0 ? (
            <div className="wl-card" style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--ink-2)' }}>
              开启一个自由探索主题或收藏一张思维模型后，这里会自动织出你的个人知识地图。
            </div>
          ) : (
            <div
              ref={canvasWrapRef}
              className={`wl-kmap-canvas-wrap ${isPanning ? 'is-panning' : ''}`}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
            >
              <svg
                className="wl-kmap-svg"
                role="img"
                aria-label="探索主题与思维模型知识图谱"
              >
                <g transform={`translate(${camera.x.toFixed(1)}, ${camera.y.toFixed(1)}) scale(${camera.scale})`}>
                  {/* Subtle domain cluster aura rings */}
                  {visibleClusters.map((c) => (
                    <circle
                      key={`aura_${c.domain}`}
                      cx={c.cx}
                      cy={c.cy}
                      r={c.radius}
                      fill="var(--accent-soft)"
                      fillOpacity={0.22}
                      stroke="var(--rule-soft)"
                      strokeWidth={1.1 / Math.max(0.55, camera.scale)}
                      strokeDasharray="6 6"
                      pointerEvents="none"
                    />
                  ))}

                  {/* Edges */}
                  {visibleEdges.map((edge) => {
                    const a = nodeMap.get(edge.from);
                    const b = nodeMap.get(edge.to);
                    if (!a || !b) return null;
                    const lit = focusId && (edge.from === focusId || edge.to === focusId);
                    return (
                      <line
                        key={edge.id}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={lit ? 'var(--accent)' : edge.kind === 'linked' ? 'var(--ok)' : 'var(--rule)'}
                        strokeWidth={lit ? 2.4 : edge.kind === 'linked' ? 1.5 : 1.4}
                        strokeDasharray={edge.kind === 'linked' ? '5 4' : undefined}
                        opacity={focusId && !lit ? 0.25 : 0.85}
                      />
                    );
                  })}

                  {/* Nodes */}
                  {visibleNodes.map((node) => {
                    const selected = activeNode?.id === node.id;
                    const dimmed = Boolean(focusId && focusId !== node.id && !visibleEdges.some((e) => (e.from === focusId && e.to === node.id) || (e.to === focusId && e.from === node.id)));
                    const fill =
                      node.kind === 'domain'
                        ? 'var(--accent-soft)'
                        : node.kind === 'explore'
                          ? 'var(--sheet)'
                          : 'var(--ok-soft)';
                    const stroke =
                      selected
                        ? 'var(--accent)'
                        : node.kind === 'domain'
                          ? 'var(--accent)'
                          : node.kind === 'model'
                            ? 'var(--ok)'
                            : 'var(--rule-bold)';
                    const maxChars = node.kind === 'domain' ? 8 : 9;
                    const shortLabel =
                      node.label.length > maxChars ? `${node.label.slice(0, maxChars)}…` : node.label;

                    return (
                      <g
                        key={node.id}
                        className="wl-kmap-node"
                        transform={`translate(${node.x}, ${node.y})`}
                        opacity={dimmed ? 0.45 : 1}
                        onMouseEnter={() => setHoverId(node.id)}
                        onMouseLeave={() => setHoverId(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (dragMovedRef.current) return;
                          setSelectedId(node.id);
                        }}
                      >
                        <circle
                          r={node.radius + (selected ? 3.5 : 0)}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={selected ? 2.8 : 1.65}
                        />
                        <text
                          y={node.kind === 'domain' ? 4 : node.radius + 17}
                          textAnchor="middle"
                          fontSize={node.kind === 'domain' ? 12.5 : 11.5}
                          fontWeight={node.kind === 'domain' || selected ? 700 : 600}
                          fill="var(--ink)"
                          className="wl-kmap-label"
                        >
                          {shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
          )}

          {activeNode && (
            <div className="wl-kmap-inspector">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  <span className={`wl-tag ${activeNode.kind === 'model' ? 'ok' : 'accent'}`}>
                    {activeNode.kind === 'domain'
                      ? '知识领域'
                      : activeNode.kind === 'explore'
                        ? '自由探索'
                        : '思维模型'}
                  </span>
                  <strong style={{ fontSize: '0.96rem' }}>{activeNode.label}</strong>
                </div>
                <span style={{ fontSize: '0.82rem', color: 'var(--ink-2)' }}>{activeNode.subtitle}</span>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                {activeNode.exploreTopicId && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-primary wl-btn-sm"
                    onClick={() => {
                      onClose();
                      onOpenExploreTopic(activeNode.exploreTopicId!);
                    }}
                  >
                    <Compass size={14} />
                    <span>打开此探索主题</span>
                    <ArrowUpRight size={13} />
                  </button>
                )}
                {activeNode.kind === 'model' && !activeNode.exploreTopicId && onOpenModels && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft wl-btn-sm"
                    onClick={() => {
                      onClose();
                      onOpenModels();
                    }}
                  >
                    <BrainCircuit size={14} />
                    <span>前往思维模型库</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
