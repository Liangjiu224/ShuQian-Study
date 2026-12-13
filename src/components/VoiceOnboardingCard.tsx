import React, { useEffect, useState } from 'react';
import { Sparkles, Volume2, X } from './ShuQianIcons';
import { checkForeignVoiceReadiness, getLangDisplayName, normalizeSpeechSettings } from '../core/speech/tts';
import { useStore } from '../core/store/store';
import type { ForeignTargetLang } from '../core/types';

interface VoiceOnboardingCardProps {
  lang: ForeignTargetLang;
  onOpenSettings: () => void;
}

/**
 * Shown ONLY inside foreign-language learning sessions (e.g. Japanese / English / Korean / Russian)
 * when natural foreign TTS isn't configured yet, guiding the user cleanly in 1 click.
 */
export const VoiceOnboardingCard: React.FC<VoiceOnboardingCardProps> = ({ lang, onOpenSettings }) => {
  const { db } = useStore();
  const [status, setStatus] = useState<{ checked: boolean; ready: boolean; reason?: string }>({
    checked: false,
    ready: true,
  });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let alive = true;
    void checkForeignVoiceReadiness(db.settings.speech).then((res) => {
      if (alive) setStatus({ checked: true, ready: res.ready, reason: res.reason });
    });
    return () => {
      alive = false;
    };
  }, [db.settings.speech]);

  if (!status.checked || status.ready || dismissed) return null;

  const langLabel = getLangDisplayName(lang);
  const speechCfg = normalizeSpeechSettings(db.settings.speech);
  const showInlineSpeakers = Boolean(speechCfg.showInlineSpeakButtons);
  const furiPos = speechCfg.furiganaPosition || 'inline';
  const furiTag =
    lang === 'ja-JP'
      ? furiPos === 'inline'
        ? ' + 汉字括号注假名'
        : furiPos === 'over'
          ? ' + 汉字上方注假名'
          : ' + 汉字下方注假名'
      : '';

  return (
    <div className="wl-voice-guide-card" role="region" aria-label="外语语音跟读开启引导">
      <div className="wl-voice-guide-main">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Volume2 size={16} color="var(--accent)" />
          <strong style={{ fontSize: '0.9rem' }}>开启{langLabel}词句跟读 · 听纯正自然人声</strong>
          <span className="wl-tag ok">
            {showInlineSpeakers ? '已开启词句行内小喇叭' : '已开启划词朗读'}
            {furiTag}
          </span>
        </div>
        <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--ink-2)', lineHeight: 1.55 }}>
          {status.reason ||
            (showInlineSpeakers
              ? `每个${langLabel}单词、假名和例句旁都有专属小喇叭（也支持划选单个假名即时朗读）。推荐前往「AI 接口、识图与档案 → 语音朗读」经国内高速镜像下载 123 MB 免费离线包 Supertonic 3，或开启免费云端人声（Azure F0）。`
              : `选中任意${langLabel}词句或单个假名点击「朗读」即可听读（文中行内小喇叭默认关闭以保持整洁，可在语音设置随时开启）。推荐前往语音设置经国内镜像免 VPN 下载 123 MB 免费离线包 Supertonic 3，或开启云端自然人声。`)}
        </p>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <button type="button" className="wl-btn wl-btn-primary wl-btn-sm" onClick={onOpenSettings}>
          <Sparkles size={13} />
          <span>前往开启语音</span>
        </button>
        <button
          type="button"
          className="wl-win-btn"
          onClick={() => setDismissed(true)}
          title="暂不开启"
          aria-label="关闭引导"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
};
