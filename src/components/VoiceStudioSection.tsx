import React, { useCallback, useEffect, useState } from 'react';
import { SpringPillBg } from './SpringPillBg';
import {
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderInput,
  HardDrive,
  Loader2,
  Square,
  Trash2,
  Volume2,
  X,
} from './ShuQianIcons';
import { isDesktopElectron, isMobileNative } from '../core/platform';
import { nativeAndroidTts, type NativeTtsStatusResult } from '../core/speech/nativeAndroidTts';
import {
  AZURE_REGION_OPTIONS,
  CLOUD_TTS_PRESETS,
  DEFAULT_AZURE_VOICES,
  GEMINI_TTS_VOICES,
  getLangDisplayName,
  normalizeSpeechSettings,
  SPEECH_RATE_OPTIONS,
  speechController,
  useSpeechState,
  useSystemVoices,
} from '../core/speech/tts';
import { useStore } from '../core/store/store';
import { CloudTtsProtocol, ForeignTargetLang, FuriganaPosition, SpeechRate, SpeechSettings } from '../core/types';

type LocalPackInfo = NonNullable<
  Awaited<ReturnType<NonNullable<NonNullable<Window['warmlamp']>['localTtsListPacks']>>>
>[number];

export const VoiceStudioSection: React.FC = () => {
  const { db, updateSettings } = useStore();
  const { savedMainProviders } = db.settings;
  const speechState = useSpeechState();
  const systemVoices = useSystemVoices();
  const effSpeech = normalizeSpeechSettings(db.settings.speech);

  const [showTtsKey, setShowTtsKey] = useState(false);
  const [runtimeStatus, setRuntimeStatus] = useState<{ checked: boolean; ok: boolean; error?: string }>({
    checked: false,
    ok: false,
  });
  const [packs, setPacks] = useState<LocalPackInfo[]>([]);
  const [packFeedback, setPackFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [cacheStats, setCacheStats] = useState<{ count: number; sizeMB: number } | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [busyPacks, setBusyPacks] = useState<Record<string, boolean>>({});
  const [showMobileLocalGuide, setShowMobileLocalGuide] = useState(false);

  const desktop = isDesktopElectron();
  const mobile = isMobileNative();
  const [nativeTtsStatus, setNativeTtsStatus] = useState<NativeTtsStatusResult | null>(null);

  useEffect(() => {
    if (!mobile) return;
    let alive = true;
    nativeAndroidTts
      .getStatus()
      .then((res) => {
        if (alive) setNativeTtsStatus(res);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [mobile]);

  const updateSpeech = (patch: Partial<SpeechSettings>) => {
    updateSettings((prev) => {
      const cur = normalizeSpeechSettings(prev.speech);
      return {
        ...prev,
        speech: {
          ...cur,
          ...patch,
          azureVoices: patch.azureVoices
            ? { ...(cur.azureVoices || DEFAULT_AZURE_VOICES), ...patch.azureVoices }
            : cur.azureVoices,
          preferredVoices: patch.preferredVoices
            ? { ...(cur.preferredVoices || {}), ...patch.preferredVoices }
            : cur.preferredVoices,
        },
      };
    });
  };

  const refreshLocalTts = useCallback(async () => {
    if (!desktop || !window.warmlamp?.localTtsListPacks) return;
    try {
      const [rt, list] = await Promise.all([
        window.warmlamp.localTtsRuntime
          ? window.warmlamp.localTtsRuntime()
          : Promise.resolve<{ ok: boolean; error?: string }>({ ok: false }),
        window.warmlamp.localTtsListPacks(),
      ]);
      setRuntimeStatus({ checked: true, ok: rt.ok, error: rt.error });
      setPacks(list || []);
    } catch (err) {
      setRuntimeStatus({ checked: true, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }, [desktop]);

  const refreshCacheStats = useCallback(async () => {
    if (!desktop || !window.warmlamp?.ttsCacheStats) return;
    try {
      const stats = await window.warmlamp.ttsCacheStats();
      setCacheStats(stats);
    } catch {
      // ignore
    }
  }, [desktop]);

  useEffect(() => {
    void refreshLocalTts();
    void refreshCacheStats();
  }, [refreshLocalTts, refreshCacheStats]);

  // Refresh cache stats whenever an audio clip finishes playing
  useEffect(() => {
    if (!speechState.speakingId && !speechState.loadingId) {
      void refreshCacheStats();
    }
  }, [speechState.speakingId, speechState.loadingId, refreshCacheStats]);

  useEffect(() => {
    if (!desktop || !window.warmlamp?.onLocalTtsProgress) return;
    return window.warmlamp.onLocalTtsProgress((evt) => {
      setPacks((prev) =>
        prev.map((p) =>
          p.id === evt.packId
            ? { ...p, progress: evt.progress, statusText: evt.statusText, installing: evt.installing }
            : p
        )
      );
      if (!evt.installing) {
        void refreshLocalTts();
      }
    });
  }, [desktop, refreshLocalTts]);

  const openExternalLink = (url: string) => {
    if (window.warmlamp?.openExternal) {
      window.warmlamp.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleDownloadPack = async (packId: string) => {
    if (!window.warmlamp?.localTtsDownloadPack || busyPacks[packId]) return;
    setBusyPacks((prev) => ({ ...prev, [packId]: true }));
    setPackFeedback(null);
    try {
      const res = await window.warmlamp.localTtsDownloadPack(packId);
      await refreshLocalTts();
      if (res.ok) {
        setPackFeedback({ ok: true, text: '语音包下载并解压完成，现在可以离线自然朗读了！' });
      } else if (res.error) {
        setPackFeedback({ ok: false, text: res.error });
      }
    } catch (err) {
      setPackFeedback({ ok: false, text: err instanceof Error ? err.message : '下载语音包时遇到错误。' });
    } finally {
      setBusyPacks((prev) => ({ ...prev, [packId]: false }));
    }
  };

  const handleImportPack = async (packId: string) => {
    if (!window.warmlamp?.localTtsImportPack || busyPacks[packId]) return;
    setBusyPacks((prev) => ({ ...prev, [packId]: true }));
    setPackFeedback(null);
    try {
      const res = await window.warmlamp.localTtsImportPack(packId);
      await refreshLocalTts();
      if (res.ok) {
        setPackFeedback({ ok: true, text: '已成功导入本地语音包并校验就绪！' });
      } else if (!res.canceled && res.error) {
        setPackFeedback({ ok: false, text: res.error });
      }
    } catch (err) {
      setPackFeedback({ ok: false, text: err instanceof Error ? err.message : '导入本地语音包失败。' });
    } finally {
      setBusyPacks((prev) => ({ ...prev, [packId]: false }));
    }
  };

  const handleDeletePack = async (packId: string, name: string) => {
    if (!window.warmlamp?.localTtsDeletePack || busyPacks[packId]) return;
    const confirmed = window.confirm(`确定删除本地语音包「${name}」以释放磁盘空间吗？之后可随时重新下载。`);
    if (!confirmed) return;
    setBusyPacks((prev) => ({ ...prev, [packId]: true }));
    setPackFeedback(null);
    try {
      const res = await window.warmlamp.localTtsDeletePack(packId);
      await refreshLocalTts();
      if (res.ok) {
        setPackFeedback({ ok: true, text: `已删除「${name}」，磁盘空间已释放。` });
      } else if (res.error) {
        setPackFeedback({ ok: false, text: res.error });
      }
    } catch (err) {
      setPackFeedback({ ok: false, text: err instanceof Error ? err.message : '删除语音包失败。' });
    } finally {
      setBusyPacks((prev) => ({ ...prev, [packId]: false }));
    }
  };

  const handleClearCache = async () => {
    if (!window.warmlamp?.ttsCacheClear || clearingCache) return;
    setClearingCache(true);
    try {
      await window.warmlamp.ttsCacheClear();
      await refreshCacheStats();
    } catch (err) {
      setPackFeedback({ ok: false, text: err instanceof Error ? err.message : '清空语音缓存失败。' });
    } finally {
      setClearingCache(false);
    }
  };

  const activeCloudProtocol: CloudTtsProtocol = effSpeech.cloudProtocol || 'azure';
  const activeCloudPreset =
    CLOUD_TTS_PRESETS.find((p) => {
      if (p.protocol !== activeCloudProtocol) return false;
      if (p.protocol === 'openai') {
        if (p.id === 'siliconflow-cosyvoice') return (effSpeech.ttsBaseUrl || '').includes('siliconflow');
        return !(effSpeech.ttsBaseUrl || '').includes('siliconflow');
      }
      return true;
    }) || CLOUD_TTS_PRESETS[0];

  const installedCount = packs.filter((p) => p.installed).length;
  const siliconflowSavedKey = savedMainProviders?.siliconflow?.apiKey?.trim() || '';
  const geminiSavedKey = savedMainProviders?.gemini?.apiKey?.trim() || '';

  return (
    <section className="wl-card" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Volume2 size={18} color="var(--accent)" />
          <strong style={{ fontSize: 16 }}>3. 外语词句朗读与跟读（A + B 双轨自然人声）</strong>
          <span className="wl-tag ok">外语专属 · 行内词句小喇叭 · 汉字下注假名</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {(speechState.speakingId || speechState.loadingId) && (
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              onClick={() => speechController.stop()}
            >
              <Square size={12} fill="currentColor" />
              <span>停止当前朗读</span>
            </button>
          )}
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>
        外语学习专属朗读（仅选外语时出现，默认保持页面整洁）：日语词句自动附假名且不重复连读。
      </p>

      {/* A vs B Explicit Real-World Experience Comparison Cards */}
      <div className="wl-tts-compare-grid">
        {/* Track A Card */}
        <button
          type="button"
          className={`wl-tts-compare-card ${effSpeech.provider === 'local-neural' || (!desktop && showMobileLocalGuide) ? 'selected' : ''}`}
          onClick={() => {
            if (!desktop) {
              setShowMobileLocalGuide(true);
            } else {
              updateSpeech({ provider: 'local-neural' });
            }
          }}
        >
          <div className="wl-tts-compare-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <Cpu size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
              <strong>方案 A · 本地离线神经语音</strong>
            </div>
            <span className="wl-tag ok" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>离线免费</span>
          </div>
          <div className="wl-tts-compare-sub">
            Supertonic-3（日/英/韩/俄等 31 语 · 123 MB）· 断网可用 · 无字数限制
          </div>
          <div className="wl-tts-compare-foot">
            <span>
              {effSpeech.provider === 'local-neural'
                ? '✓ 当前已启用方案 A'
                : !desktop && showMobileLocalGuide
                  ? '正在查看方案 A 说明'
                  : '点击切换为离线本地语音'}
            </span>
          </div>
        </button>

        {/* Track B Card */}
        <button
          type="button"
          className={`wl-tts-compare-card ${effSpeech.provider === 'cloud-tts' && (desktop || !showMobileLocalGuide) ? 'selected' : ''}`}
          onClick={() => {
            setShowMobileLocalGuide(false);
            updateSpeech({ provider: 'cloud-tts' });
          }}
        >
          <div className="wl-tts-compare-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <Cloud size={16} color="var(--accent)" style={{ flexShrink: 0 }} />
              <strong>方案 B · 云端自然人声 + 缓存</strong>
            </div>
            <span className="wl-tag accent" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>音质最佳</span>
          </div>
          <div className="wl-tts-compare-sub">
            Azure F0 / 硅基 CosyVoice2 / Gemini · 听过即缓存在本机 0 重复消耗
          </div>
          <div className="wl-tts-compare-foot">
            <span>
              {effSpeech.provider === 'cloud-tts' ? '✓ 当前已启用方案 B' : '点击切换为云端自然人声'}
            </span>
          </div>
        </button>
      </div>

      {/* Compact Fallback Strip for System Web Speech */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>
          {effSpeech.provider === 'local-neural'
            ? `已安装本地语音包：${installedCount} / ${packs.length || 2}（未安装时会自动温柔提示并临时回退）`
            : effSpeech.provider === 'cloud-tts'
              ? '云端自然人声默认开启本地硬盘缓存：同一句复读不再重复请求接口。'
              : '当前正在使用系统自带基础语音（兜底模式），音质较生硬且依赖 Windows 语音包。'}
        </span>
        <button
          type="button"
          className={`wl-check-pill ${effSpeech.provider === 'system' ? 'wl-btn-soft' : ''}`}
          style={{ padding: '4px 11px', fontSize: 12.5 }}
          onClick={() => {
            setShowMobileLocalGuide(false);
            updateSpeech({ provider: 'system' });
          }}
        >
          {effSpeech.provider === 'system'
            ? mobile
              ? '✓ 手机/平板系统原生语音（离线可用）'
              : '✓ 系统基础语音（兜底）'
            : mobile
              ? '切到手机系统原生语音（免配置离线可用）'
              : '切到兜底：系统基础语音'}
        </button>
      </div>

      {/* ==================== TRACK A PANEL: Local Neural Packs ==================== */}
      {(effSpeech.provider === 'local-neural' || (!desktop && showMobileLocalGuide)) && (
        <div className="wl-tts-panel">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14 }}>方案 A · 本地神经语音包管理（按需下载）</strong>
              {desktop ? (
                runtimeStatus.checked && (
                  <span className={`wl-tag ${runtimeStatus.ok ? 'ok' : ''}`}>
                    {runtimeStatus.ok ? 'Sherpa-ONNX 本地引擎就绪' : '引擎初始化受限'}
                  </span>
                )
              ) : (
                <span className="wl-tag">Windows 桌面端专属</span>
              )}
            </div>
            <span style={{ fontSize: 12, color: 'var(--ink-2)' }}>
              已接入国内高速加速镜像（免 VPN 直连下载）· 空闲 2 分钟自动释放内存
            </span>
          </div>

          {!desktop ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
              <span>
                当前运行在手机/平板或浏览器环境，本地 ONNX 语音包仅在 Windows 桌面端运行。手机与平板最推荐使用<strong>「方案 B · 云端自然人声 + 本地缓存」</strong>（0 MB 体积、外语汉字准确度最高、听过即缓存在本机）。
              </span>
              <div>
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  onClick={() => {
                    setShowMobileLocalGuide(false);
                    updateSpeech({ provider: 'cloud-tts' });
                  }}
                >
                  一键切换到方案 B · 云端人声 + 本地缓存
                </button>
              </div>
            </div>
          ) : (
            <>
              {runtimeStatus.checked && !runtimeStatus.ok && runtimeStatus.error && (
                <div style={{ fontSize: 12.5, color: 'var(--err)' }}>
                  本地语音引擎加载失败：{runtimeStatus.error}
                </div>
              )}

              <div className="wl-tts-pack-grid">
                {packs.map((pack) => {
                  const isKokoro = pack.id === 'kokoro-zh-en';
                  const currentSid = isKokoro
                    ? (effSpeech.kokoroSid ?? pack.defaultSid)
                    : (effSpeech.supertonicSid ?? pack.defaultSid);

                  return (
                    <div key={pack.id} className={`wl-tts-pack-card ${pack.installed ? 'installed' : ''}`}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <strong style={{ fontSize: 14, display: 'block', lineHeight: 1.4 }}>{pack.name}</strong>
                          <div style={{ fontSize: 12.5, color: 'var(--ink-2)', marginTop: 3, lineHeight: 1.45 }}>
                            {pack.langSummary} · 约 {pack.sizeMB} MB · {pack.license}
                          </div>
                        </div>
                        <span
                          className={`wl-tag ${pack.installed ? 'ok' : pack.installing ? 'accent' : ''}`}
                          style={{ whiteSpace: 'nowrap', flexShrink: 0, alignSelf: 'flex-start' }}
                        >
                          {pack.installed
                            ? `已就绪 (${pack.diskSizeMB || pack.sizeMB} MB)`
                            : pack.installing
                              ? `${pack.progress}%`
                              : '未下载'}
                        </span>
                      </div>

                      {pack.installing && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <div className="wl-tts-progress-track">
                            <div className="wl-tts-progress-fill" style={{ width: `${Math.max(4, pack.progress)}%` }} />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-2)' }}>
                            <span>{pack.statusText || '正在下载…'}</span>
                            <button
                              type="button"
                              className="wl-btn wl-btn-ghost wl-btn-sm"
                              style={{ padding: '2px 8px', fontSize: 12 }}
                              onClick={() => window.warmlamp?.localTtsCancelDownload?.(pack.id)}
                            >
                              取消下载
                            </button>
                          </div>
                        </div>
                      )}

                      {pack.installed && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                          <span style={{ color: 'var(--ink-2)', fontWeight: 600, whiteSpace: 'nowrap' }}>默认音色：</span>
                          <select
                            className="wl-select"
                            style={{ padding: '5px 9px', fontSize: 12.5, flex: 1 }}
                            value={currentSid}
                            onChange={(e) => {
                              const sid = Number(e.target.value);
                              updateSpeech(isKokoro ? { kokoroSid: sid } : { supertonicSid: sid });
                            }}
                          >
                            {pack.speakers.map((sp) => (
                              <option key={sp.sid} value={sp.sid}>
                                {sp.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                        {!pack.installed && !pack.installing && (
                          <>
                            <button
                              type="button"
                              className="wl-btn wl-btn-primary wl-btn-sm"
                              disabled={!runtimeStatus.ok || Boolean(busyPacks[pack.id])}
                              onClick={() => void handleDownloadPack(pack.id)}
                            >
                              <Download size={13} />
                              <span>{busyPacks[pack.id] ? '正在处理…' : `一键下载 (${pack.sizeMB} MB)`}</span>
                            </button>
                            <button
                              type="button"
                              className="wl-btn wl-btn-soft wl-btn-sm"
                              disabled={Boolean(busyPacks[pack.id])}
                              onClick={() => void handleImportPack(pack.id)}
                            >
                              <FolderInput size={13} />
                              <span>导入本地 .tar.bz2</span>
                            </button>
                            <button
                              type="button"
                              className="wl-btn wl-btn-ghost wl-btn-sm"
                              onClick={() => openExternalLink(`https://gh-proxy.org/${pack.downloadUrl}`)}
                              title="通过国内高速镜像在浏览器下载压缩包，下完点「导入本地 .tar.bz2」即可"
                            >
                              <ExternalLink size={13} />
                              <span>国内镜像下载</span>
                            </button>
                          </>
                        )}

                        {pack.installed && !pack.installing && (
                          <>
                            <button
                              type="button"
                              className="wl-btn wl-btn-soft wl-btn-sm"
                              disabled={Boolean(busyPacks[pack.id])}
                              onClick={() => void handleImportPack(pack.id)}
                            >
                              <FolderInput size={13} />
                              <span>替换/重新导入</span>
                            </button>
                            <button
                              type="button"
                              className="wl-btn wl-btn-ghost wl-btn-sm"
                              disabled={Boolean(busyPacks[pack.id])}
                              onClick={() => void handleDeletePack(pack.id, pack.shortName)}
                              style={{ color: 'var(--ink-2)' }}
                            >
                              <Trash2 size={13} />
                              <span>删除释放空间</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {packFeedback && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: packFeedback.ok ? 'var(--ok)' : 'var(--err)',
                  }}
                >
                  {packFeedback.ok && <CheckCircle2 size={14} />}
                  <span>{packFeedback.text}</span>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== TRACK B PANEL: Cloud Natural TTS + Cache ==================== */}
      {effSpeech.provider === 'cloud-tts' && (
        <div className="wl-tts-panel">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {CLOUD_TTS_PRESETS.map((p) => {
              const selected = activeCloudPreset.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`wl-check-pill ${selected ? 'wl-btn-soft' : ''}`}
                  style={selected ? { borderColor: 'var(--accent)', color: 'var(--accent-hover)' } : undefined}
                  onClick={() => {
                    const patch: Partial<SpeechSettings> = { cloudProtocol: p.protocol };
                    if (p.protocol === 'openai') {
                      const prevUrl = (effSpeech.ttsBaseUrl || '').trim().replace(/\/+$/, '');
                      const nextUrl = (p.baseUrl || '').trim().replace(/\/+$/, '');
                      if (p.baseUrl) patch.ttsBaseUrl = p.baseUrl;
                      if (p.model) patch.ttsModel = p.model;
                      if (p.voice) patch.ttsVoice = p.voice;
                      if (p.id === 'siliconflow-cosyvoice') {
                        if (!effSpeech.ttsApiKey && siliconflowSavedKey) {
                          patch.ttsApiKey = siliconflowSavedKey;
                        }
                      } else if (prevUrl !== nextUrl) {
                        // Isolate cloud TTS API key per preset endpoint so a SiliconFlow/relay key isn't leaked to a different provider
                        patch.ttsApiKey = '';
                      }
                    } else if (p.protocol === 'gemini' && !effSpeech.geminiTtsKey && geminiSavedKey) {
                      patch.geminiTtsKey = geminiSavedKey;
                    }
                    updateSpeech(patch);
                  }}
                >
                  {p.name} · {p.badge}
                </button>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 12.5,
              color: 'var(--ink-2)',
              padding: '9px 12px',
              borderRadius: 10,
              background: 'var(--card-bg)',
              border: '1px solid var(--rule-soft)',
            }}
          >
            <span style={{ flex: '1 1 200px', minWidth: 0, lineHeight: 1.55 }}>{activeCloudPreset.hint}</span>
            {activeCloudPreset.consoleUrl && (
              <button
                type="button"
                className="wl-btn wl-btn-soft wl-btn-sm"
                onClick={() => openExternalLink(activeCloudPreset.consoleUrl!)}
              >
                <ExternalLink size={13} />
                <span>{activeCloudPreset.consoleLabel || '前往控制台'}</span>
              </button>
            )}
          </div>

          {/* Protocol: Azure Speech F0 */}
          {activeCloudProtocol === 'azure' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="wl-settings-fields" style={{ gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                    Azure 服务区域 (Region)
                  </label>
                  <select
                    className="wl-select"
                    value={
                      AZURE_REGION_OPTIONS.some((r) => r.id === effSpeech.azureRegion)
                        ? effSpeech.azureRegion
                        : 'eastus'
                    }
                    onChange={(e) => updateSpeech({ azureRegion: e.target.value })}
                  >
                    {AZURE_REGION_OPTIONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                    Azure Speech Key（免费层 F0 密钥 1 或密钥 2）
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="wl-input"
                      type={showTtsKey ? 'text' : 'password'}
                      placeholder="粘贴 Azure Speech 订阅密钥…"
                      value={effSpeech.azureKey || ''}
                      onChange={(e) => updateSpeech({ azureKey: e.target.value })}
                    />
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      onClick={() => setShowTtsKey((v) => !v)}
                    >
                      {showTtsKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                {(
                  [
                    { lang: 'zh-CN' as const, label: '中文神经音色', placeholder: 'zh-CN-XiaoxiaoNeural' },
                    { lang: 'ja-JP' as const, label: '日语神经音色', placeholder: 'ja-JP-NanamiNeural' },
                    { lang: 'en-US' as const, label: '英语神经音色', placeholder: 'en-US-AriaNeural' },
                  ] as const
                ).map((slot) => (
                  <label key={slot.lang} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    <span style={{ fontWeight: 600, color: 'var(--ink-2)' }}>{slot.label}</span>
                    <input
                      className="wl-input"
                      style={{ padding: '6px 10px', fontSize: 12.5 }}
                      placeholder={slot.placeholder}
                      value={effSpeech.azureVoices?.[slot.lang] ?? DEFAULT_AZURE_VOICES[slot.lang]}
                      onChange={(e) => updateSpeech({ azureVoices: { [slot.lang]: e.target.value } })}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Protocol: Google Gemini Flash TTS (3.8 / 2.5 auto-adapted) */}
          {activeCloudProtocol === 'gemini' && (
            <div className="wl-settings-fields" style={{ gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 600 }}>Gemini API Key</label>
                  {geminiSavedKey && effSpeech.geminiTtsKey !== geminiSavedKey && (
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      style={{ padding: '2px 8px', fontSize: 12, color: 'var(--accent)' }}
                      onClick={() => updateSpeech({ geminiTtsKey: geminiSavedKey })}
                    >
                      一键复用上方已存 Gemini Key
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="wl-input"
                    type={showTtsKey ? 'text' : 'password'}
                    placeholder="粘贴 AIza... 密钥"
                    value={effSpeech.geminiTtsKey || ''}
                    onChange={(e) => updateSpeech({ geminiTtsKey: e.target.value })}
                  />
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-sm"
                    onClick={() => setShowTtsKey((v) => !v)}
                  >
                    {showTtsKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                  Gemini 预设音色
                </label>
                <select
                  className="wl-select"
                  value={effSpeech.geminiTtsVoice || 'Kore'}
                  onChange={(e) => updateSpeech({ geminiTtsVoice: e.target.value })}
                >
                  {GEMINI_TTS_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Protocol: OpenAI / SiliconFlow CosyVoice2 / Local Kokoro-FastAPI */}
          {activeCloudProtocol === 'openai' && (
            <div className="wl-settings-fields" style={{ gap: 10 }}>
              <input
                className="wl-input"
                placeholder="TTS 接口 Base URL（如 https://api.siliconflow.cn/v1）"
                value={effSpeech.ttsBaseUrl || ''}
                onChange={(e) => updateSpeech({ ttsBaseUrl: e.target.value })}
              />
              <input
                className="wl-input"
                placeholder="语音模型名（如 FunAudioLLM/CosyVoice2-0.5B）"
                value={effSpeech.ttsModel || ''}
                onChange={(e) => updateSpeech({ ttsModel: e.target.value })}
              />
              <input
                className="wl-input"
                placeholder="音色名（如 FunAudioLLM/CosyVoice2-0.5B:anna 或 af_bella）"
                value={effSpeech.ttsVoice || ''}
                onChange={(e) => updateSpeech({ ttsVoice: e.target.value })}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="wl-input"
                    type={showTtsKey ? 'text' : 'password'}
                    placeholder="TTS API Key（本机 Kokoro-FastAPI 可留空）"
                    value={effSpeech.ttsApiKey || ''}
                    onChange={(e) => updateSpeech({ ttsApiKey: e.target.value })}
                  />
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-sm"
                    onClick={() => setShowTtsKey((v) => !v)}
                  >
                    {showTtsKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                {siliconflowSavedKey &&
                  (effSpeech.ttsBaseUrl || '').includes('siliconflow') &&
                  effSpeech.ttsApiKey !== siliconflowSavedKey && (
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      style={{ alignSelf: 'flex-start', padding: '2px 8px', fontSize: 12, color: 'var(--accent)' }}
                      onClick={() => updateSpeech({ ttsApiKey: siliconflowSavedKey })}
                    >
                      一键复用上方已存硅基流动 Key
                    </button>
                  )}
              </div>
            </div>
          )}

          {/* Persistent Disk Cache Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 10,
              borderTop: '1px dashed var(--rule-soft)',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer', color: 'var(--ink-2)' }}>
              <input
                type="checkbox"
                checked={effSpeech.enableDiskCache !== false}
                onChange={(e) => updateSpeech({ enableDiskCache: e.target.checked })}
              />
              <HardDrive size={14} color="var(--accent)" />
              <span>启用本机硬盘音频缓存（同一句反复跟读离线秒播、不再重复扣费或耗额度）</span>
            </label>
            {desktop && cacheStats && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--ink-3)' }}>
                <span>
                  已缓存 {cacheStats.count} 条 · {cacheStats.sizeMB} MB
                </span>
                {cacheStats.count > 0 && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-ghost wl-btn-sm"
                    style={{ padding: '2px 8px', fontSize: 12 }}
                    disabled={clearingCache}
                    onClick={() => void handleClearCache()}
                  >
                    {clearingCache ? <Loader2 size={12} className="wl-pulse" /> : <Trash2 size={12} />}
                    <span>清空缓存</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== FALLBACK PANEL: System Web Speech / Mobile Native TTS ==================== */}
      {effSpeech.provider === 'system' && (
        <div className="wl-tts-panel">
          {mobile ? (
            <>
              <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                手机原生 TTS 引擎状态：<strong>{nativeTtsStatus?.ready ? '已就绪' : '初始化中 / 待检查'}</strong>
                {nativeTtsStatus?.engine && <span>（{nativeTtsStatus.engine}）</span>}
                {nativeTtsStatus?.availableLangs && nativeTtsStatus.availableLangs.length > 0 && (
                  <span>
                    {' · 已支持：'}
                    {nativeTtsStatus.availableLangs.map((code) => getLangDisplayName(code as ForeignTargetLang)).join('、')}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  onClick={() => void nativeAndroidTts.openTtsSettings()}
                >
                  打开手机系统语音包设置
                </button>
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() =>
                    void speechController.speakForeignPhrase({
                      id: 'mobile-test-ja',
                      text: 'わたしはがくせいです',
                      lang: 'ja-JP',
                      settings: effSpeech,
                    })
                  }
                >
                  <Volume2 size={13} />
                  <span>试听日语</span>
                </button>
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() =>
                    void speechController.speakForeignPhrase({
                      id: 'mobile-test-en',
                      text: 'Hello, ready to study together.',
                      lang: 'en-US',
                      settings: effSpeech,
                    })
                  }
                >
                  <Volume2 size={13} />
                  <span>试听英语</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                已检测到本机系统语音：<strong>{systemVoices.length}</strong> 个
                {systemVoices.length > 0 && (
                  <span>
                    （语种覆盖：
                    {Array.from(new Set(systemVoices.map((v) => v.lang.split('-')[0].toLowerCase())))
                      .map((code) =>
                        code === 'zh'
                          ? '中文'
                          : code === 'en'
                            ? '英语'
                            : code === 'ja'
                              ? '日语'
                              : code === 'ko'
                                ? '韩语'
                                : code === 'ru'
                                  ? '俄语'
                                  : code
                      )
                      .join('、')}
                    ）
                  </span>
                )}
                。系统自带语音普遍较生硬且常缺少日语语音包，建议优先使用上方的<strong>方案 A（离线神经语音包）</strong>或<strong>方案 B（云端自然人声）</strong>。
              </div>

              {systemVoices.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                  {(
                    [
                      { lang: 'zh-CN' as const, label: '中文系统语音' },
                      { lang: 'ja-JP' as const, label: '日语系统语音' },
                      { lang: 'en-US' as const, label: '英语系统语音' },
                    ] as const
                  ).map((slot) => {
                    const prefix = slot.lang.split('-')[0];
                    const matches = systemVoices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
                    return (
                      <label key={slot.lang} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                        <span style={{ fontWeight: 600, color: 'var(--ink-2)' }}>{slot.label}</span>
                        <select
                          className="wl-select"
                          style={{ padding: '6px 10px', fontSize: 12.5 }}
                          value={effSpeech.preferredVoices?.[slot.lang] || ''}
                          onChange={(e) => updateSpeech({ preferredVoices: { [slot.lang]: e.target.value } })}
                        >
                          <option value="">
                            {matches.length ? `自动优选 (${matches[0].name.slice(0, 26)})` : '本机未安装此语种语音包'}
                          </option>
                          {matches.map((v) => (
                            <option key={v.name} value={v.name}>
                              {v.name} ({v.lang})
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== Shared Speed, Volume, Furigana & Pure Foreign Audition ==================== */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 22px' }}>
        <div className="wl-setting-seg-row">
          <span style={{ fontWeight: 700, fontSize: 13 }}>默认语速：</span>
          <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2">
            {SPEECH_RATE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`wl-seg-btn ${effSpeech.rate === opt.value ? 'active' : ''}`}
                onClick={() => updateSpeech({ rate: opt.value as SpeechRate })}
              >
                {effSpeech.rate === opt.value && <SpringPillBg layoutId="wl-seg-voice-rate" />}
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 9, fontSize: 13, fontWeight: 700 }}>
          <span>朗读音量：</span>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={Math.round((effSpeech.volume ?? 0.9) * 100)}
            onChange={(e) => updateSpeech({ volume: Number(e.target.value) / 100 })}
            style={{ width: 112, accentColor: 'var(--accent)', cursor: 'pointer' }}
          />
          <code style={{ minWidth: 38, fontSize: 12.5, color: 'var(--ink-2)' }}>
            {Math.round((effSpeech.volume ?? 0.9) * 100)}%
          </code>
        </label>

        <div className="wl-setting-seg-row">
          <span style={{ fontWeight: 700, fontSize: 13 }}>文中行内小喇叭：</span>
          <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2">
            <button
              type="button"
              className={`wl-seg-btn ${!effSpeech.showInlineSpeakButtons ? 'active' : ''}`}
              onClick={() => updateSpeech({ showInlineSpeakButtons: false })}
              title="默认关闭以保持正文简洁；需要朗读时直接划选外语词句点「朗读」即可"
            >
              {!effSpeech.showInlineSpeakButtons && <SpringPillBg layoutId="wl-seg-voice-inline" />}
              关闭 · 划词朗读（默认整洁）
            </button>
            <button
              type="button"
              className={`wl-seg-btn ${effSpeech.showInlineSpeakButtons ? 'active' : ''}`}
              onClick={() => updateSpeech({ showInlineSpeakButtons: true })}
              title="在每个外语单词、假名和例句旁直接显示小喇叭按钮"
            >
              {effSpeech.showInlineSpeakButtons && <SpringPillBg layoutId="wl-seg-voice-inline" />}
              开启 · 文中显示小喇叭
            </button>
          </div>
        </div>

        <div className="wl-setting-seg-row">
          <span style={{ fontWeight: 700, fontSize: 13 }}>日语假名注音样式：</span>
          <div className="wl-seg-group wl-seg-wrap" data-seg-cols="1">
            {(
              [
                { id: 'inline' as FuriganaPosition, label: '括号行内（推荐 · 誰（だれ））' },
                { id: 'under' as FuriganaPosition, label: '汉字正下方（大号）' },
                { id: 'over' as FuriganaPosition, label: '汉字正上方（大号）' },
              ] as const
            ).map((pos) => (
              <button
                key={pos.id}
                type="button"
                className={`wl-seg-btn ${(effSpeech.furiganaPosition || 'inline') === pos.id ? 'active' : ''}`}
                onClick={() => updateSpeech({ furiganaPosition: pos.id })}
              >
                {(effSpeech.furiganaPosition || 'inline') === pos.id && (
                  <SpringPillBg layoutId="wl-seg-voice-furi" />
                )}
                {pos.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Pure Foreign-Language Phrase Audition Bar (zero Chinese mixing, zero Kokoro buzz!) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-2)' }}>纯外语词句试听：</span>
        {(
          [
            {
              id: 'test-ja-word',
              label: '试听日语单词：先生（せんせい）',
              text: '先生',
              kana: 'せんせい',
              lang: 'ja-JP' as ForeignTargetLang,
            },
            {
              id: 'test-ja-sent',
              label: '试听日语句子：私は学生です',
              text: '私は学生です',
              kana: 'わたしはがくせいです',
              lang: 'ja-JP' as ForeignTargetLang,
            },
            {
              id: 'test-en',
              label: '试听英语例句 (Hello)',
              text: 'Hello! Let us practice this phrase together step by step.',
              kana: undefined,
              lang: 'en-US' as ForeignTargetLang,
            },
          ] as const
        ).map((sample) => {
          const active = speechState.speakingId === sample.id;
          const loading = speechState.loadingId === sample.id;
          return (
            <button
              key={sample.id}
              type="button"
              className={`wl-btn wl-btn-sm ${active || loading ? 'wl-btn-primary' : 'wl-btn-soft'}`}
              onClick={() =>
                void speechController.speakForeignPhrase({
                  id: sample.id,
                  text: sample.text,
                  kanaReading: sample.kana,
                  lang: sample.lang,
                  settings: effSpeech,
                })
              }
            >
              {loading ? <Loader2 size={13} className="wl-pulse" /> : <Volume2 size={13} />}
              <span>{loading ? '合成中…' : active ? '停止试听' : sample.label}</span>
            </button>
          );
        })}
      </div>

      {(speechState.error || speechState.notice || speechState.missingLang) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '9px 12px',
            borderRadius: 10,
            fontSize: 12.5,
            fontWeight: 600,
            background: 'var(--card-bg-sub)',
            border: `1px solid ${speechState.error ? 'var(--err)' : 'var(--rule-crisp)'}`,
            color: speechState.error ? 'var(--err)' : 'var(--accent)',
          }}
        >
          <span>
            {speechState.error ||
              speechState.notice ||
              `提示：本机未检测到${getLangDisplayName(speechState.missingLang!)}系统语音包，建议直接启用上方的方案 A（本地神经语音包）或方案 B（云端自然人声）。`}
          </span>
          <button
            type="button"
            className="wl-win-btn"
            onClick={() => speechController.clearNotice()}
            title="关闭提示"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </section>
  );
};
