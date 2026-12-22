import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MessageSquareText,
  PanelRight,
  PictureInPicture2,
  Trash2,
  X,
} from './ShuQianIcons';
import { ConcreteSpeechLang, isForeignLanguageStudy } from '../core/speech/tts';
import { CheckBlock, SideBranch } from '../core/types';
import { MathInline, RichBlock } from './RichBlock';
import { AutoGrowComposer } from './AutoGrowComposer';
import { SpeakButton } from './SpeakButton';
import { TurnCheckGroup } from './TurnCheckGroup';
import { useAnimatedPresence } from './useAnimatedPresence';

const DOCK_SNAP_STOPS = [360, 480, 600] as const;

/**
 * Clamps docked branch drawer width and softly snaps near 360 / 480 / 600px (hold Alt to bypass snap).
 */
export function snapDockWidth(rawWidth: number, maxWidth: number, disableSnap = false): number {
  const safeMax = Math.max(320, maxWidth);
  const clamped = Math.min(safeMax, Math.max(320, Math.round(rawWidth)));
  if (disableSnap) return clamped;
  for (const stop of DOCK_SNAP_STOPS) {
    if (stop <= safeMax && Math.abs(clamped - stop) <= 12) {
      return stop;
    }
  }
  return clamped;
}

interface FloatRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FLOAT_RECT_STORAGE_KEY = 'shuqian_branch_float_rect';

function getInitialFloatRect(): FloatRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const fallback: FloatRect = {
    x: Math.max(24, vw - 384),
    y: 118,
    w: Math.min(364, Math.max(330, vw - 48)),
    h: Math.min(460, Math.max(360, vh - 172)),
  };
  try {
    const raw = localStorage.getItem(FLOAT_RECT_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<FloatRect>;
    if (typeof p.w !== 'number' || typeof p.h !== 'number') return fallback;
    const w = Math.min(Math.max(340, p.w), Math.max(360, vw - 24));
    const h = Math.min(Math.max(360, p.h), Math.max(380, vh - 130));
    const x = Math.min(Math.max(12, p.x ?? fallback.x), Math.max(12, vw - w - 12));
    const y = Math.min(Math.max(106, p.y ?? fallback.y), Math.max(106, vh - h - 12));
    return { x, y, w, h };
  } catch {
    return fallback;
  }
}

interface SideBranchDrawerProps {
  open?: boolean;
  branches: SideBranch[];
  activeBranchId: string | null;
  onSelectBranch: (id: string) => void;
  onCloseDrawer: () => void;
  onDeleteBranch: (id: string) => void;
  onToggleResolved: (id: string) => void;
  onSendInBranch: (branchId: string, text: string) => void;
  onStopStreaming?: () => void;
  streamingBranchId?: string | null;
  contextLang?: ConcreteSpeechLang;
  floating?: boolean;
  onToggleFloating?: () => void;
  dockWidth?: number;
  defaultDockWidth?: number;
  onResizeDockWidth?: (width: number) => void;
}

