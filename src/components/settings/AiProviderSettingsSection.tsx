import React, { useEffect, useRef, useState } from 'react';
import { testProviderConnection } from '../../core/ai/client';
import { detectClipboardApiKey, MAIN_API_PRESETS, VISION_API_PRESETS } from '../../core/ai/presets';
import { isDesktopElectron } from '../../core/platform';
import { useStore } from '../../core/store/store';
import {
  OcrMode,
  ProviderConfig,
  SavedProviderEntry,
  VisionProviderConfig,
} from '../../core/types';
import { ApiQuickStartCard } from '../ApiQuickStartCard';
import {
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Save,
  ScanEye,
  ShieldCheck,
  Sparkles,
  Wifi,
  XCircle,
} from '../ShuQianIcons';
import { SmoothAccordion } from '../SmoothCollapse';

const isProviderConfigured = (cfg?: { apiKey?: string; baseUrl?: string } | null): boolean => {
  if (!cfg) return false;
  const key = (cfg.apiKey || '').trim();
  const url = (cfg.baseUrl || '').trim();
  return Boolean(key) || url.includes('127.0.0.1') || url.includes('localhost');
};

export const AiProviderSettingsSection: React.FC = () => {
  const { db, loaded, updateSettings } = useStore();
  const { mainProvider, visionProvider, savedMainProviders, savedVisionProviders, ocrMode } =
    db.settings;

  const [mainDraft, setMainDraft] = useState<ProviderConfig>(() => ({ ...mainProvider }));
  const mainDraftCacheRef = useRef<Record<string, ProviderConfig>>({
    [mainProvider.presetId]: { ...mainProvider },
  });
  const [mainSaveToast, setMainSaveToast] = useState('');
  const mainSaveToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [visionDraft, setVisionDraft] = useState<VisionProviderConfig>(() => ({ ...visionProvider }));
  const visionDraftCacheRef = useRef<Record<string, VisionProviderConfig>>({
    [visionProvider.presetId]: { ...visionProvider },
  });
  const [visionSaveToast, setVisionSaveToast] = useState('');
  const visionSaveToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [showMainKey, setShowMainKey] = useState(false);
  const [showVisionKey, setShowVisionKey] = useState(false);
  const [testingMain, setTestingMain] = useState(false);
  const [keepQuickStartOpen, setKeepQuickStartOpen] = useState(false);
  const [mainTestResult, setMainTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingVision, setTestingVision] = useState(false);
  const [visionTestResult, setVisionTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [keyEncAvailable, setKeyEncAvailable] = useState<boolean | null>(null);
  const [clipboardCandidate, setClipboardCandidate] = useState<{
    key: string;
    hintProvider?: string;
  } | null>(null);
  const dismissedClipboardKey = useRef('');
  const mainTestAbortRef = useRef<AbortController | null>(null);
  const visionTestAbortRef = useRef<AbortController | null>(null);
  const mainTestVersion = useRef(0);
  const visionTestVersion = useRef(0);
  const lastStoreProviderSigRef = useRef('');

  const getSavedMainEntry = (presetId: string): SavedProviderEntry | undefined => {
    const stored = savedMainProviders?.[presetId];
    if (stored && isProviderConfigured(stored)) return stored;
    if (mainProvider.presetId === presetId && isProviderConfigured(mainProvider)) {
      return {
        baseUrl: mainProvider.baseUrl,
        apiKey: mainProvider.apiKey,
        model: mainProvider.model,
        temperature: mainProvider.temperature,
      };
    }
    return stored;
  };

  const getSavedVisionEntry = (presetId: string): SavedProviderEntry | undefined => {
    const stored = savedVisionProviders?.[presetId];
    if (stored && isProviderConfigured(stored)) return stored;
    if (visionProvider.presetId === presetId && isProviderConfigured(visionProvider)) {
      return {
        baseUrl: visionProvider.baseUrl,
        apiKey: visionProvider.apiKey,
        model: visionProvider.model,
      };
    }
    return stored;
  };

  const flashMainSaveToast = (msg: string) => {
    setMainSaveToast(msg);
    if (mainSaveToastTimer.current) clearTimeout(mainSaveToastTimer.current);
    mainSaveToastTimer.current = setTimeout(() => setMainSaveToast(''), 3800);
  };

  const flashVisionSaveToast = (msg: string) => {
    setVisionSaveToast(msg);
    if (visionSaveToastTimer.current) clearTimeout(visionSaveToastTimer.current);
    visionSaveToastTimer.current = setTimeout(() => setVisionSaveToast(''), 3800);
  };

  useEffect(() => {
    if (!loaded) return;
    const sig = JSON.stringify({ main: mainProvider, vision: visionProvider });
    if (sig === lastStoreProviderSigRef.current) return;
    lastStoreProviderSigRef.current = sig;
    setMainDraft({ ...mainProvider });
    mainDraftCacheRef.current[mainProvider.presetId] = { ...mainProvider };
    setVisionDraft({ ...visionProvider });
    visionDraftCacheRef.current[visionProvider.presetId] = { ...visionProvider };
  }, [loaded, mainProvider, visionProvider]);

  useEffect(() => {
    if (isDesktopElectron() && window.warmlamp?.isKeyEncryptionAvailable) {
      window.warmlamp
        .isKeyEncryptionAvailable()
        .then((avail) => setKeyEncAvailable(Boolean(avail)))
        .catch(() => setKeyEncAvailable(false));
    } else {
      setKeyEncAvailable(false);
    }
    return () => {
      if (mainSaveToastTimer.current) clearTimeout(mainSaveToastTimer.current);
      if (visionSaveToastTimer.current) clearTimeout(visionSaveToastTimer.current);
      mainTestAbortRef.current?.abort();
      visionTestAbortRef.current?.abort();
    };
  }, []);

  const openExternalUrl = (url?: string) => {
    if (!url) return;
    if (window.warmlamp?.openExternal) {
      window.warmlamp.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const scanClipboardForApiKey = async () => {
    try {
      let text = '';
      if (window.warmlamp?.readClipboardText) {
        text = await window.warmlamp.readClipboardText();
      } else if (navigator.clipboard?.readText) {
        text = await navigator.clipboard.readText();
      }
      const detected = detectClipboardApiKey(text);
      if (
        detected &&
        detected.key !== mainProvider.apiKey.trim() &&
        detected.key !== dismissedClipboardKey.current
      ) {
        setClipboardCandidate(detected);
      } else {
        setClipboardCandidate(null);
      }
    } catch {
      // Clipboard permission unavailable; silently ignore
    }
  };

  useEffect(() => {
    void scanClipboardForApiKey();
    const onFocus = () => {
      void scanClipboardForApiKey();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainProvider.apiKey]);

  const runMainConnectionTest = async (
    targetProvider: Pick<ProviderConfig, 'baseUrl' | 'apiKey' | 'model'>
  ) => {
    const version = ++mainTestVersion.current;
    mainTestAbortRef.current?.abort();
    const controller = new AbortController();
    mainTestAbortRef.current = controller;
    setTestingMain(true);
    setMainTestResult(null);
    try {
      const res = await testProviderConnection(targetProvider, { signal: controller.signal });
      if (version !== mainTestVersion.current) return null;
      setMainTestResult(res);
      return res;
    } finally {
      if (version === mainTestVersion.current) {
        mainTestAbortRef.current = null;
        setTestingMain(false);
      }
    }
  };

  const handleApplyClipboardKey = async () => {
    if (!clipboardCandidate) return;
    const { key, hintProvider } = clipboardCandidate;
    const matchedPreset = hintProvider
      ? MAIN_API_PRESETS.find((p) => p.id === hintProvider)
      : undefined;
    const nextProvider: ProviderConfig = matchedPreset
      ? {
          ...mainDraft,
          presetId: matchedPreset.id,
          name: matchedPreset.name,
          baseUrl: matchedPreset.baseUrl,
          model: matchedPreset.defaultModel,
          apiKey: key,
        }
      : {
          ...mainDraft,
          apiKey: key,
        };
    setMainDraft(nextProvider);
    mainDraftCacheRef.current[nextProvider.presetId] = nextProvider;
    updateSettings((prev) => {
      const nextSavedMain: Record<string, SavedProviderEntry> = {
        ...(prev.savedMainProviders || {}),
      };
      if (prev.mainProvider.presetId && isProviderConfigured(prev.mainProvider)) {
        nextSavedMain[prev.mainProvider.presetId] = {
          baseUrl: prev.mainProvider.baseUrl,
          apiKey: prev.mainProvider.apiKey,
          model: prev.mainProvider.model,
          temperature: prev.mainProvider.temperature,
        };
      }
      nextSavedMain[nextProvider.presetId] = {
        baseUrl: nextProvider.baseUrl,
        apiKey: nextProvider.apiKey,
        model: nextProvider.model,
        temperature: nextProvider.temperature,
      };
      const shouldSyncZhipuVision =
        matchedPreset?.id === 'zhipu' && !prev.visionProvider.apiKey.trim();
      const nextVision: VisionProviderConfig = shouldSyncZhipuVision
        ? {
            ...prev.visionProvider,
            enabled: true,
            sameAsMain: false,
            presetId: 'zhipu-vision',
            name: '智谱 GLM-4V-Flash',
            baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
            model: 'glm-4v-flash',
            apiKey: key,
          }
        : prev.visionProvider;
      const nextSavedVision: Record<string, SavedProviderEntry> = {
        ...(prev.savedVisionProviders || {}),
      };
      if (shouldSyncZhipuVision) {
        nextSavedVision['zhipu-vision'] = {
          baseUrl: nextVision.baseUrl,
          apiKey: nextVision.apiKey,
          model: nextVision.model,
        };
        setVisionDraft(nextVision);
        visionDraftCacheRef.current['zhipu-vision'] = nextVision;
      }
      return {
        ...prev,
        mainProvider: nextProvider,
        savedMainProviders: nextSavedMain,
        visionProvider: nextVision,
        savedVisionProviders: nextSavedVision,
      };
    });
    flashMainSaveToast(`已保存并启用「${nextProvider.name} · ${nextProvider.model}」`);
    setClipboardCandidate(null);
    dismissedClipboardKey.current = key;
    await runMainConnectionTest(nextProvider);
  };

  useEffect(() => {
    setMainTestResult(null);
    setTestingMain(false);
    return () => {
      mainTestVersion.current++;
      mainTestAbortRef.current?.abort();
      mainTestAbortRef.current = null;
    };
  }, [mainDraft.presetId, mainDraft.baseUrl, mainDraft.model, mainDraft.apiKey]);

  const visionTestProvider = visionProvider.sameAsMain ? mainProvider : visionDraft;
  useEffect(() => {
    setVisionTestResult(null);
    setTestingVision(false);
    return () => {
      visionTestVersion.current++;
      visionTestAbortRef.current?.abort();
      visionTestAbortRef.current = null;
    };
  }, [
    visionDraft.presetId,
    visionDraft.baseUrl,
    visionDraft.model,
    visionDraft.apiKey,
    visionProvider.sameAsMain,
    mainProvider,
  ]);

  const currentMainPreset = MAIN_API_PRESETS.find((p) => p.id === mainDraft.presetId);
  const currentVisionPreset = VISION_API_PRESETS.find((p) => p.id === visionDraft.presetId);

  const mainActiveReady = isProviderConfigured(mainProvider);
  const mainDraftDiffersFromActive =
    mainDraft.presetId !== mainProvider.presetId ||
    mainDraft.baseUrl.trim() !== mainProvider.baseUrl.trim() ||
    mainDraft.model.trim() !== mainProvider.model.trim() ||
    mainDraft.apiKey.trim() !== mainProvider.apiKey.trim();

  const visionDraftDiffersFromActive =
    !visionProvider.sameAsMain &&
    (visionDraft.presetId !== visionProvider.presetId ||
      visionDraft.baseUrl.trim() !== visionProvider.baseUrl.trim() ||
      visionDraft.model.trim() !== visionProvider.model.trim() ||
      visionDraft.apiKey.trim() !== visionProvider.apiKey.trim());

  const updateMainDraft = (patch: Partial<ProviderConfig>) => {
    setMainDraft((prev) => {
      const next = { ...prev, ...patch };
      mainDraftCacheRef.current[next.presetId] = next;
      return next;
    });
  };

  const selectMainPreset = (presetId: string) => {
    const preset = MAIN_API_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setMainTestResult(null);
    setMainSaveToast('');
    mainDraftCacheRef.current[mainDraft.presetId] = mainDraft;
    const cached = mainDraftCacheRef.current[presetId];
    const saved = getSavedMainEntry(presetId);
    const nextDraft: ProviderConfig = cached
      ? { ...cached, presetId: preset.id, name: preset.name }
      : saved
        ? {
            presetId: preset.id,
            name: preset.name,
            baseUrl: saved.baseUrl || preset.baseUrl,
            apiKey: saved.apiKey || '',
            model: saved.model || preset.defaultModel,
            temperature: saved.temperature ?? mainProvider.temperature ?? 0.45,
          }
        : {
            presetId: preset.id,
            name: preset.name,
            baseUrl: preset.baseUrl,
            apiKey: '',
            model: preset.defaultModel,
            temperature: mainProvider.temperature ?? 0.45,
          };
    mainDraftCacheRef.current[preset.id] = nextDraft;
    setMainDraft(nextDraft);
  };

  const handleSaveMainProvider = (activate: boolean) => {
    const cleaned: ProviderConfig = {
      ...mainDraft,
      baseUrl: mainDraft.baseUrl.trim(),
      model: mainDraft.model.trim(),
      apiKey: mainDraft.apiKey.trim(),
    };
    setMainDraft(cleaned);
    mainDraftCacheRef.current[cleaned.presetId] = cleaned;
    updateSettings((prev) => {
      const nextSavedMain: Record<string, SavedProviderEntry> = {
        ...(prev.savedMainProviders || {}),
      };
      if (prev.mainProvider.presetId && isProviderConfigured(prev.mainProvider)) {
        nextSavedMain[prev.mainProvider.presetId] = {
          baseUrl: prev.mainProvider.baseUrl,
          apiKey: prev.mainProvider.apiKey,
          model: prev.mainProvider.model,
          temperature: prev.mainProvider.temperature,
        };
      }
      if (isProviderConfigured(cleaned)) {
        nextSavedMain[cleaned.presetId] = {
          baseUrl: cleaned.baseUrl,
          apiKey: cleaned.apiKey,
          model: cleaned.model,
          temperature: cleaned.temperature,
        };
      } else {
        delete nextSavedMain[cleaned.presetId];
      }
      return {
        ...prev,
        ...(activate ? { mainProvider: cleaned } : {}),
        savedMainProviders: nextSavedMain,
      };
    });
    if (activate) {
      flashMainSaveToast(
        isProviderConfigured(cleaned)
          ? `已保存并启用「${cleaned.name} · ${cleaned.model}」，其他已保存平台密钥均安全保留。`
          : `已保存「${cleaned.name}」配置（密钥当前为空）。`
      );
    } else {
      flashMainSaveToast(
        `已为「${cleaned.name}」保存密钥与配置，当前仍继续使用「${mainProvider.name} · ${mainProvider.model}」。`
      );
    }
  };

  const handleBackToActiveMain = () => {
    setMainTestResult(null);
    setMainSaveToast('');
    const activeCopy = { ...mainProvider };
    mainDraftCacheRef.current[activeCopy.presetId] = activeCopy;
    setMainDraft(activeCopy);
  };

  const updateVisionDraft = (patch: Partial<VisionProviderConfig>) => {
    setVisionDraft((prev) => {
      const next = { ...prev, ...patch };
      visionDraftCacheRef.current[next.presetId] = next;
      return next;
    });
  };

  const selectVisionPreset = (presetId: string) => {
    const preset = VISION_API_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setVisionTestResult(null);
    setVisionSaveToast('');
    visionDraftCacheRef.current[visionDraft.presetId] = visionDraft;
    const cached = visionDraftCacheRef.current[presetId];
    const saved = getSavedVisionEntry(presetId);
    const nextDraft: VisionProviderConfig = cached
      ? {
          ...cached,
          enabled: visionProvider.enabled,
          sameAsMain: visionProvider.sameAsMain,
          presetId: preset.id,
          name: preset.name,
        }
      : saved
        ? {
            enabled: visionProvider.enabled,
            sameAsMain: visionProvider.sameAsMain,
            presetId: preset.id,
            name: preset.name,
            baseUrl: saved.baseUrl || preset.baseUrl || visionProvider.baseUrl,
            apiKey: saved.apiKey || '',
            model: saved.model || preset.defaultModel,
          }
        : {
            enabled: visionProvider.enabled,
            sameAsMain: visionProvider.sameAsMain,
            presetId: preset.id,
            name: preset.name,
            baseUrl: preset.baseUrl || visionDraft.baseUrl,
            apiKey: '',
            model: preset.defaultModel,
          };
    visionDraftCacheRef.current[preset.id] = nextDraft;
    setVisionDraft(nextDraft);
  };

  const handleSaveVisionProvider = () => {
    const cleaned: VisionProviderConfig = {
      ...visionDraft,
      enabled: visionProvider.enabled,
      sameAsMain: visionProvider.sameAsMain,
      baseUrl: visionDraft.baseUrl.trim(),
      model: visionDraft.model.trim(),
      apiKey: visionDraft.apiKey.trim(),
    };
    setVisionDraft(cleaned);
    visionDraftCacheRef.current[cleaned.presetId] = cleaned;
    updateSettings((prev) => {
      const nextSavedVision: Record<string, SavedProviderEntry> = {
        ...(prev.savedVisionProviders || {}),
      };
      if (prev.visionProvider.presetId && isProviderConfigured(prev.visionProvider)) {
        nextSavedVision[prev.visionProvider.presetId] = {
          baseUrl: prev.visionProvider.baseUrl,
          apiKey: prev.visionProvider.apiKey,
          model: prev.visionProvider.model,
        };
      }
      if (isProviderConfigured(cleaned)) {
        nextSavedVision[cleaned.presetId] = {
          baseUrl: cleaned.baseUrl,
          apiKey: cleaned.apiKey,
          model: cleaned.model,
        };
      } else {
        delete nextSavedVision[cleaned.presetId];
      }
      return {
        ...prev,
        visionProvider: cleaned,
        savedVisionProviders: nextSavedVision,
      };
    });
    flashVisionSaveToast(`已保存并启用识图接口「${cleaned.name} · ${cleaned.model}」`);
  };

  const handleTestVision = async () => {
    const version = ++visionTestVersion.current;
    visionTestAbortRef.current?.abort();
    const controller = new AbortController();
    visionTestAbortRef.current = controller;
    setTestingVision(true);
    setVisionTestResult(null);
    try {
      const res = await testProviderConnection(visionTestProvider, { signal: controller.signal });
      if (version !== visionTestVersion.current) return;
      setVisionTestResult(res);
    } finally {
      if (version === visionTestVersion.current) {
        visionTestAbortRef.current = null;
        setTestingVision(false);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!mainActiveReady || keepQuickStartOpen ? (
        <ApiQuickStartCard
          variant="wizard"
          onAppliedProvider={(next) => {
            setKeepQuickStartOpen(true);
            setMainDraft(next);
            mainDraftCacheRef.current[next.presetId || 'custom'] = next;
            setMainTestResult(null);
          }}
        />
      ) : (
        <SmoothAccordion
          defaultOpen={false}
          summary={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={16} color="var(--accent)" />
              <span>30 秒免费模型上手引导 · 一键试发示例题</span>
            </div>
          }
          hint="智谱 GLM-4-Flash / 魔搭 / 硅基流动 / 本机 Ollama"
        >
          <ApiQuickStartCard
            variant="wizard"
            onAppliedProvider={(next) => {
              setKeepQuickStartOpen(true);
              setMainDraft(next);
              mainDraftCacheRef.current[next.presetId || 'custom'] = next;
              setMainTestResult(null);
            }}
          />
        </SmoothAccordion>
      )}

      {clipboardCandidate &&
        (() => {
          const matchedPreset = clipboardCandidate.hintProvider
            ? MAIN_API_PRESETS.find((p) => p.id === clipboardCandidate.hintProvider)
            : undefined;
          const targetLabel = matchedPreset
            ? `${matchedPreset.name} (${matchedPreset.baseUrl})`
            : `${mainDraft.name} (${mainDraft.baseUrl})`;
          return (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 12,
                background: 'var(--ok-soft)',
                border: '1px solid var(--ok-border)',
              }}
            >
              <div style={{ fontSize: 13, color: 'var(--ink)', lineHeight: 1.55 }}>
                <ClipboardPaste
                  size={14}
                  style={{ display: 'inline', marginRight: 6, color: 'var(--ok)' }}
                />
                检测到剪贴板中的 API 密钥：
                <code className="wl-mono-num">
                  {clipboardCandidate.key.slice(0, 8)}••••{clipboardCandidate.key.slice(-4)}
                </code>
                {matchedPreset ? `（自动识别为 ${matchedPreset.name}）` : '（通用 sk- 格式）'}
                <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-2)', marginTop: 2 }}>
                  将填入并发送测通请求至：<code style={{ fontSize: 11.5 }}>{targetLabel}</code>，请核对无误后再确认。
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="wl-btn wl-btn-ok wl-btn-sm"
                  onClick={() => void handleApplyClipboardKey()}
                >
                  一键填入并测通
                </button>
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() => {
                    dismissedClipboardKey.current = clipboardCandidate.key;
                    setClipboardCandidate(null);
                  }}
                >
                  忽略
                </button>
              </div>
            </div>
          );
        })()}

      {/* 1. Main Teaching AI Provider */}
      <section
        className="wl-card wl-settings-card"
        style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 15 }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <KeyRound size={18} color="var(--accent)" />
            <strong style={{ fontSize: 16 }}>
              1. 主力伴学 API（DeepSeek 速度首选 · 支持多种免费平台）
            </strong>
            {mainActiveReady && (
              <span className="wl-tag ok">
                当前生效：{mainProvider.name} · {mainProvider.model}
              </span>
            )}
          </div>
          <span className="wl-tag ok">
            <ShieldCheck size={12} /> 分平台记忆密钥 · 仅存本机
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
            gap: 9,
          }}
        >
          {MAIN_API_PRESETS.map((p) => {
            const isLive = mainProvider.presetId === p.id && mainActiveReady;
            const hasSaved =
              Boolean(getSavedMainEntry(p.id)?.apiKey?.trim()) ||
              (p.id === 'custom' && isProviderConfigured(getSavedMainEntry(p.id)));
            return (
              <button
                key={p.id}
                type="button"
                className={`wl-level-option ${mainDraft.presetId === p.id ? 'selected' : ''}`}
                style={{ padding: '10px 12px', position: 'relative' }}
                onClick={() => selectMainPreset(p.id)}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    width: '100%',
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 13.5 }}>{p.name}</span>
                  {isLive ? (
                    <span className="wl-tag ok" style={{ fontSize: 10.5, padding: '1px 6px', flexShrink: 0 }}>
                      启用中
                    </span>
                  ) : hasSaved ? (
                    <span className="wl-tag accent" style={{ fontSize: 10.5, padding: '1px 6px', flexShrink: 0 }}>
                      已存 Key
                    </span>
                  ) : null}
                </div>
                {p.badge && (
                  <span
                    style={{
                      fontSize: 11.5,
                      color: p.isFree ? 'var(--ok)' : 'var(--accent)',
                      fontWeight: 600,
                    }}
                  >
                    {p.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {mainDraftDiffersFromActive && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--marker-soft)',
              border: '1px solid var(--accent-border)',
              fontSize: 13,
              color: 'var(--ink)',
            }}
          >
            <span>
              {mainActiveReady && mainDraft.presetId !== mainProvider.presetId
                ? `浏览/编辑「${mainDraft.name}」不会断开当前正在使用的「${mainProvider.name} · ${mainProvider.model}」，填写后点击下方「保存并启用」才会切换生效。`
                : '当前修改尚未保存，点击下方「保存并启用」后将持久化到本机并立即生效。'}
            </span>
            {mainActiveReady && (
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-xs"
                onClick={handleBackToActiveMain}
              >
                <RotateCcw size={12} />
                <span>切回当前「{mainProvider.name}」</span>
              </button>
            )}
          </div>
        )}

        {currentMainPreset && (
          <div
            style={{
              fontSize: 13,
              color: 'var(--ink-2)',
              background: 'var(--card-bg-sub)',
              padding: '10px 13px',
              borderRadius: 11,
              border: '1px solid var(--rule-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <span style={{ flex: '1 1 200px', minWidth: 0 }}>{currentMainPreset.hint}</span>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              {currentMainPreset.consoleUrl && (
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  onClick={() => openExternalUrl(currentMainPreset.consoleUrl)}
                >
                  <ExternalLink size={13} />
                  <span>{currentMainPreset.consoleLabel || '打开官网领 Key'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        <div className="wl-settings-fields" style={{ gap: 12 }}>
          <div>
            <label
              htmlFor="wl-main-base-url"
              style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}
            >
              接口地址 (Base URL)
            </label>
            <input
              id="wl-main-base-url"
              className="wl-input"
              placeholder="https://api.deepseek.com/v1"
              value={mainDraft.baseUrl}
              onChange={({ target: { value } }) => updateMainDraft({ baseUrl: value })}
            />
          </div>

          <div>
            <label
              htmlFor="wl-main-model"
              style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}
            >
              模型名称 (Model)
            </label>
            <input
              id="wl-main-model"
              className="wl-input"
              placeholder="deepseek-chat"
              value={mainDraft.model}
              onChange={({ target: { value } }) => updateMainDraft({ model: value })}
            />
            {currentMainPreset && currentMainPreset.models.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {currentMainPreset.models.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="wl-tag"
                    style={{
                      cursor: 'pointer',
                      background: mainDraft.model === m ? 'var(--accent-soft)' : undefined,
                      color: mainDraft.model === m ? 'var(--accent-hover)' : undefined,
                    }}
                    onClick={() => updateMainDraft({ model: m })}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="wl-main-api-key"
            style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}
          >
            API Key（{keyEncAvailable ? '系统凭据加密存储' : '仅存本机应用沙盒，不会上传云端'} · 每个平台独立保存）
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="wl-main-api-key"
              className="wl-input"
              style={{ flex: '1 1 260px' }}
              type={showMainKey ? 'text' : 'password'}
              placeholder="粘贴你的 sk-... 密钥（本机 Ollama 可留空）"
              value={mainDraft.apiKey}
              onChange={({ target: { value } }) => updateMainDraft({ apiKey: value })}
            />
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={() => setShowMainKey((v) => !v)}
              title={showMainKey ? '隐藏密钥' : '显示密钥'}
              aria-label={showMainKey ? '隐藏密钥' : '显示密钥'}
            >
              {showMainKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              disabled={testingMain}
              onClick={() => void runMainConnectionTest(mainDraft)}
            >
              <Wifi size={14} />
              <span>{testingMain ? '测试中...' : '测试连接'}</span>
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-primary wl-btn-sm"
              onClick={() => handleSaveMainProvider(true)}
            >
              <Save size={14} />
              <span>{mainDraftDiffersFromActive ? '保存并启用' : '保存配置'}</span>
            </button>
            {mainActiveReady &&
              mainDraft.presetId !== mainProvider.presetId &&
              isProviderConfigured(mainDraft) && (
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() => handleSaveMainProvider(false)}
                  title="仅把此平台的密钥存进本机，不切换当前正在使用的主力接口"
                >
                  <span>仅存密钥不切换</span>
                </button>
              )}
          </div>
          {mainSaveToast && (
            <div
              style={{
                marginTop: 8,
                fontSize: 13,
                color: 'var(--ok)',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <CheckCircle2 size={15} />
              <span>{mainSaveToast}</span>
            </div>
          )}
          {mainTestResult && (
            <div
              style={{
                marginTop: 8,
                fontSize: 13,
                color: mainTestResult.ok ? 'var(--ok)' : 'var(--err)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {mainTestResult.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
              <span>{mainTestResult.message}</span>
            </div>
          )}
        </div>
      </section>

      {/* Free API Tutorial Drawer */}
      <SmoothAccordion
        variant="card"
        summary={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <BookOpen size={16} color="var(--accent)" />
            <strong style={{ fontSize: '0.96rem' }}>
              免费 AI 密钥领取指南（智谱永久免费 · 魔搭等）
            </strong>
            <span className="wl-tag ok wl-hide-mobile">
              学生友好 · 复制 Key 回舒芊自动填入
            </span>
          </div>
        }
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 10,
          }}
        >
          {MAIN_API_PRESETS.filter((p) => p.isFree && p.freeSteps?.length).map((p) => (
            <div
              key={p.id}
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--card-bg-sub)',
                border: '1px solid var(--rule)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <strong style={{ fontSize: 13.5 }}>{p.name}</strong>
                <span className="wl-tag accent" style={{ fontSize: 11 }}>
                  {p.domestic ? '国内直连' : '海外直连'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ok)', fontWeight: 600 }}>
                {p.freeQuota}
              </div>
              <ol
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  fontSize: 12,
                  color: 'var(--ink-2)',
                  lineHeight: 1.6,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                {p.freeSteps!.map((stepText, idx) => (
                  <li key={idx}>{stepText}</li>
                ))}
              </ol>
              <div style={{ marginTop: 'auto', paddingTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {p.consoleUrl && (
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft wl-btn-sm"
                    onClick={() => {
                      selectMainPreset(p.id);
                      openExternalUrl(p.consoleUrl);
                    }}
                  >
                    <ExternalLink size={13} />
                    <span>{p.consoleLabel || '去官网领取'}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() => selectMainPreset(p.id)}
                >
                  选用此预设
                </button>
              </div>
            </div>
          ))}
        </div>
      </SmoothAccordion>

      {/* 2. Dual-Channel Image/Exam OCR & Vision API */}
      <section
        className="wl-card wl-settings-card"
        style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 15 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ScanEye size={18} color="var(--accent)" />
          <strong style={{ fontSize: 16 }}>2. 试卷图片识题通道（双通道兼容 DeepSeek）</strong>
        </div>

        <div className="wl-level-grid">
          {(
            [
              {
                id: 'auto' as OcrMode,
                title: '双通道自动（推荐）',
                desc: '配了视觉 API 时优先识图与公式；未配置或失败时自动用本地免费离线 OCR 兜底',
              },
              {
                id: 'local-ocr-only' as OcrMode,
                title: '仅本地离线 OCR',
                desc: '完全免费本地识字，只需 DeepSeek 一个纯文本 Key 就能传图识题',
              },
              {
                id: 'vision-only' as OcrMode,
                title: '仅多模态视觉 API',
                desc: '复杂数学公式、几何图与手写卷识别最精准',
              },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              className={`wl-level-option ${ocrMode === mode.id ? 'selected' : ''}`}
              onClick={() => updateSettings((prev) => ({ ...prev, ocrMode: mode.id }))}
            >
              <strong style={{ fontSize: 13.5 }}>{mode.title}</strong>
              <span style={{ fontSize: 12, color: 'var(--ink-2)' }}>{mode.desc}</span>
            </button>
          ))}
        </div>

        {ocrMode !== 'local-ocr-only' && (
          <div
            style={{
              padding: 16,
              borderRadius: 14,
              background: 'var(--card-bg-sub)',
              border: '1px solid var(--rule-soft)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={visionProvider.enabled}
                onChange={({ target: { checked } }) =>
                  updateSettings((prev) => ({
                    ...prev,
                    visionProvider: { ...prev.visionProvider, enabled: checked },
                  }))
                }
              />
              <span>启用多模态视觉大模型识图（推荐搭配免费的智谱 GLM-4V-Flash 或 Gemini）</span>
            </label>

            {visionProvider.enabled && (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--ink-2)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={visionProvider.sameAsMain}
                    onChange={({ target: { checked } }) =>
                      updateSettings((prev) => ({
                        ...prev,
                        visionProvider: { ...prev.visionProvider, sameAsMain: checked },
                      }))
                    }
                  />
                  <span>直接复用上方主力模型（仅当主力模型本身支持看图时勾选，如 Gemini / GPT-4o）</span>
                </label>

                {!visionProvider.sameAsMain && (
                  <>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {VISION_API_PRESETS.map((p) => {
                        const isLiveVision =
                          visionProvider.presetId === p.id && isProviderConfigured(visionProvider);
                        const hasSavedVision = Boolean(getSavedVisionEntry(p.id)?.apiKey?.trim());
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className={`wl-check-pill ${visionDraft.presetId === p.id ? 'wl-btn-soft' : ''}`}
                            onClick={() => selectVisionPreset(p.id)}
                          >
                            {p.name} {p.badge ? `· ${p.badge}` : ''}
                            {isLiveVision ? ' ✓' : hasSavedVision ? ' •已存' : ''}
                          </button>
                        );
                      })}
                    </div>
                    {currentVisionPreset && (
                      <div style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>{currentVisionPreset.hint}</div>
                    )}
                    <div className="wl-settings-fields" style={{ gap: 10 }}>
                      <div>
                        <label htmlFor="wl-vision-base-url" className="wl-sr-only">
                          视觉 API Base URL
                        </label>
                        <input
                          id="wl-vision-base-url"
                          className="wl-input"
                          placeholder="视觉 API Base URL"
                          value={visionDraft.baseUrl}
                          onChange={({ target: { value } }) => updateVisionDraft({ baseUrl: value })}
                        />
                      </div>
                      <div>
                        <label htmlFor="wl-vision-model" className="wl-sr-only">
                          视觉模型名称
                        </label>
                        <input
                          id="wl-vision-model"
                          className="wl-input"
                          placeholder="视觉模型名（如 glm-4v-flash）"
                          value={visionDraft.model}
                          onChange={({ target: { value } }) => updateVisionDraft({ model: value })}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <label htmlFor="wl-vision-api-key" className="wl-sr-only">
                        视觉模型 API Key
                      </label>
                      <input
                        id="wl-vision-api-key"
                        className="wl-input"
                        style={{ flex: '1 1 220px' }}
                        type={showVisionKey ? 'text' : 'password'}
                        placeholder="视觉模型 API Key（各平台独立记忆，点击保存生效）"
                        value={visionDraft.apiKey}
                        onChange={({ target: { value } }) => updateVisionDraft({ apiKey: value })}
                      />
                      <button
                        type="button"
                        className="wl-btn wl-btn-ghost wl-btn-sm"
                        onClick={() => setShowVisionKey((v) => !v)}
                        aria-label={showVisionKey ? '隐藏视觉密钥' : '显示视觉密钥'}
                      >
                        {showVisionKey ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft wl-btn-sm"
                        disabled={testingVision}
                        onClick={() => void handleTestVision()}
                      >
                        <Wifi size={14} />
                        <span>{testingVision ? '测试中...' : '测通'}</span>
                      </button>
                      <button
                        type="button"
                        className="wl-btn wl-btn-primary wl-btn-sm"
                        onClick={handleSaveVisionProvider}
                      >
                        <Save size={14} />
                        <span>{visionDraftDiffersFromActive ? '保存并启用' : '保存识图配置'}</span>
                      </button>
                    </div>
                    {visionSaveToast && (
                      <div
                        style={{
                          fontSize: 12.5,
                          color: 'var(--ok)',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        <CheckCircle2 size={14} />
                        <span>{visionSaveToast}</span>
                      </div>
                    )}
                  </>
                )}

                {visionTestResult && (
                  <div style={{ fontSize: 13, color: visionTestResult.ok ? 'var(--ok)' : 'var(--err)' }}>
                    {visionTestResult.message}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
