import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SpringPillBg } from './SpringPillBg';
import {
  ArrowUpRight,
  BrainCircuit,
  ChevronDown,
  Compass,
  Loader2,
  Maximize2,
  Network,
  RotateCcw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from './ShuQianIcons';
import { completeChatOnce } from '../core/ai/client';
import { useBackLayer } from '../core/navigation/back-stack';
import {
  buildGlobalKnowledgeGraph,
  buildKnowledgeMapAiPrompt,
  computeGraphFitTransform,
  computeInitialKnowledgeCamera,
  GraphCameraTransform,
  KnowledgeGraphEdge,
  KnowledgeGraphNode,
  KnowledgeLinkedRecord,
  parseKnowledgeMapAiResponse,
} from '../core/pedagogy/knowledge-map';
import { useStore } from '../core/store/store';
import { useAnimatedPresence } from './useAnimatedPresence';
import type { KnowledgeMapAiCache } from '../core/types';

export interface KnowledgeMapModalProps {
  open: boolean;
  onClose: () => void;
  onOpenExploreTopic: (topicId: string) => void;
  onOpenModels?: () => void;
}

const MIN_SCALE = 0.14;
const MAX_SCALE = 2.8;
const DETAIL_LOD_SCALE = 0.48;

function clampScale(s: number): number {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(s.toFixed(4))));
}

function buildCurvedBridgePath(a: KnowledgeGraphNode, b: KnowledgeGraphNode): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const lift = Math.min(90, Math.max(24, len * 0.14));
  const cx = mx - (dy / len) * lift;
  const cy = my + (dx / len) * lift;
  return `M ${a.x} ${a.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}`;
}

