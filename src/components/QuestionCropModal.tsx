import React, { useEffect, useRef, useState } from 'react';
import { Check, Crop, RotateCcw, X } from './ShuQianIcons';
import { useBackLayer } from '../core/navigation/back-stack';

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PixelCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

const MIN_BOX_RATIO = 0.08;

/** Clamps a normalized crop box inside [0, 1] while enforcing a minimum box size. */
export function clampCropBox(rect: NormalizedRect): NormalizedRect {
  const w = Math.max(MIN_BOX_RATIO, Math.min(1, rect.w));
  const h = Math.max(MIN_BOX_RATIO, Math.min(1, rect.h));
  const x = Math.max(0, Math.min(1 - w, rect.x));
  const y = Math.max(0, Math.min(1 - h, rect.y));
  return { x, y, w, h };
}

/** Converts a normalized [0..1] crop box into integer source image pixel bounds. */
export function computePixelCropRect(
  rect: NormalizedRect,
  naturalW: number,
  naturalH: number
): PixelCropRect {
  const safe = clampCropBox(rect);
  const nw = Math.max(1, Math.round(naturalW));
  const nh = Math.max(1, Math.round(naturalH));
  const sx = Math.min(nw - 1, Math.max(0, Math.round(safe.x * nw)));
  const sy = Math.min(nh - 1, Math.max(0, Math.round(safe.y * nh)));
  const sw = Math.max(1, Math.min(nw - sx, Math.round(safe.w * nw)));
  const sh = Math.max(1, Math.min(nh - sy, Math.round(safe.h * nh)));
  return { sx, sy, sw, sh };
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e' | 'draw';

interface DragState {
  mode: DragMode;
  startX: number;
  startY: number;
  stageRect: DOMRect;
  initBox: NormalizedRect;
}

export interface QuestionCropModalProps {
  open: boolean;
  imageSrc: string | null;
  fileName: string;
  onCancel: () => void;
  onConfirm: (result: { arrayBuffer: ArrayBuffer; mime: string; size: number; rect: NormalizedRect }) => void;
}

const DEFAULT_CROP: NormalizedRect = { x: 0.06, y: 0.12, w: 0.88, h: 0.44 };

export const QuestionCropModal: React.FC<QuestionCropModalProps> = ({
  open,
  imageSrc,
  fileName,
  onCancel,
  onConfirm,
}) => {
  const [box, setBox] = useState<NormalizedRect>(DEFAULT_CROP);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [exporting, setExporting] = useState(false);
  const [cropError, setCropError] = useState('');
  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const aliveRef = useRef(true);

  useBackLayer(open && Boolean(imageSrc), onCancel, 48);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open || !imageSrc) return;
    setBox(DEFAULT_CROP);
    setNaturalSize({ w: 0, h: 0 });
    setCropError('');
  }, [open, imageSrc]);

  if (!open || !imageSrc) return null;

  const startDrag = (mode: DragMode, e: React.PointerEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const stageRect = stage.getBoundingClientRect();
    if (mode === 'draw') {
      const rx = Math.max(0, Math.min(1, (e.clientX - stageRect.left) / Math.max(1, stageRect.width)));
      const ry = Math.max(0, Math.min(1, (e.clientY - stageRect.top) / Math.max(1, stageRect.height)));
      dragRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        stageRect,
        initBox: { x: rx, y: ry, w: MIN_BOX_RATIO, h: MIN_BOX_RATIO },
      };
    } else {
      dragRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        stageRect,
        initBox: { ...box },
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    e.preventDefault();
    const dx = (e.clientX - d.startX) / Math.max(1, d.stageRect.width);
    const dy = (e.clientY - d.startY) / Math.max(1, d.stageRect.height);
    const b = d.initBox;

    if (d.mode === 'move') {
      setBox(clampCropBox({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h }));
      return;
    }

    if (d.mode === 'draw') {
      const curX = Math.max(0, Math.min(1, (e.clientX - d.stageRect.left) / Math.max(1, d.stageRect.width)));
      const curY = Math.max(0, Math.min(1, (e.clientY - d.stageRect.top) / Math.max(1, d.stageRect.height)));
      const x = Math.min(b.x, curX);
      const y = Math.min(b.y, curY);
      const w = Math.max(MIN_BOX_RATIO, Math.abs(curX - b.x));
      const h = Math.max(MIN_BOX_RATIO, Math.abs(curY - b.y));
      setBox(clampCropBox({ x, y, w, h }));
      return;
    }

    let left = b.x;
    let top = b.y;
    let right = b.x + b.w;
    let bottom = b.y + b.h;

    if (d.mode.includes('w')) left = Math.max(0, Math.min(right - MIN_BOX_RATIO, left + dx));
    if (d.mode.includes('e')) right = Math.min(1, Math.max(left + MIN_BOX_RATIO, right + dx));
    if (d.mode.includes('n')) top = Math.max(0, Math.min(bottom - MIN_BOX_RATIO, top + dy));
    if (d.mode.includes('s')) bottom = Math.min(1, Math.max(top + MIN_BOX_RATIO, bottom + dy));

    setBox(clampCropBox({ x: left, y: top, w: right - left, h: bottom - top }));
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const pixelRect =
    naturalSize.w > 0 && naturalSize.h > 0
      ? computePixelCropRect(box, naturalSize.w, naturalSize.h)
      : null;

  const handleConfirmCrop = async () => {
    const img = imgRef.current;
    if (!img || !naturalSize.w || !naturalSize.h || exporting) return;
    setExporting(true);
    setCropError('');
    try {
      const { sx, sy, sw, sh } = computePixelCropRect(box, naturalSize.w, naturalSize.h);
      // Cap output longest edge to 2000px for crisp OCR + low token overhead
      const maxEdge = 2000;
      const scale = Math.min(1, maxEdge / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('Failed to encode cropped image');
      const arrayBuffer = await blob.arrayBuffer();
      if (!aliveRef.current || !open) return;
      onConfirm({ arrayBuffer, mime: 'image/jpeg', size: arrayBuffer.byteLength, rect: box });
    } catch (err) {
      if (aliveRef.current) {
        setCropError(err instanceof Error ? err.message : '图片裁剪失败，请重试或改用整页识图。');
      }
    } finally {
      if (aliveRef.current) setExporting(false);
    }
  };

  return (
    <div
      className="wl-modal-backdrop"
      style={{ zIndex: 130 }}
      role="dialog"
      aria-modal="true"
      aria-label="框选单题裁剪"
      onClick={onCancel}
    >
      <div className="wl-modal wl-qcrop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <Crop size={17} color="var(--accent)" />
            <strong style={{ fontSize: 15.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              手动框选单题 · {fileName}
            </strong>
          </div>
          <button type="button" className="wl-win-btn" onClick={onCancel} aria-label="关闭裁剪窗">
            <X size={16} />
          </button>
        </div>

        <div className="wl-modal-body wl-qcrop-body">
          <div className="wl-qcrop-hint-row">
            <span>拖动选框四角或四边精准框出要问的单道题目，只识别框内区域（省 Token、识题更准）。</span>
            {pixelRect && (
              <span className="wl-mono-badge">
                {pixelRect.sw} × {pixelRect.sh} px
              </span>
            )}
          </div>

          <div
            className="wl-qcrop-viewport"
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div
              ref={stageRef}
              className="wl-qcrop-stage"
              onPointerDown={(e) => startDrag('draw', e)}
            >
              <img
                ref={imgRef}
                src={imageSrc}
                alt="待框选试卷原图"
                className="wl-qcrop-img"
                draggable={false}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  setNaturalSize({ w: el.naturalWidth || 1200, h: el.naturalHeight || 900 });
                }}
                onError={() => {
                  setNaturalSize({ w: 0, h: 0 });
                  setCropError('无法读取这张图片，请关闭后重新选择图片或直接上传原图。');
                }}
              />

              {/* Dimmed exterior masks */}
              <div className="wl-qcrop-mask" style={{ top: 0, left: 0, right: 0, height: `${box.y * 100}%` }} />
              <div className="wl-qcrop-mask" style={{ top: `${(box.y + box.h) * 100}%`, left: 0, right: 0, bottom: 0 }} />
              <div
                className="wl-qcrop-mask"
                style={{
                  top: `${box.y * 100}%`,
                  height: `${box.h * 100}%`,
                  left: 0,
                  width: `${box.x * 100}%`,
                }}
              />
              <div
                className="wl-qcrop-mask"
                style={{
                  top: `${box.y * 100}%`,
                  height: `${box.h * 100}%`,
                  left: `${(box.x + box.w) * 100}%`,
                  right: 0,
                }}
              />

              {/* Interactive Crop Box */}
              <div
                className="wl-qcrop-box"
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.w * 100}%`,
                  height: `${box.h * 100}%`,
                }}
                onPointerDown={(e) => startDrag('move', e)}
              >
                <span className="wl-qcrop-handle is-nw" onPointerDown={(e) => startDrag('nw', e)} />
                <span className="wl-qcrop-handle is-ne" onPointerDown={(e) => startDrag('ne', e)} />
                <span className="wl-qcrop-handle is-sw" onPointerDown={(e) => startDrag('sw', e)} />
                <span className="wl-qcrop-handle is-se" onPointerDown={(e) => startDrag('se', e)} />
                <span className="wl-qcrop-edge is-n" onPointerDown={(e) => startDrag('n', e)} />
                <span className="wl-qcrop-edge is-s" onPointerDown={(e) => startDrag('s', e)} />
                <span className="wl-qcrop-edge is-w" onPointerDown={(e) => startDrag('w', e)} />
                <span className="wl-qcrop-edge is-e" onPointerDown={(e) => startDrag('e', e)} />
              </div>
            </div>
          </div>

          {cropError && (
            <div style={{ fontSize: 12.5, color: 'var(--err)', lineHeight: 1.5 }}>{cropError}</div>
          )}

          <div className="wl-qcrop-footer">
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={() => setBox({ x: 0, y: 0, w: 1, h: 1 })}
            >
              <RotateCcw size={13} />
              <span>选中整页</span>
            </button>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <button type="button" className="wl-btn wl-btn-ghost wl-btn-sm" onClick={onCancel}>
                取消
              </button>
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                disabled={exporting || !pixelRect}
                onClick={() => void handleConfirmCrop()}
              >
                <Check size={14} />
                <span>{exporting ? '正在裁剪…' : '确认裁出单题'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
