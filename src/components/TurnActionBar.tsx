import React, { useState } from 'react';
import { Check, Copy, Pencil, RefreshCw, Sparkles } from './ShuQianIcons';

export interface TurnActionBarProps {
  role: 'user' | 'assistant';
  copyText: string;
  disabled?: boolean;
  onRegenerate?: () => void;
  onRephrase?: () => void;
  onEditResend?: () => void;
}

/**
 * Compact per-turn quick action strip (U2):
 * - Assistant turns: Copy, Regenerate, Explain with a simpler analogy
 * - User turns: Copy, Edit & Resend
 */
export const TurnActionBar: React.FC<TurnActionBarProps> = ({
  role,
  copyText,
  disabled = false,
  onRegenerate,
  onRephrase,
  onEditResend,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!copyText.trim()) return;
    try {
      await navigator.clipboard?.writeText(copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <div
      className={`wl-turn-actions ${role === 'user' ? 'is-user' : 'is-ai'}`}
      role="group"
      aria-label={role === 'user' ? '我的消息操作' : '舒芊回复操作'}
    >
      <button
        type="button"
        className="wl-turn-action-btn"
        title="复制本条内容"
        onClick={() => void handleCopy()}
      >
        {copied ? <Check size={12} color="var(--ok)" /> : <Copy size={12} />}
        <span>{copied ? '已复制' : '复制'}</span>
      </button>

      {role === 'assistant' && onRegenerate && (
        <button
          type="button"
          className="wl-turn-action-btn"
          disabled={disabled}
          title="重新生成这一轮回复"
          onClick={onRegenerate}
        >
          <RefreshCw size={12} />
          <span>重生成</span>
        </button>
      )}

      {role === 'assistant' && onRephrase && (
        <button
          type="button"
          className="wl-turn-action-btn"
          disabled={disabled}
          title="换一个更直白的生活比喻重新讲"
          onClick={onRephrase}
        >
          <Sparkles size={12} />
          <span>换种讲法</span>
        </button>
      )}

      {role === 'user' && onEditResend && (
        <button
          type="button"
          className="wl-turn-action-btn"
          disabled={disabled}
          title="放回输入框修改后重新发送"
          onClick={onEditResend}
        >
          <Pencil size={12} />
          <span>编辑重发</span>
        </button>
      )}
    </div>
  );
};