export const SideBranchDrawer: React.FC<SideBranchDrawerProps> = ({
  open = true,
  branches,
  activeBranchId,
  onSelectBranch,
  onCloseDrawer,
  onDeleteBranch,
  onToggleResolved,
  onSendInBranch,
  onStopStreaming,
  streamingBranchId,
  contextLang,
  floating = false,
  onToggleFloating,
  dockWidth = 368,
  defaultDockWidth = 368,
  onResizeDockWidth,
}) => {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevTopBranchIdRef = useRef<string | null>(branches[0]?.id ?? null);
  const prevActiveBranchIdRef = useRef<string | null>(activeBranchId);
  const [freshBranchId, setFreshBranchId] = useState<string | null>(null);
  const [draggingDock, setDraggingDock] = useState(false);
  const [liveDragWidth, setLiveDragWidth] = useState<number>(dockWidth);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const sheetDragStartYRef = useRef<number | null>(null);
  const sheetDraggedRef = useRef(false);
  const [floatRect, setFloatRect] = useState<FloatRect>(getInitialFloatRect);
  const floatRectRef = useRef(floatRect);
  floatRectRef.current = floatRect;
  const presence = useAnimatedPresence(open, '--motion-sheet-ms', 320);

  useEffect(() => {
    if (!presence.mounted) {
      setMobileExpanded(false);
    }
  }, [presence.mounted]);

  // Auto-scroll to top ONLY when a brand-new branch is prepended at index 0 (never during in-branch option clicks or streaming!)
  const topBranchId = branches[0]?.id ?? null;
  useEffect(() => {
    if (topBranchId && topBranchId !== prevTopBranchIdRef.current) {
      prevTopBranchIdRef.current = topBranchId;
      prevActiveBranchIdRef.current = topBranchId;
      setFreshBranchId(topBranchId);
      requestAnimationFrame(() => {
        listRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      });
      const timer = window.setTimeout(() => setFreshBranchId((cur) => (cur === topBranchId ? null : cur)), 1600);
      return () => window.clearTimeout(timer);
    }
    prevTopBranchIdRef.current = topBranchId;
  }, [topBranchId]);

  // Only scroll card into view when explicitly switching activeBranchId (e.g. clicking another branch card or badge)
  useEffect(() => {
    if (!activeBranchId || activeBranchId === prevActiveBranchIdRef.current) return;
    prevActiveBranchIdRef.current = activeBranchId;
    const cardEl = cardRefs.current.get(activeBranchId);
    if (cardEl) {
      requestAnimationFrame(() => {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  }, [activeBranchId]);

  // Keep floating window inside viewport on window resize
  useEffect(() => {
    if (!floating) return;
    const clampToViewport = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setFloatRect((prev) => {
        const w = Math.min(Math.max(340, prev.w), Math.max(360, vw - 24));
        const h = Math.min(Math.max(360, prev.h), Math.max(380, vh - 68));
        const x = Math.min(Math.max(12, prev.x), Math.max(12, vw - w - 12));
        const y = Math.min(Math.max(54, prev.y), Math.max(54, vh - h - 12));
        return { x, y, w, h };
      });
    };
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, [floating]);

  const dockDragCleanupRef = useRef<(() => void) | null>(null);
  const floatDragCleanupRef = useRef<(() => void) | null>(null);
  const latestDockWidthRef = useRef(dockWidth);
  latestDockWidthRef.current = dockWidth;

  useEffect(() => () => {
    dockDragCleanupRef.current?.();
    floatDragCleanupRef.current?.();
  }, []);

  const startDockResize = (e: React.MouseEvent) => {
    if (floating || !onResizeDockWidth) return;
    e.preventDefault();
    dockDragCleanupRef.current?.();
    const startX = e.clientX;
    const startW = dockWidth;
    setDraggingDock(true);
    setLiveDragWidth(dockWidth);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    const onMove = (mv: MouseEvent) => {
      const maxW = Math.min(680, Math.round(window.innerWidth * 0.56));
      const next = snapDockWidth(startW + (startX - mv.clientX), maxW, mv.altKey);
      latestDockWidthRef.current = next;
      setLiveDragWidth(next);
    };
    const cleanup = () => {
      setDraggingDock(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
      if (dockDragCleanupRef.current === cleanup) dockDragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      onResizeDockWidth(latestDockWidthRef.current);
    };
    dockDragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  };

  const startFloatDrag = (e: React.MouseEvent) => {
    if (!floating) return;
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    e.preventDefault();
    floatDragCleanupRef.current?.();
    const startX = e.clientX;
    const startY = e.clientY;
    const init = floatRectRef.current;
    document.body.style.userSelect = 'none';
    const onMove = (mv: MouseEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nextX = Math.min(Math.max(12, init.x + (mv.clientX - startX)), Math.max(12, vw - init.w - 12));
      const nextY = Math.min(Math.max(106, init.y + (mv.clientY - startY)), Math.max(106, vh - init.h - 12));
      setFloatRect((prev) => ({ ...prev, x: Math.round(nextX), y: Math.round(nextY) }));
    };
    const cleanup = () => {
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
      if (floatDragCleanupRef.current === cleanup) floatDragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      try {
        localStorage.setItem(FLOAT_RECT_STORAGE_KEY, JSON.stringify(floatRectRef.current));
      } catch {
        // Ignore storage failure
      }
    };
    floatDragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  };

  const startFloatResize = (e: React.MouseEvent) => {
    if (!floating) return;
    e.preventDefault();
    e.stopPropagation();
    floatDragCleanupRef.current?.();
    const startX = e.clientX;
    const startY = e.clientY;
    const init = floatRectRef.current;
    document.body.style.userSelect = 'none';
    const onMove = (mv: MouseEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const nextW = Math.min(Math.min(820, vw - init.x - 12), Math.max(340, init.w + (mv.clientX - startX)));
      const nextH = Math.min(vh - init.y - 12, Math.max(360, init.h + (mv.clientY - startY)));
      setFloatRect((prev) => ({ ...prev, w: Math.round(nextW), h: Math.round(nextH) }));
    };
    const cleanup = () => {
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
      if (floatDragCleanupRef.current === cleanup) floatDragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      try {
        localStorage.setItem(FLOAT_RECT_STORAGE_KEY, JSON.stringify(floatRectRef.current));
      } catch {
        // Ignore storage failure
      }
    };
    floatDragCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  };

  const submitDraft = (branchId: string) => {
    const txt = (drafts[branchId] || '').trim();
    if (!txt || streamingBranchId) return;
    setDrafts((prev) => ({ ...prev, [branchId]: '' }));
    onSendInBranch(branchId, txt);
  };

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    sheetDragStartYRef.current = e.clientY;
    sheetDraggedRef.current = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (sheetDragStartYRef.current === null) return;
    const dy = e.clientY - sheetDragStartYRef.current;
    sheetDragStartYRef.current = null;
    if (dy < -32) {
      sheetDraggedRef.current = true;
      setMobileExpanded(true);
    } else if (dy > 40) {
      sheetDraggedRef.current = true;
      if (mobileExpanded) setMobileExpanded(false);
      else onCloseDrawer();
    }
  };

  if (!presence.mounted) return null;

  return (
    <>
      {!floating && (
        <div
          className="wl-mobile-branch-backdrop"
          data-motion-state={presence.state}
          aria-hidden="true"
          onClick={onCloseDrawer}
        />
      )}
      <aside
        className={`wl-branch-pane ${floating ? 'is-floating' : ''} ${mobileExpanded ? 'is-mobile-expanded' : ''}`}
        data-motion-state={presence.state}
        aria-label="侧栏并行追问"
        style={
          floating
            ? {
                left: floatRect.x,
                top: floatRect.y,
                width: floatRect.w,
                height: floatRect.h,
              }
            : undefined
        }
      >
        {!floating && (
          <div className="wl-mobile-sheet-grabber-wrap">
            <button
              type="button"
              className="wl-mobile-sheet-grabber"
              aria-label={mobileExpanded ? '收回到半屏高度' : '展开侧栏至 82% 屏高'}
              title={mobileExpanded ? '轻点恢复半屏，下拉收起' : '轻点或上滑展开侧栏'}
              onPointerDown={handleSheetPointerDown}
              onPointerUp={handleSheetPointerUp}
              onClick={() => {
                if (sheetDraggedRef.current) {
                  sheetDraggedRef.current = false;
                  return;
                }
                setMobileExpanded((v) => !v);
              }}
            >
              <span className="wl-mobile-sheet-pill" aria-hidden="true" />
            </button>
          </div>
        )}
      {!floating && onResizeDockWidth && (
        <div
          className={`wl-branch-resizer ${draggingDock ? 'is-dragging' : ''}`}
          title="左右拖动调节侧栏宽度（靠近 360 / 480 / 600px 自动吸附 · 双击恢复默认）"
          onMouseDown={startDockResize}
          onDoubleClick={() => onResizeDockWidth(defaultDockWidth)}
          role="separator"
          aria-orientation="vertical"
          aria-label="拖动调节侧栏宽度，双击恢复默认"
        >
          <span className="wl-branch-resizer-grip" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {draggingDock && <span className="wl-branch-width-badge">{liveDragWidth}px</span>}
        </div>
      )}

      <div
        className="wl-pane-header"
        onMouseDown={floating ? startFloatDrag : undefined}
        title={floating ? '按住标题栏可拖动浮窗位置' : undefined}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 14 }}>
          <MessageSquareText size={16} color="var(--accent)" />
          <span>侧栏并行问答 ({branches.length})</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {!floating && (
            <button
              type="button"
              className="wl-win-btn wl-mobile-only-btn"
              onClick={() => setMobileExpanded((v) => !v)}
              title={mobileExpanded ? '恢复半屏高度' : '展开更高视野'}
              aria-label={mobileExpanded ? '恢复半屏高度' : '展开更高视野'}
            >
              {mobileExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
            </button>
          )}
          {onToggleFloating && (
            <button
              type="button"
              className="wl-win-btn wl-branch-float-btn"
              onClick={onToggleFloating}
              title={floating ? '停靠回右侧栏' : '弹出为可拖动小浮窗'}
            >
              {floating ? <PanelRight size={14} /> : <PictureInPicture2 size={14} />}
            </button>
          )}
          <button type="button" className="wl-win-btn" onClick={onCloseDrawer} title="收起侧栏">
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="wl-branch-list" ref={listRef}>
        {branches.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--ink-3)', fontSize: 13.5 }}>
            在原题或任意讲解中<strong>鼠标划选一段文字</strong>，即可在这里弹出独立小卡追问，完全不打断主线解题节奏。
          </div>
        ) : (
          branches.map((branch) => {
            const isActive = branch.id === activeBranchId;
            const isStreaming = streamingBranchId === branch.id;
            const draft = drafts[branch.id] || '';
            return (
              <div
                key={branch.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(branch.id, el);
                  else cardRefs.current.delete(branch.id);
                }}
                className={`wl-branch-card ${isActive ? 'active' : ''} ${freshBranchId === branch.id ? 'is-fresh' : ''}`}
                onClick={() => onSelectBranch(branch.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div className="wl-branch-quote" title={branch.anchorText} style={{ flex: 1 }}>
                    “<MathInline text={branch.anchorText} foreignLang={contextLang} />”
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    {isForeignLanguageStudy(contextLang) && (
                      <SpeakButton
                        id={`branch-quote-${branch.id}`}
                        text={branch.anchorText}
                        overrideLang={contextLang}
                        contextLang={contextLang}
                        compact
                      />
                    )}
                    <button
                      className="wl-win-btn"
                      title={branch.resolved ? '已弄懂（点击取消）' : '标记已弄懂'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleResolved(branch.id);
                      }}
                      style={{ color: branch.resolved ? 'var(--ok)' : 'var(--ink-3)' }}
                    >
                      <CheckCircle2 size={15} />
                    </button>
                    <button
                      className="wl-win-btn"
                      title="删除这条侧栏问答"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBranch(branch.id);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Branch turns */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {branch.turns.map((turn, turnIdx) => {
                    if (turn.role === 'user') {
                      return (
                        <div
                          key={turn.id}
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: 'var(--accent-hover)',
                            background: 'var(--accent-soft)',
                            padding: '6px 10px',
                            borderRadius: 10,
                          }}
                        >
                          问：<MathInline text={turn.userText || ''} foreignLang={contextLang} />
                        </div>
                      );
                    }
                    const nextTurn = branch.turns[turnIdx + 1];
                    const answeredUserText = nextTurn?.role === 'user' ? nextTurn.userText : undefined;
                    const isAnswered =
                      Boolean(nextTurn && nextTurn.role === 'user') ||
                      (Boolean(branch.resolved) && turnIdx === branch.turns.length - 1);
                    const nonCheckBlocks = turn.blocks.filter((b) => b.t !== 'check');
                    const checkBlocks = turn.blocks.filter((b): b is CheckBlock => b.t === 'check');
                    return (
                      <div key={turn.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {turn.error && <div style={{ fontSize: 13, color: 'var(--err)' }}>{turn.error}</div>}
                        {turn.blocks.length === 0 && turn.streaming ? (
                          <div className="wl-pulse" style={{ fontSize: 13, color: 'var(--ink-3)' }}>
                            正在为你简短拆解这个概念...
                          </div>
                        ) : (
                          <>
                            {nonCheckBlocks.map((block, bIdx) => (
                              <RichBlock
                                key={`${turn.id}_nb_${bIdx}`}
                                block={block}
                                compact
                                contextLang={contextLang}
                                disabled={Boolean(streamingBranchId)}
                              />
                            ))}
                            {checkBlocks.length > 0 && (
                              <TurnCheckGroup
                                compact
                                turnId={turn.id}
                                checks={checkBlocks}
                                isAnswered={isAnswered}
                                answeredUserText={answeredUserText}
                                disabled={Boolean(streamingBranchId) || Boolean(turn.streaming)}
                                contextLang={contextLang}
                                onSubmitAnswers={(reply) => {
                                  const isCloseOnly =
                                    (reply.includes('合上') || reply.includes('回主线')) &&
                                    !reply.includes('\n') &&
                                    !reply.includes('、');
                                  if (isCloseOnly) {
                                    onToggleResolved(branch.id);
                                  } else {
                                    onSendInBranch(branch.id, reply);
                                  }
                                }}
                              />
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Inline mini follow-up box */}
                <div
                  style={{
                    paddingTop: 6,
                    borderTop: '1px dashed var(--rule-soft)',
                  }}
                >
                  <AutoGrowComposer
                    compact
                    value={draft}
                    onChange={(next) => setDrafts((prev) => ({ ...prev, [branch.id]: next }))}
                    onSubmit={() => submitDraft(branch.id)}
                    placeholder="就这个词继续追问..."
                    ariaLabel="就这个词继续追问"
                    disabled={Boolean(streamingBranchId)}
                    streaming={isStreaming}
                    onStop={onStopStreaming}
                    stopTitle="停止"
                    sendTitle="追问"
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {floating && (
        <div
          className="wl-branch-float-resizer"
          onMouseDown={startFloatResize}
          title="拖动调节浮窗大小"
          aria-hidden="true"
        />
      )}
    </aside>
    </>
  );
};
