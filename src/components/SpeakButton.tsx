import React from 'react';
import { Loader2, Square, Volume2 } from './ShuQianIcons';
import {
  ConcreteSpeechLang,
  getLangDisplayName,
  normalizeSpeechSettings,
  SPEECH_LANG_OPTIONS,
  SPEECH_RATE_OPTIONS,
  speechController,
  useSpeechState,
} from '../core/speech/tts';
import { useStore } from '../core/store/store';
import { SpeechLangMode, SpeechRate } from '../core/types';

interface SpeakButtonProps {
  id: string;
  text: string;
  label?: string;
  compact?: boolean;
  showQuickControls?: boolean;
  overrideLang?: SpeechLangMode;
  overrideRate?: SpeechRate;
  contextLang?: ConcreteSpeechLang;
  className?: string;
}

export const SpeakButton: React.FC<SpeakButtonProps> = ({
  id,
  text,
  label = '朗读',
  compact = false,
  showQuickControls = false,
  overrideLang,
  overrideRate,
  contextLang,
  className = '',
}) => {
  const { db, updateSettings } = useStore();
  const speech = useSpeechState();
  const cfg = normalizeSpeechSettings(db.settings.speech);

  const isSpeaking = speech.speakingId === id;
  const isLoading = speech.loadingId === id;
  const disabled = !text.trim();

  const handleToggleSpeak = (e: React.MouseEvent) => {
    e.stopPropagation();
    void speechController.speak({
      id,
      text,
      settings: cfg,
      overrideLang,
      overrideRate,
      contextLang,
    });
  };

  const handleCycleRate = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = SPEECH_RATE_OPTIONS.findIndex((o) => o.value === cfg.rate);
    const next = SPEECH_RATE_OPTIONS[(idx + 1) % SPEECH_RATE_OPTIONS.length].value;
    updateSettings((prev) => ({
      ...prev,
      speech: { ...normalizeSpeechSettings(prev.speech), rate: next },
    }));
  };

  const handleCycleLang = (e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = SPEECH_LANG_OPTIONS.findIndex((o) => o.id === cfg.langMode);
    const next = SPEECH_LANG_OPTIONS[(idx + 1) % SPEECH_LANG_OPTIONS.length].id;
    updateSettings((prev) => ({
      ...prev,
      speech: { ...normalizeSpeechSettings(prev.speech), langMode: next },
    }));
  };

  const rateObj = SPEECH_RATE_OPTIONS.find((o) => o.value === cfg.rate) || SPEECH_RATE_OPTIONS[1];
  const langObj = SPEECH_LANG_OPTIONS.find((o) => o.id === cfg.langMode) || SPEECH_LANG_OPTIONS[0];

  return (
    <span className={`wl-speak-group ${className}`}>
      <button
        type="button"
        disabled={disabled}
        className={`wl-speak-btn ${isSpeaking || isLoading ? 'active' : ''} ${compact ? 'compact' : ''}`}
        onClick={handleToggleSpeak}
        title={
          isSpeaking
            ? '停止朗读'
            : isLoading
              ? '正在合成语音…'
              : `语音朗读（当前：${langObj.shortLabel}${cfg.langMode === 'auto' && contextLang ? ` · ${getLangDisplayName(contextLang)}语境` : ''} · ${rateObj.shortLabel}）`
        }
        aria-label={isSpeaking ? '停止朗读' : label}
      >
        {isLoading ? (
          <Loader2 size={compact ? 13 : 14} className="wl-pulse" />
        ) : isSpeaking ? (
          <Square size={compact ? 11 : 12} fill="currentColor" />
        ) : (
          <Volume2 size={compact ? 13 : 14} />
        )}
        {!compact && <span>{isLoading ? '合成中…' : isSpeaking ? '停止朗读' : label}</span>}
      </button>

      {showQuickControls && (
        <>
          <button
            type="button"
            className="wl-speak-chip"
            onClick={handleCycleRate}
            title="点击切换语速（0.7x 慢速跟读最适合学外语）"
          >
            {rateObj.shortLabel}
          </button>
          <button
            type="button"
            className="wl-speak-chip"
            onClick={handleCycleLang}
            title="点击切换朗读语种（默认智能混排自动切换中/日/英/韩/俄语）"
          >
            {langObj.shortLabel}
          </button>
        </>
      )}
    </span>
  );
};
