import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Check, Crop, RotateCcw, X, ZoomIn, ZoomOut } from './ShuQianIcons';
import { SpringPillBg } from './SpringPillBg';
import { useBackLayer } from '../core/navigation/back-stack';
import { isMobileNative } from '../core/platform';

export interface WallpaperCropModalProps {
  open: boolean;
  imageSrc: string | null;
  fileName?: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

export type AspectMode = 'viewport' | '16:9' | '16:10' | 'phone-20' | 'phone-195' | 'tablet-32' | 'tablet-43';

export interface CropPresetOption {
  id: AspectMode;
  label: string;
}

export function getCropPresets(isMobileOrTablet: boolean): CropPresetOption[] {
  if (isMobileOrTablet) {
    return [
      { id: 'viewport', label: '匹配当前屏幕' },
      { id: 'phone-20', label: '手机 9:20' },
      { id: 'phone-195', label: '手机 9:19.5' },
      { id: 'tablet-32', label: '平板 3:2' },
      { id: 'tablet-43', label: '平板 4:3' },
    ];
  }
  return [
    { id: '16:9', label: '16:9 宽屏' },
    { id: '16:10', label: '16:10 笔记本' },
    { id: 'viewport', label: '匹配当前窗口' },
  ];
}

export function resolveCropAspect(
  mode: AspectMode,
  flipped: boolean,
  viewportW = 1280,
  viewportH = 720
): number {
  const safeH = Math.max(320, viewportH);
  const rawViewport = Math.min(2.4, Math.max(0.38, viewportW / safeH));
  if (mode === 'viewport') return rawViewport;

  let base: number;
  switch (mode) {
    case '16:9':
      base = 16 / 9;
      break;
    case '16:10':
      base = 16 / 10;
      break;
    case 'phone-20':
      base = 9 / 20;
      break;
    case 'phone-195':
      base = 9 / 19.5;
      break;
    case 'tablet-32':
      base = 3 / 2;
      break;
    case 'tablet-43':
      base = 4 / 3;
      break;
  }
  return flipped ? 1 / base : base;
}

function getTouchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export const WallpaperCropModal: React.FC<WallpaperCropModalProps> = ({
  open,
  imageSrc,
  fileName,
  onCancel,
  onConfirm,
}) => {
  const isMobileOrTablet =
    isMobileNative() || (typeof window !== 'undefined' && window.innerWidth <= 1024);

  const [aspectMode, setAspectMode] = useState<AspectMode>(() =>
    isMobileOrTablet ? 'viewport' : '16:9'
  );
  const [flipped, setFlipped] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [previewCardOverlay, setPreviewCardOverlay] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [imgError, setImgError] = useState('');

  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelUpdateRef = useRef<(dy: number) => void>(() => {});
  const aliveRef = useRef(true);
  const dragRef = useRef<{ startX: number; startY: number; initX: number; initY: number } | null>(null);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      dragCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (!open || !imageSrc) return;
    let active = true;
    setAspectMode(isMobileOrTablet ? 'viewport' : '16:9');
    setFlipped(false);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setNaturalSize({ w: 0, h: 0 });
    setImgError('');
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      setNaturalSize({ w: img.naturalWidth || 1600, h: img.naturalHeight || 900 });
    };
    img.onerror = () => {
      if (!active) return;
      imgRef.current = null;
      setImgError('无法加载所选图片，请确认文件完整并重试。');
    };
    img.src = imageSrc;
    return () => {
      active = false;
      imgRef.current = null;
    };
  }, [open, imageSrc, isMobileOrTablet]);

  useEffect(() => {
    const stageEl = stageRef.current;
    if (!open || !imageSrc || !stageEl) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      wheelUpdateRef.current(ev.deltaY);
    };
    stageEl.addEventListener('wheel', onWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', onWheel);
  }, [open, imageSrc]);

  useBackLayer(open && Boolean(imageSrc), onCancel, 40);

  if (!open || !imageSrc) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const presets = getCropPresets(isMobileOrTablet);
  const aspect = resolveCropAspect(aspectMode, flipped, vw, vh);

  const maxStageW = Math.min(560, Math.max(240, vw - 56));
  const maxStageH = isMobileOrTablet ? Math.min(350, Math.round(vh * 0.41)) : 370;
  let stageW = maxStageW;
  let stageH = Math.round(stageW / aspect);
  if (stageH > maxStageH) {
    stageH = maxStageH;
    stageW = Math.max(150, Math.round(stageH * aspect));
  }

  const natW = naturalSize.w || stageW;
  const natH = naturalSize.h || stageH;
  const baseScale = Math.max(stageW / natW, stageH / natH);
  const totalScale = baseScale * zoom;
  const dispW = natW * totalScale;
  const dispH = natH * totalScale;

  const clampOffset = (nx: number, ny: number, w = dispW, h = dispH) => {
    const maxX = Math.max(0, (w - stageW) / 2);
    const maxY = Math.max(0, (h - stageH) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nx)),
      y: Math.min(maxY, Math.max(-maxY, ny)),
    };
  };

  const clamped = clampOffset(offset.x, offset.y);

  const updateZoom = (nextZoom: number) => {
    const z = Math.min(3, Math.max(1, Number(nextZoom.toFixed(2))));
    const nextScale = baseScale * z;
    setZoom(z);
    setOffset((prev) => clampOffset(prev.x, prev.y, natW * nextScale, natH * nextScale));
  };
  wheelUpdateRef.current = (dy: number) => updateZoom(zoom + (dy > 0 ? -0.1 : 0.1));

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || !natW || !natH) return;
    setExporting(true);
    try {
      const imgLeft = (stageW - dispW) / 2 + clamped.x;
      const imgTop = (stageH - dispH) / 2 + clamped.y;
      const sx = Math.max(0, -imgLeft / totalScale);
      const sy = Math.max(0, -imgTop / totalScale);
      const sw = Math.max(1, Math.min(natW - sx, stageW / totalScale));
      const sh = Math.max(1, Math.min(natH - sy, stageH / totalScale));
      const cropAspect = sw / sh;

      let outW: number;
      let outH: number;
      if (cropAspect >= 1) {
        outW = Math.min(1920, Math.max(1080, Math.round(sw)));
        outH = Math.max(1, Math.round(outW / cropAspect));
      } else {
        outH = Math.min(1920, Math.max(1280, Math.round(sh)));
        outW = Math.max(1, Math.round(outH * cropAspect));
      }

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      if (aliveRef.current) onConfirm(dataUrl);
    } catch {
      if (aliveRef.current) setImgError('裁切壁纸失败，请重试或换一张图片。');
    } finally {
      if (aliveRef.current) setExporting(false);
    }
  };

  return (
    <div className="wl-modal-backdrop" onClick={onCancel}>
      <div className="wl-modal wl-crop-modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
            <Crop size={18} color="var(--accent)" />
            <strong style={{ fontSize: 15.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              调整与裁切背景壁纸{fileName ? ` · ${fileName}` : ''}
            </strong>
          </div>
          <button type="button" className="wl-win-btn" onClick={onCancel} aria-label="关闭">
            <X size={15} />
          </button>
        </div>

        <div className="wl-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <div className="wl-seg-group" role="group" aria-label="裁切比例">
                {presets.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`wl-seg-btn ${aspectMode === item.id ? 'active' : ''}`}
                    style={{ padding: '4px 9px', fontSize: 12 }}
                    onClick={() => {
                      setAspectMode(item.id);
                      setFlipped(false);
                      setOffset({ x: 0, y: 0 });
                    }}
                  >
                    {aspectMode === item.id && <SpringPillBg layoutId="wl-seg-crop-aspect" />}
                    {item.label}
                  </button>
                ))}
              </div>
              {aspectMode !== 'viewport' && (
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  style={{ padding: '4px 9px', fontSize: 12 }}
                  title="切换横屏/竖屏方向"
                  onClick={() => {
                    setFlipped((v) => !v);
                    setOffset({ x: 0, y: 0 });
                  }}
                >
                  <ArrowRightLeft size={12} />
                  <span>{aspect >= 1 ? '横屏' : '竖屏'}</span>
                </button>
              )}
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink-2)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={previewCardOverlay}
                onChange={(e) => setPreviewCardOverlay(e.target.checked)}
              />
              <span>预览卡片文字遮罩</span>
            </label>
          </div>

          <div
            ref={stageRef}
            className="wl-crop-stage"
            style={{ width: stageW, height: stageH, margin: '0 auto', touchAction: 'none' }}
            onMouseDown={(e) => {
              e.preventDefault();
              dragCleanupRef.current?.();
              dragRef.current = { startX: e.clientX, startY: e.clientY, initX: clamped.x, initY: clamped.y };
              document.body.style.userSelect = 'none';
              const onMove = (mv: MouseEvent) => {
                if (!dragRef.current) return;
                const nx = dragRef.current.initX + (mv.clientX - dragRef.current.startX);
                const ny = dragRef.current.initY + (mv.clientY - dragRef.current.startY);
                setOffset(clampOffset(nx, ny));
              };
              const onUp = () => {
                dragRef.current = null;
                document.body.style.userSelect = '';
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                window.removeEventListener('blur', onUp);
                if (dragCleanupRef.current === onUp) dragCleanupRef.current = null;
              };
              dragCleanupRef.current = onUp;
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
              window.addEventListener('blur', onUp);
            }}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                dragRef.current = null;
                pinchRef.current = {
                  startDist: Math.max(10, getTouchDistance(e.touches[0], e.touches[1])),
                  startZoom: zoom,
                };
              } else if (e.touches.length === 1) {
                pinchRef.current = null;
                dragRef.current = {
                  startX: e.touches[0].clientX,
                  startY: e.touches[0].clientY,
                  initX: clamped.x,
                  initY: clamped.y,
                };
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchRef.current) {
                const dist = getTouchDistance(e.touches[0], e.touches[1]);
                updateZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
              } else if (e.touches.length === 1 && dragRef.current) {
                const nx = dragRef.current.initX + (e.touches[0].clientX - dragRef.current.startX);
                const ny = dragRef.current.initY + (e.touches[0].clientY - dragRef.current.startY);
                setOffset(clampOffset(nx, ny));
              }
            }}
            onTouchEnd={(e) => {
              if (e.touches.length < 2) pinchRef.current = null;
              if (e.touches.length === 0) dragRef.current = null;
            }}
          >
            {imgError ? (
              <div style={{ display: 'grid', placeItems: 'center', height: '100%', padding: 16, textAlign: 'center', color: 'var(--err)', fontSize: 13 }}>
                {imgError}
              </div>
            ) : (
            <img
              src={imageSrc}
              alt="待裁切壁纸"
              draggable={false}
              style={{
                width: Math.round(dispW),
                height: Math.round(dispH),
                left: Math.round((stageW - dispW) / 2 + clamped.x),
                top: Math.round((stageH - dispH) / 2 + clamped.y),
              }}
            />
            )}
            <div className="wl-crop-grid" aria-hidden="true" />
            {previewCardOverlay && (
              <div className="wl-crop-preview-card" aria-hidden="true">
                <strong>卡片文字可读性预览</strong>
                <span>拖动或双指缩放避开视觉干扰区</span>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 220px' }}>
              <button
                type="button"
                className="wl-win-btn"
                onClick={() => updateZoom(zoom - 0.15)}
                title="缩小"
              >
                <ZoomOut size={14} />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => updateZoom(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--accent)', cursor: 'pointer' }}
              />
              <button
                type="button"
                className="wl-win-btn"
                onClick={() => updateZoom(zoom + 0.15)}
                title="放大"
              >
                <ZoomIn size={14} />
              </button>
              <code style={{ fontSize: 12, color: 'var(--ink-2)', minWidth: 38 }}>{zoom.toFixed(2)}x</code>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-sm"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
              >
                <RotateCcw size={13} />
                <span>重置</span>
              </button>
              <button type="button" className="wl-btn wl-btn-ghost wl-btn-sm" onClick={onCancel}>
                取消
              </button>
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                disabled={exporting || !naturalSize.w}
                onClick={handleConfirm}
              >
                <Check size={14} />
                <span>{exporting ? '处理中...' : '应用裁切壁纸'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
