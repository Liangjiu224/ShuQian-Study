import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from './ShuQianIcons';
import type { MemoryDemoteUndoSnapshot } from '../core/store/store';

export interface MemoryUndoToastProps {
  snapshot: MemoryDemoteUndoSnapshot | null;
  onUndo: (snapshot: MemoryDemoteUndoSnapshot) => void;
  onDismiss: () => void;
}

export const MemoryUndoToast: React.FC<MemoryUndoToastProps> = ({
  snapshot,
  onUndo,
  onDismiss,
}) => {
  useEffect(() => {
    if (!snapshot) return;
    const timer = window.setTimeout(() => onDismiss(), 4000);
    return () => window.clearTimeout(timer);
  }, [snapshot, onDismiss]);

  if (!snapshot || typeof document === 'undefined') return null;

  return createPortal(
    <div className="wl-memory-undo-toast" role="status" aria-live="polite">
      <span className="wl-memory-undo-toast-text">
        已标记「{snapshot.concept}」为还没掌握，后续讲题将重新细讲并加入待温习
      </span>
      <div className="wl-memory-undo-toast-actions">
        <button
          type="button"
          className="wl-btn wl-btn-soft wl-btn-xs wl-memory-undo-btn"
          onClick={() => {
            onUndo(snapshot);
            onDismiss();
          }}
        >
          <RotateCcw size={12} />
          <span>撤销</span>
        </button>
        <button
          type="button"
          className="wl-win-btn"
          style={{ width: 26, height: 26 }}
          aria-label="关闭提示"
          onClick={onDismiss}
        >
          <X size={12} />
        </button>
      </div>
    </div>,
    document.body
  );
};