export const KnowledgeMapModal: React.FC<KnowledgeMapModalProps> = ({
  open,
  onClose,
  onOpenExploreTopic,
  onOpenModels,
}) => {
  const { db, updateKnowledgeMapCache } = useStore();
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [domainMenuOpen, setDomainMenuOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRecordIdx, setSelectedRecordIdx] = useState(0);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [camera, setCamera] = useState<GraphCameraTransform>({ x: 0, y: 0, scale: 1 });
  const [isPanning, setIsPanning] = useState(false);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [undoSnapshot, setUndoSnapshot] = useState<{
    hasSnapshot: boolean;
    cache: KnowledgeMapAiCache | undefined;
  }>({ hasSnapshot: false, cache: undefined });

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  // Pointer tracking for unified mouse & touch pan/pinch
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
    () =>
      buildGlobalKnowledgeGraph(db.explorations || [], db.mentalModels || [], {
        aiCache: db.knowledgeMapCache,
      }),
    [db.explorations, db.mentalModels, db.knowledgeMapCache]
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

  useEffect(() => {
    setSelectedRecordIdx(0);
  }, [activeNode?.id]);

  const activeRecord: KnowledgeLinkedRecord | null = useMemo(() => {
    if (!activeNode || !activeNode.records.length) return null;
    return activeNode.records[selectedRecordIdx] || activeNode.records[0] || null;
  }, [activeNode, selectedRecordIdx]);

  const activeBridges = useMemo(() => {
    if (!activeNode) return [] as Array<{ edge: KnowledgeGraphEdge; peer: KnowledgeGraphNode }>;
    const list: Array<{ edge: KnowledgeGraphEdge; peer: KnowledgeGraphNode }> = [];
    for (const e of visibleEdges) {
      if (e.kind !== 'bridge') continue;
      if (e.from === activeNode.id && nodeMap.has(e.to)) {
        list.push({ edge: e, peer: nodeMap.get(e.to)! });
      } else if (e.to === activeNode.id && nodeMap.has(e.from)) {
        list.push({ edge: e, peer: nodeMap.get(e.from)! });
      }
    }
    return list;
  }, [activeNode, visibleEdges, nodeMap]);

  const fitAllToViewport = useCallback(() => {
    const el = canvasWrapRef.current;
    if (!el || visibleNodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padding = rect.width < 520 ? 32 : 52;
    setCamera(computeGraphFitTransform(visibleNodes, rect.width, rect.height, padding));
  }, [visibleNodes]);

  const fitInitialCamera = useCallback(() => {
    const el = canvasWrapRef.current;
    if (!el || visibleNodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const padding = rect.width < 520 ? 32 : 52;
    setCamera(
      computeInitialKnowledgeCamera(graph, visibleNodes, rect.width, rect.height, domainFilter, padding)
    );
  }, [graph, visibleNodes, domainFilter]);

  useEffect(() => {
    if (!open) {
      aiAbortRef.current?.abort();
      setDomainMenuOpen(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => fitInitialCamera());
    const el = canvasWrapRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        fitInitialCamera();
      });
      ro.observe(el);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [open, fitInitialCamera]);

  useEffect(() => {
    if (!domainMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDomainMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [domainMenuOpen]);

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

  useEffect(() => {
    if (!open) return;
    const el = canvasWrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const fx = e.clientX - rect.left;
      const fy = e.clientY - rect.top;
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

  const provider = db.settings.mainProvider;
  const aiReady =
    Boolean(provider.apiKey.trim()) ||
    provider.baseUrl.includes('127.0.0.1') ||
    provider.baseUrl.includes('localhost');

  const handleSmartOrganize = async () => {
    if (aiBusy) return;
    if (!aiReady) {
      setAiNotice('请先在「设置 → AI 模型与识题」配置模型后，即可一键整理跨领域关联。');
      return;
    }
    const prevSnapshot = db.knowledgeMapCache ? structuredClone(db.knowledgeMapCache) : undefined;
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    setAiBusy(true);
    setAiNotice('');
    try {
      const raw = await completeChatOnce({
        provider: { ...provider, temperature: 0.2 },
        messages: buildKnowledgeMapAiPrompt(db.explorations || [], db.mentalModels || []),
        jsonMode: true,
        maxTokens: 1800,
        signal: ctrl.signal,
      });
      ctrl.signal.throwIfAborted();
      const nextCache = parseKnowledgeMapAiResponse(raw);
      setUndoSnapshot({ hasSnapshot: true, cache: prevSnapshot });
      updateKnowledgeMapCache(nextCache);
      const countAssigned = Object.keys(nextCache.assignments).length;
      const countBridges = nextCache.bridges.length;
      setAiNotice(`已完成智能归类：校准 ${countAssigned} 项大域归属，织入 ${countBridges} 条跨界连桥。`);
    } catch (err) {
      if (!ctrl.signal.aborted && (err as Error)?.name !== 'AbortError') {
        setAiNotice((err as Error).message || '智能归类整理失败，请稍后重试。');
      }
    } finally {
      if (aiAbortRef.current === ctrl) {
        aiAbortRef.current = null;
        setAiBusy(false);
      }
    }
  };

  const handleUndoOrganize = () => {
    if (!undoSnapshot.hasSnapshot) return;
    updateKnowledgeMapCache(undoSnapshot.cache);
    setUndoSnapshot({ hasSnapshot: false, cache: undefined });
    setAiNotice('已恢复整理前的领域映射。');
  };

  const modalPresence = useAnimatedPresence(open, '--motion-modal-ms', 260);
  const domainMenuPresence = useAnimatedPresence(domainMenuOpen, '--motion-popover-ms', 200);

  if (!modalPresence.mounted || typeof document === 'undefined') return null;

  const focusId = hoverId || selectedId;
  const showLeafLabels = camera.scale >= DETAIL_LOD_SCALE;
  const domainLabelScaleComp =
    camera.scale < DETAIL_LOD_SCALE
      ? Math.min(1.55, Math.max(1, 0.56 / Math.max(0.2, camera.scale)))
      : 1;

  const inspectTopicId = activeRecord?.exploreTopicId || activeNode?.exploreTopicId;
  const inspectIsModel = activeRecord ? activeRecord.nodeKind === 'model' : activeNode?.kind === 'model';

  return createPortal(
    <div
      className="wl-modal-backdrop"
      data-motion-state={modalPresence.state}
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
            <span className="wl-mono-badge wl-mono-num">
              {graph.domains.length} 大域 · {db.explorations.length} 探索 · {db.mentalModels.length} 模型
            </span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-xs"
              disabled={aiBusy || (db.explorations.length === 0 && db.mentalModels.length === 0)}
              onClick={() => void handleSmartOrganize()}
              title="用 AI 梳理碎片领域并发现跨学科关联"
            >
              {aiBusy ? <Loader2 size={13} className="wl-pulse" /> : <Sparkles size={13} />}
              <span>{aiBusy ? '整理中…' : '智能归类整理'}</span>
            </button>
            {undoSnapshot.hasSnapshot && (
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-xs"
                onClick={handleUndoOrganize}
                title="撤销刚才的智能归类"
              >
                <RotateCcw size={13} />
                <span>撤销</span>
              </button>
            )}
            <button type="button" className="wl-win-btn" onClick={onClose} aria-label="关闭知识地图">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="wl-modal-body wl-kmap-body">
          {aiNotice && (
            <div className="wl-kmap-notice" role="status">
              <span>{aiNotice}</span>
              <button
                type="button"
                className="wl-win-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => setAiNotice('')}
                aria-label="关闭提示"
              >
                <X size={12} />
              </button>
            </div>
          )}

          <div className="wl-kmap-toolbar">
            <div className="wl-kmap-domain-dropdown" ref={dropdownRef}>
              <button
                type="button"
                className="wl-kmap-dropdown-trigger"
                aria-expanded={domainMenuOpen}
                aria-haspopup="listbox"
                onClick={() => setDomainMenuOpen((v) => !v)}
              >
                <span>{domainFilter === 'ALL' ? `全部领域 (${graph.domains.length})` : domainFilter}</span>
                <ChevronDown size={13} />
              </button>
              {domainMenuPresence.mounted && (
                <div
                  className="wl-kmap-dropdown-menu"
                  data-motion-state={domainMenuPresence.state}
                  role="listbox"
                  aria-label="选择知识大域"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={domainFilter === 'ALL'}
                    className={`wl-kmap-dropdown-item ${domainFilter === 'ALL' ? 'is-active' : ''}`}
                    onClick={() => {
                      setDomainFilter('ALL');
                      setDomainMenuOpen(false);
                    }}
                  >
                    <span>全部领域</span>
                    <span className="wl-mono-num" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                      {db.explorations.length + db.mentalModels.length}
                    </span>
                  </button>
                  {graph.clusters.map((c) => (
                    <button
                      key={c.domain}
                      type="button"
                      role="option"
                      aria-selected={domainFilter === c.domain}
                      className={`wl-kmap-dropdown-item ${domainFilter === c.domain ? 'is-active' : ''}`}
                      onClick={() => {
                        setDomainFilter(c.domain);
                        setDomainMenuOpen(false);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                        <span
                          className="wl-kmap-dom-dot"
                          style={{ background: `var(--kmap-dom-${c.paletteIndex})` }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.domain}
                        </span>
                      </span>
                      <span className="wl-mono-num" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                        {c.itemCount}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="wl-kmap-filters-shell">
              <div className="wl-kmap-filters" role="tablist" aria-label="按大域快捷筛选">
                <button
                  type="button"
                  role="tab"
                  aria-selected={domainFilter === 'ALL'}
                  className={`wl-kmap-filter-pill ${domainFilter === 'ALL' ? 'is-active' : ''}`}
                  onClick={() => setDomainFilter('ALL')}
                >
                  {domainFilter === 'ALL' && (
                    <SpringPillBg layoutId="wl-kmap-domain-filter-bg" className="wl-kmap-filter-pill-bg" />
                  )}
                  <span>全部</span>
                </button>
                {graph.clusters.map((c) => (
                  <button
                    key={c.domain}
                    type="button"
                    role="tab"
                    aria-selected={domainFilter === c.domain}
                    className={`wl-kmap-filter-pill ${domainFilter === c.domain ? 'is-active' : ''}`}
                    onClick={() => setDomainFilter(c.domain)}
                  >
                    {domainFilter === c.domain && (
                      <SpringPillBg layoutId="wl-kmap-domain-filter-bg" className="wl-kmap-filter-pill-bg" />
                    )}
                    <span
                      className="wl-kmap-dom-dot"
                      style={{ background: `var(--kmap-dom-${c.paletteIndex})` }}
                    />
                    <span>{c.domain}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="wl-kmap-zoom">
              <span className="wl-kmap-gesture-hint wl-hide-mobile">
                {showLeafLabels ? '细节视图 · 滚轮缩放' : '星团概览 · 放大看词条'}
              </span>
              <span className="wl-kmap-gesture-hint wl-show-mobile-inline">双指缩放</span>
              <button
                type="button"
                className="wl-win-btn"
                onClick={() => zoomAtCenter(1 / 1.24)}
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
                onClick={() => zoomAtCenter(1.24)}
                title="放大"
                aria-label="放大图谱"
              >
                <ZoomIn size={14} />
              </button>
              <button
                type="button"
                className="wl-win-btn"
                onClick={fitAllToViewport}
                title="全览全部星团"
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
                  {/* Domain Star Cluster Auras */}
                  {visibleClusters.map((c) => {
                    const domColor = `var(--kmap-dom-${c.paletteIndex})`;
                    return (
                      <circle
                        key={`aura_${c.domain}`}
                        cx={c.cx}
                        cy={c.cy}
                        r={c.radius}
                        style={{
                          fill: `color-mix(in srgb, ${domColor} 11%, transparent)`,
                          stroke: `color-mix(in srgb, ${domColor} 38%, var(--rule))`,
                        }}
                        strokeWidth={1.3 / Math.max(0.5, camera.scale)}
                        strokeDasharray="6 5"
                        pointerEvents="none"
                      />
                    );
                  })}

                  {/* Cluster, Linked & Cross-Domain Bridge Edges */}
                  {visibleEdges.map((edge) => {
                    const a = nodeMap.get(edge.from);
                    const b = nodeMap.get(edge.to);
                    if (!a || !b) return null;
                    const lit = Boolean(focusId && (edge.from === focusId || edge.to === focusId));
                    if (edge.kind === 'bridge') {
                      return (
                        <path
                          key={edge.id}
                          d={buildCurvedBridgePath(a, b)}
                          fill="none"
                          stroke={lit ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 72%, var(--rule-bold))'}
                          strokeWidth={(lit ? 2.6 : 1.75) / Math.max(0.65, camera.scale)}
                          strokeDasharray="6 4"
                          opacity={focusId && !lit ? 0.45 : 0.88}
                        />
                      );
                    }
                    const strokeColor = lit
                      ? `var(--kmap-dom-${a.paletteIndex})`
                      : edge.kind === 'linked'
                        ? 'var(--ok)'
                        : `color-mix(in srgb, var(--kmap-dom-${a.paletteIndex}) 36%, var(--rule))`;
                    return (
                      <line
                        key={edge.id}
                        x1={a.x}
                        y1={a.y}
                        x2={b.x}
                        y2={b.y}
                        stroke={strokeColor}
                        strokeWidth={lit ? 2.3 : edge.kind === 'linked' ? 1.5 : 1.25}
                        strokeDasharray={edge.kind === 'linked' ? '5 4' : undefined}
                        opacity={focusId && !lit ? 0.2 : edge.kind === 'cluster' ? 0.72 : 0.85}
                      />
                    );
                  })}

                  {/* Nodes */}
                  {visibleNodes.map((node) => {
                    const selected = activeNode?.id === node.id;
                    const connected =
                      !focusId ||
                      focusId === node.id ||
                      visibleEdges.some(
                        (e) =>
                          (e.from === focusId && e.to === node.id) ||
                          (e.to === focusId && e.from === node.id)
                      );
                    const domColor = `var(--kmap-dom-${node.paletteIndex})`;
                    const fill =
                      node.kind === 'domain'
                        ? `color-mix(in srgb, ${domColor} 22%, var(--sheet))`
                        : node.kind === 'model'
                          ? `color-mix(in srgb, var(--ok) 14%, var(--sheet))`
                          : `color-mix(in srgb, ${domColor} 8%, var(--sheet))`;
                    const stroke = selected
                      ? 'var(--accent)'
                      : node.kind === 'domain'
                        ? domColor
                        : node.kind === 'model'
                          ? 'var(--ok)'
                          : `color-mix(in srgb, ${domColor} 58%, var(--rule-bold))`;
                    const maxChars = node.kind === 'domain' ? 7 : 9;
                    const shortLabel =
                      node.label.length > maxChars ? `${node.label.slice(0, maxChars)}…` : node.label;

                    const leafLabelVisible =
                      node.kind === 'domain' ||
                      showLeafLabels ||
                      hoverId === node.id ||
                      selectedId === node.id;

                    return (
                      <g
                        key={node.id}
                        className="wl-kmap-node"
                        transform={`translate(${node.x}, ${node.y})`}
                        opacity={!connected ? 0.36 : 1}
                        onMouseEnter={() => setHoverId(node.id)}
                        onMouseLeave={() => setHoverId(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (dragMovedRef.current) return;
                          setSelectedId(node.id);
                        }}
                      >
                        {node.kind === 'domain' ? (
                          (() => {
                            const pillW = Math.max(78, shortLabel.length * 14 + 26);
                            const pillH = 44;
                            return (
                              <g transform={`scale(${domainLabelScaleComp.toFixed(3)})`}>
                                <rect
                                  x={-pillW / 2}
                                  y={-pillH / 2}
                                  width={pillW}
                                  height={pillH}
                                  rx={pillH / 2}
                                  fill={fill}
                                  stroke={stroke}
                                  strokeWidth={selected ? 2.6 : 1.95}
                                />
                                <text
                                  y={-3}
                                  textAnchor="middle"
                                  fontSize={12}
                                  fontWeight={700}
                                  fill="var(--ink)"
                                  className="wl-kmap-label"
                                >
                                  {shortLabel}
                                </text>
                                <text
                                  y={13}
                                  textAnchor="middle"
                                  fontSize={10}
                                  fontWeight={600}
                                  fill="var(--ink-2)"
                                  className="wl-kmap-label wl-mono-num"
                                >
                                  {node.mergeCount} 项
                                </text>
                              </g>
                            );
                          })()
                        ) : (
                          <circle
                            r={node.radius + (selected ? 3.5 : 0)}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={selected ? 2.8 : 1.65}
                          />
                        )}
                        {node.kind !== 'domain' && (
                          <text
                            y={node.radius + 17}
                            textAnchor="middle"
                            fontSize={11.5}
                            fontWeight={selected ? 700 : 600}
                            fill="var(--ink)"
                            className="wl-kmap-label"
                            style={{ opacity: leafLabelVisible ? 1 : 0, transition: 'opacity 180ms ease' }}
                          >
                            {shortLabel}
                          </text>
                        )}
                        {node.kind !== 'domain' && node.mergeCount > 1 && (
                          <g transform={`translate(${Math.round(node.radius * 0.78)}, ${-Math.round(node.radius * 0.78)})`}>
                            <rect
                              x={-11}
                              y={-8}
                              width={22}
                              height={16}
                              rx={8}
                              fill={domColor}
                              stroke="var(--sheet)"
                              strokeWidth={1.5}
                            />
                            <text
                              y={3.5}
                              textAnchor="middle"
                              fontSize={9.5}
                              fontWeight={700}
                              fill="#FFFFFF"
                              className="wl-mono-num"
                            >
                              ×{node.mergeCount}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
          )}

          {activeNode && (
            <div className="wl-kmap-inspector">
              <div className="wl-kmap-inspector-info">
                <div className="wl-kmap-inspector-head">
                  <strong className="wl-kmap-inspector-title">{activeNode.label}</strong>
                  <div className="wl-kmap-inspector-tags">
                    <span
                      className="wl-kmap-dom-tag"
                      style={{
                        borderColor: `color-mix(in srgb, var(--kmap-dom-${activeNode.paletteIndex}) 45%, var(--rule))`,
                        background: `color-mix(in srgb, var(--kmap-dom-${activeNode.paletteIndex}) 14%, var(--sheet))`,
                        color: 'var(--ink)',
                      }}
                    >
                      <span
                        className="wl-kmap-dom-dot"
                        style={{ background: `var(--kmap-dom-${activeNode.paletteIndex})` }}
                      />
                      <span>{activeNode.domain}</span>
                    </span>
                    <span className={`wl-tag ${activeNode.kind === 'model' ? 'ok' : 'accent'}`}>
                      {activeNode.kind === 'domain'
                        ? '知识大域'
                        : activeNode.kind === 'explore'
                          ? '自由探索'
                          : '思维模型'}
                    </span>
                    {activeNode.kind !== 'domain' && activeNode.mergeCount > 1 && (
                      <span className="wl-mono-badge wl-mono-num">×{activeNode.mergeCount} 同名聚合</span>
                    )}
                  </div>
                </div>

                <span className="wl-kmap-inspector-sub">
                  {activeRecord ? activeRecord.subtitle : activeNode.subtitle}
                </span>

                {activeNode.records.length > 1 && (
                  <div className="wl-kmap-record-pills" role="tablist" aria-label="同主题关联记录">
                    {activeNode.records.map((rec, idx) => {
                      const baseLabel = `${rec.nodeKind === 'explore' ? '探索' : '模型'}${rec.subTag ? ` · ${rec.subTag}` : ''}`;
                      const duplicateCount = activeNode.records.filter(
                        (other) =>
                          `${other.nodeKind === 'explore' ? '探索' : '模型'}${other.subTag ? ` · ${other.subTag}` : ''}` ===
                          baseLabel
                      ).length;
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          role="tab"
                          aria-selected={idx === selectedRecordIdx}
                          className={`wl-kmap-record-pill ${idx === selectedRecordIdx ? 'is-active' : ''}`}
                          onClick={() => setSelectedRecordIdx(idx)}
                        >
                          <span>{rec.nodeKind === 'explore' ? '探索' : '模型'}</span>
                          {rec.subTag && <span style={{ opacity: 0.78 }}>· {rec.subTag}</span>}
                          {duplicateCount > 1 && (
                            <span className="wl-mono-num" style={{ opacity: 0.7 }}>
                              #{idx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeBridges.length > 0 && (
                  <div className="wl-kmap-bridge-line">
                    <Sparkles size={12} color="var(--accent)" />
                    <span>
                      跨界关联：
                      {activeBridges
                        .slice(0, 2)
                        .map(({ edge, peer }) =>
                          edge.reason ? `${peer.label}（${edge.reason}）` : `${peer.label}（${peer.domain}）`
                        )
                        .join(' · ')}
                    </span>
                  </div>
                )}
              </div>

              <div className="wl-kmap-inspector-actions">
                {inspectTopicId && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-primary wl-btn-sm"
                    onClick={() => {
                      onClose();
                      onOpenExploreTopic(inspectTopicId);
                    }}
                  >
                    <Compass size={14} />
                    <span>打开此探索主题</span>
                    <ArrowUpRight size={13} />
                  </button>
                )}
                {inspectIsModel && !inspectTopicId && onOpenModels && (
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
