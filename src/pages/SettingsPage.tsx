import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Crop,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderCog,
  FolderOpen,
  ImagePlus,
  KeyRound,
  Loader2,
  Palette,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ScanEye,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  UploadCloud,
  UserRound,
  Wifi,
  XCircle,
} from '../components/ShuQianIcons';
import { ApiQuickStartCard } from '../components/ApiQuickStartCard';
import { LanSyncModal } from '../components/LanSyncModal';
import { SmoothAccordion } from '../components/SmoothCollapse';
import { VoiceStudioSection } from '../components/VoiceStudioSection';
import { WallpaperCropModal } from '../components/WallpaperCropModal';
import { testProviderConnection } from '../core/ai/client';
import { detectClipboardApiKey, MAIN_API_PRESETS, VISION_API_PRESETS } from '../core/ai/presets';
import { openSafeExternalUrl } from '../core/ai/safe-links';
import { getDict } from '../core/i18n/translations';
import { getDataLocationLabel, isDesktopElectron } from '../core/platform';
import {
  checkGithubReleaseUpdate,
  getAppVersion,
  getCachedReleaseUpdate,
  ReleaseUpdateInfo,
  SHUQIAN_RELEASES_PAGE_URL,
} from '../core/update-check';
import {
  createDatabaseBackupJson,
  MergeStats,
  parseDatabaseBackup,
  triggerFileDownload,
} from '../core/store/backup';
import { useStore } from '../core/store/store';
import {
  applyAppearanceToDocument,
  CARD_EDGE_PRESETS,
  DEFAULT_APPEARANCE,
  FONT_FAMILY_PRESETS,
  FONT_SCALES,
  FONT_WEIGHT_PRESETS,
  normalizeAppearance,
  switchUiLayoutAppearance,
  THEME_PRESETS,
  TRANSITION_PRESETS,
} from '../core/theme/themes';
import {
  CardCornerStyle,
  CardEdgeStyle,
  ContentWidthMode,
  CustomThemePreset,
  FontFamilyId,
  FontScale,
  FontWeightLevel,
  OcrMode,
  PageTransitionMs,
  ProviderConfig,
  SavedProviderEntry,
  StudentProfile,
  TextContrastLevel,
  ThemePresetId,
  UiLayoutStyle,
  VisionProviderConfig,
  WarmLampDatabase,
} from '../core/types';

async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('无法读取所选图片文件'));
    reader.readAsDataURL(file);
  });
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

function rgbTupleToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`.toUpperCase();
}

/**
 * Extracts a harmonious 5-color custom theme palette (paper, sheet, accent, ink, border)
 * directly from an uploaded local wallpaper image via a tiny offscreen canvas.
 */
async function extractPaletteFromImage(dataUrl: string): Promise<{
  paper: string;
  sheet: string;
  accent: string;
  ink: string;
  border: string;
} | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 36;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        let bestAccent: [number, number, number] = [180, 96, 62];
        let bestAccentScore = -1;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          rSum += r;
          gSum += g;
          bSum += b;
          count++;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          const sat = max === 0 ? 0 : (max - min) / max;
          // Favor expressive mid-tone saturated pigments for accent buttons/highlights
          const lumScore = 1 - Math.abs(lum - 0.52) * 1.4;
          const score = sat * Math.max(0.2, lumScore);
          if (score > bestAccentScore && max - min > 26) {
            bestAccentScore = score;
            bestAccent = [r, g, b];
          }
        }

        const avgR = rSum / Math.max(1, count);
        const avgG = gSum / Math.max(1, count);
        const avgB = bSum / Math.max(1, count);
        const avgLum = (0.2126 * avgR + 0.7152 * avgG + 0.0722 * avgB) / 255;
        const isDarkPhoto = avgLum < 0.46;

        const mix = (a: [number, number, number], b: [number, number, number], w: number): [number, number, number] => [
          a[0] + (b[0] - a[0]) * w,
          a[1] + (b[1] - a[1]) * w,
          a[2] + (b[2] - a[2]) * w,
        ];

        const paperRgb = isDarkPhoto
          ? mix([avgR, avgG, avgB], [16, 22, 34], 0.58)
          : mix([avgR, avgG, avgB], [249, 245, 238], 0.72);
        const sheetRgb = isDarkPhoto
          ? mix(paperRgb, [36, 46, 66], 0.42)
          : mix(paperRgb, [255, 253, 249], 0.75);
        const accentRgb = isDarkPhoto
          ? mix(bestAccent, [248, 222, 152], 0.28)
          : mix(bestAccent, [92, 62, 42], 0.16);
        const inkRgb: [number, number, number] = isDarkPhoto ? [240, 244, 251] : [42, 38, 35];
        const borderRgb = isDarkPhoto
          ? mix(accentRgb, [206, 218, 240], 0.45)
          : mix(accentRgb, [120, 108, 96], 0.48);

        resolve({
          paper: rgbTupleToHex(...paperRgb),
          sheet: rgbTupleToHex(...sheetRgb),
          accent: rgbTupleToHex(...accentRgb),
          ink: rgbTupleToHex(...inkRgb),
          border: rgbTupleToHex(...borderRgb),
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export const SettingsPage: React.FC<{ initialTab?: 'appearance' | 'api' }> = ({
  initialTab = 'appearance',
}) => {
  const { db, loaded, updateSettings, importBackupData } = useStore();
  const { mainProvider, visionProvider, savedMainProviders, savedVisionProviders, ocrMode, studentProfile, appearance } =
    db.settings;

  const [settingsTab, setSettingsTab] = useState<'api' | 'appearance'>(initialTab);

  useEffect(() => {
    setSettingsTab(initialTab);
  }, [initialTab]);

  // Local non-destructive editing drafts so clicking another provider card never disconnects the active API or wipes saved keys
  const [mainDraft, setMainDraft] = useState<ProviderConfig>(() => ({ ...mainProvider }));
  const mainDraftCacheRef = useRef<Record<string, ProviderConfig>>({ [mainProvider.presetId]: { ...mainProvider } });
  const [mainSaveToast, setMainSaveToast] = useState('');
  const mainSaveToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [visionDraft, setVisionDraft] = useState<VisionProviderConfig>(() => ({ ...visionProvider }));
  const visionDraftCacheRef = useRef<Record<string, VisionProviderConfig>>({
    [visionProvider.presetId]: { ...visionProvider },
  });
  const [visionSaveToast, setVisionSaveToast] = useState('');
  const visionSaveToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isProviderConfigured = (cfg?: { apiKey?: string; baseUrl?: string } | null): boolean => {
    if (!cfg) return false;
    const key = (cfg.apiKey || '').trim();
    const url = (cfg.baseUrl || '').trim();
    return Boolean(key) || url.includes('127.0.0.1') || url.includes('localhost');
  };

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

  const syncedLoadedRef = useRef(false);
  useEffect(() => {
    if (!loaded || syncedLoadedRef.current) return;
    syncedLoadedRef.current = true;
    setMainDraft({ ...mainProvider });
    mainDraftCacheRef.current[mainProvider.presetId] = { ...mainProvider };
    setVisionDraft({ ...visionProvider });
    visionDraftCacheRef.current[visionProvider.presetId] = { ...visionProvider };
  }, [loaded, mainProvider, visionProvider]);

  useEffect(() => {
    return () => {
      if (mainSaveToastTimer.current) clearTimeout(mainSaveToastTimer.current);
      if (visionSaveToastTimer.current) clearTimeout(visionSaveToastTimer.current);
      mainTestAbortRef.current?.abort();
      visionTestAbortRef.current?.abort();
    };
  }, []);

  const [showMainKey, setShowMainKey] = useState(false);
  const [showVisionKey, setShowVisionKey] = useState(false);
  const [testingMain, setTestingMain] = useState(false);
  const [keepQuickStartOpen, setKeepQuickStartOpen] = useState(false);
  const [mainTestResult, setMainTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingVision, setTestingVision] = useState(false);
  const [visionTestResult, setVisionTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [dataPath, setDataPath] = useState('');
  const [dataDirMsg, setDataDirMsg] = useState('');
  const [bgUploadError, setBgUploadError] = useState('');
  const [cropDraft, setCropDraft] = useState<{ src: string; name: string } | null>(null);
  const [customPresetName, setCustomPresetName] = useState('');
  const [includeBgInPreset, setIncludeBgInPreset] = useState(true);
  const [presetToast, setPresetToast] = useState('');
  const [backupIncludeKeys, setBackupIncludeKeys] = useState(false);
  const [backupPending, setBackupPending] = useState<{
    filename: string;
    data: WarmLampDatabase;
    exportedAt?: number;
    includesApiKeys?: boolean;
    importSettings: boolean;
    importApiKeys: boolean;
  } | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [lanSyncOpen, setLanSyncOpen] = useState(false);
  const [appVersion, setAppVersion] = useState<string>(() => getAppVersion());
  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo | null>(() => getCachedReleaseUpdate());
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');
  const [clipboardCandidate, setClipboardCandidate] = useState<{ key: string; hintProvider?: string } | null>(null);
  const dismissedClipboardKey = useRef('');
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const presetToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mainTestAbortRef = useRef<AbortController | null>(null);
  const visionTestAbortRef = useRef<AbortController | null>(null);
  const effAppearance = normalizeAppearance(appearance);
  const t = getDict(effAppearance.language);
  const savedCustomThemes = effAppearance.savedCustomThemes || [];
  const activeCustomPreset =
    effAppearance.themeId === 'custom' && effAppearance.activeCustomThemeId
      ? savedCustomThemes.find((p) => p.id === effAppearance.activeCustomThemeId) || null
      : null;

  useEffect(() => {
    return () => {
      if (presetToastTimer.current) clearTimeout(presetToastTimer.current);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const initVersionAndCheck = async () => {
      let currentVer = getAppVersion();
      if (isDesktopElectron() && window.warmlamp?.getAppVersion) {
        try {
          const desktopVer = await window.warmlamp.getAppVersion();
          if (desktopVer && desktopVer.trim()) currentVer = desktopVer.trim();
        } catch {
          // fallback to build version
        }
      }
      if (!alive) return;
      setAppVersion(currentVer);
      const cached = getCachedReleaseUpdate(currentVer);
      if (cached) setUpdateInfo(cached);
      const res = await checkGithubReleaseUpdate({ currentVersion: currentVer, force: false });
      if (alive && res.ok) {
        setUpdateInfo(res.info);
      }
    };
    void initVersionAndCheck();
    return () => {
      alive = false;
    };
  }, []);

  const handleManualCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateStatusMsg('');
    try {
      const res = await checkGithubReleaseUpdate({ currentVersion: appVersion, force: true });
      if (res.ok) {
        setUpdateInfo(res.info);
        setUpdateStatusMsg(
          res.info.hasUpdate
            ? `发现新版本 v${res.info.latestVersion}，可前往 GitHub Releases 下载更新。`
            : `当前已是最新版本（v${appVersion}）。`
        );
      } else {
        setUpdateStatusMsg(res.error);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const flashPresetToast = (msg: string) => {
    setPresetToast(msg);
    if (presetToastTimer.current) clearTimeout(presetToastTimer.current);
    presetToastTimer.current = setTimeout(() => setPresetToast(''), 3200);
  };

  const isHexDark = (hex: string): boolean => {
    const clean = hex.replace('#', '').trim();
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return false;
    const r = ((num >> 16) & 255) / 255;
    const g = ((num >> 8) & 255) / 255;
    const b = (num & 255) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.36;
  };

  const openExternalUrl = (url?: string) => {
    if (!url) return;
    if (window.warmlamp?.openExternal) {
      window.warmlamp.openExternal(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const scanClipboardForApiKey = async () => {
    if (settingsTab !== 'api') return;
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
    if (settingsTab !== 'api') return;
    void scanClipboardForApiKey();
    const onFocus = () => { void scanClipboardForApiKey(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsTab, mainProvider.apiKey]);

  const handleApplyClipboardKey = async () => {
    if (!clipboardCandidate) return;
    const { key, hintProvider } = clipboardCandidate;
    const matchedPreset = hintProvider ? MAIN_API_PRESETS.find((p) => p.id === hintProvider) : undefined;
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
      const nextSavedMain: Record<string, SavedProviderEntry> = { ...(prev.savedMainProviders || {}) };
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
      const shouldSyncZhipuVision = matchedPreset?.id === 'zhipu' && !prev.visionProvider.apiKey.trim();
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
      const nextSavedVision: Record<string, SavedProviderEntry> = { ...(prev.savedVisionProviders || {}) };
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

  const handleExportBackup = () => {
    const json = createDatabaseBackupJson(db, { includeApiKeys: backupIncludeKeys });
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `ShuQian-Backup-${stamp}.json`;
    triggerFileDownload(filename, json, 'application/json;charset=utf-8');
    setBackupMsg({
      ok: true,
      text: `已导出完整备份「${filename}」（${backupIncludeKeys ? '含 API 密钥' : '已安全剔除密钥'}），可在手机端或另一台电脑导入合并。`,
    });
  };

  const handleBackupFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseDatabaseBackup(text);
      if (!parsed.ok) {
        setBackupMsg({ ok: false, text: parsed.error });
        setBackupPending(null);
        return;
      }
      setBackupPending({
        filename: file.name,
        data: parsed.data,
        exportedAt: parsed.exportedAt,
        includesApiKeys: parsed.includesApiKeys,
        importSettings: false,
        importApiKeys: false,
      });
      setBackupMsg(null);
    } catch {
      setBackupMsg({ ok: false, text: '读取备份文件失败，请重试。' });
    }
  };

  const handleApplyBackupImport = (mode: 'merge' | 'replace') => {
    if (!backupPending) return;
    const stats: MergeStats = importBackupData(backupPending.data, {
      mode,
      importSettings: backupPending.importSettings,
      importApiKeys: backupPending.importApiKeys,
    });
    setBackupPending(null);
    setBackupMsg({
      ok: true,
      text: `${mode === 'merge' ? '已智能合并双端记录' : '已按备份恢复数据'}：书桌 ${stats.materials} 份 · 对话 ${stats.chats} 组 · 探索 ${stats.explorations} 项 · 模型 ${stats.models} 条 · 记忆 ${stats.memories} 条。`,
    });
  };

  const handleChooseDataDir = async () => {
    setDataDirMsg('');
    if (!window.warmlamp?.chooseDataDir) return;
    const res = await window.warmlamp.chooseDataDir();
    if (res.canceled) return;
    if (res.ok && res.path) {
      setDataPath(res.path);
      setDataDirMsg('已切换数据目录并同步当前学习记录。');
    } else if (res.error) {
      setDataDirMsg(res.error);
    }
  };

  useEffect(() => {
    getDataLocationLabel().then(setDataPath).catch(() => {});
  }, []);

  const mainTestVersion = useRef(0);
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
  const visionTestVersion = useRef(0);
  useEffect(() => {
    setVisionTestResult(null);
    setTestingVision(false);
    return () => {
      visionTestVersion.current++;
      visionTestAbortRef.current?.abort();
      visionTestAbortRef.current = null;
    };
  }, [visionDraft.presetId, visionDraft.baseUrl, visionDraft.model, visionDraft.apiKey, visionProvider.sameAsMain, mainProvider]);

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
    // Preserve current unsaved draft in session cache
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
      const nextSavedMain: Record<string, SavedProviderEntry> = { ...(prev.savedMainProviders || {}) };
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
      ? { ...cached, enabled: visionProvider.enabled, sameAsMain: visionProvider.sameAsMain, presetId: preset.id, name: preset.name }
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
      const nextSavedVision: Record<string, SavedProviderEntry> = { ...(prev.savedVisionProviders || {}) };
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

  const runMainConnectionTest = async (targetProvider: Pick<ProviderConfig, 'baseUrl' | 'apiKey' | 'model'>) => {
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

  const handleTestMain = async () => {
    await runMainConnectionTest(mainDraft);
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

  const isClean4A = effAppearance.uiLayoutStyle === 'clean4a';

  const setAppearance = (patch: Partial<typeof appearance>) => {
    updateSettings((prev) => ({
      ...prev,
      appearance: {
        ...normalizeAppearance(prev.appearance),
        ...patch,
        uiVersion: DEFAULT_APPEARANCE.uiVersion,
        customColors: patch.customColors
          ? {
              ...(prev.appearance.customColors || { paper: '#F7F1E7', sheet: '#FFFCF6', accent: '#B4603E' }),
              ...patch.customColors,
            }
          : prev.appearance.customColors,
      },
    }));
  };

  const layoutSwitchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (layoutSwitchTimer.current) clearTimeout(layoutSwitchTimer.current);
    };
  }, []);

  const handleSwitchUiLayout = (nextStyle: UiLayoutStyle) => {
    const currentStyle: UiLayoutStyle = effAppearance.uiLayoutStyle === 'clean4a' ? 'clean4a' : 'classic';
    if (nextStyle === currentStyle) return;

    const nextAppearance = switchUiLayoutAppearance(effAppearance, nextStyle);
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const allowMotion = effAppearance.ambientMotion !== false && !reduced;
    const switchMs =
      effAppearance.transitionMs === 280 ? 320 : effAppearance.transitionMs === 480 ? 380 : 440;

    const commit = () => {
      updateSettings((prev) => ({
        ...prev,
        appearance: switchUiLayoutAppearance(prev.appearance, nextStyle),
      }));
      applyAppearanceToDocument(nextAppearance);
    };

    if (!allowMotion || !root) {
      commit();
      return;
    }

    root.style.setProperty('--layout-switch-ms', `${switchMs}ms`);
    root.dataset.layoutSwitching = '1';

    type ViewTransitionDoc = Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };
    const vtDoc = root ? (document as ViewTransitionDoc) : null;
    if (vtDoc?.startViewTransition) {
      try {
        const vt = vtDoc.startViewTransition(() => {
          flushSync(commit);
        });
        vt.finished
          .catch(() => {})
          .finally(() => {
            root.dataset.layoutSwitching = '0';
          });
        return;
      } catch {
        // Fallback to pure CSS cross-fade below
      }
    }

    commit();
    if (layoutSwitchTimer.current) clearTimeout(layoutSwitchTimer.current);
    layoutSwitchTimer.current = setTimeout(() => {
      root.dataset.layoutSwitching = '0';
      layoutSwitchTimer.current = null;
    }, switchMs + 40);
  };

  const handleUploadWallpaper = async (file?: File) => {
    if (!file) return;
    setBgUploadError('');
    if (!file.type.startsWith('image/')) {
      setBgUploadError('请选择 PNG、JPG 或 WebP 格式的图片文件。');
      return;
    }
    try {
      const src = await readFileAsDataUrl(file);
      setCropDraft({ src, name: file.name });
    } catch (err) {
      setBgUploadError((err as Error).message || '读取背景图片失败，请换一张重试。');
    }
  };

  const handleConfirmCroppedWallpaper = async (croppedDataUrl: string) => {
    if (!cropDraft) return;
    const bgName = cropDraft.name;
    setCropDraft(null);
    const extracted = await extractPaletteFromImage(croppedDataUrl);
    setAppearance({
      themeId: 'custom',
      customBgDataUrl: croppedDataUrl,
      customBgName: bgName,
      ...(extracted ? { customColors: extracted } : {}),
    });
    flashPresetToast(`已裁切应用壁纸「${bgName}」并自动匹配配色`);
  };

  const handleExtractPaletteFromWallpaper = async () => {
    if (!effAppearance.customBgDataUrl) return;
    const extracted = await extractPaletteFromImage(effAppearance.customBgDataUrl);
    if (!extracted) return;
    setAppearance({
      themeId: 'custom',
      customColors: extracted,
    });
    flashPresetToast('已根据当前背景图自动搭配整套页面配色，可随时继续微调');
  };

  const handleSaveNewCustomTheme = () => {
    const paper = effAppearance.customColors?.paper || '#F7F1E7';
    const sheet = effAppearance.customColors?.sheet || '#FFFCF6';
    const accent = effAppearance.customColors?.accent || '#B4603E';
    const ink = effAppearance.customColors?.ink?.trim() || undefined;
    const border = effAppearance.customColors?.border?.trim() || undefined;
    const name = customPresetName.trim() || `我的主题 ${savedCustomThemes.length + 1}`;
    const newPreset: CustomThemePreset = {
      id: `ct_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      paper,
      sheet,
      accent,
      ...(ink ? { ink } : {}),
      ...(border ? { border } : {}),
      ...(includeBgInPreset
        ? {
            bgOpacity: effAppearance.bgOpacity ?? DEFAULT_APPEARANCE.bgOpacity,
            cardAlpha: effAppearance.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha,
            ...(effAppearance.customBgDataUrl
              ? {
                  customBgDataUrl: effAppearance.customBgDataUrl,
                  customBgName: effAppearance.customBgName || '自定义壁纸',
                }
              : {}),
          }
        : {}),
      createdAt: Date.now(),
    };
    setAppearance({
      themeId: 'custom',
      activeCustomThemeId: newPreset.id,
      customColors: { paper, sheet, accent, ...(ink ? { ink } : {}), ...(border ? { border } : {}) },
      savedCustomThemes: [newPreset, ...savedCustomThemes],
    });
    setCustomPresetName('');
    flashPresetToast(`已保存个人主题「${name}」，随时可一键切换`);
  };

  const handleUpdateActiveCustomTheme = () => {
    if (!activeCustomPreset) return;
    const paper = effAppearance.customColors?.paper || activeCustomPreset.paper;
    const sheet = effAppearance.customColors?.sheet || activeCustomPreset.sheet;
    const accent = effAppearance.customColors?.accent || activeCustomPreset.accent;
    const ink = effAppearance.customColors?.ink?.trim() || undefined;
    const border = effAppearance.customColors?.border?.trim() || undefined;
    const nextName = customPresetName.trim() || activeCustomPreset.name;
    const nextList = savedCustomThemes.map((item) =>
      item.id === activeCustomPreset.id
        ? {
            ...item,
            name: nextName,
            paper,
            sheet,
            accent,
            ink,
            border,
            ...(includeBgInPreset
              ? {
                  bgOpacity: effAppearance.bgOpacity ?? DEFAULT_APPEARANCE.bgOpacity,
                  cardAlpha: effAppearance.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha,
                  customBgDataUrl: effAppearance.customBgDataUrl || undefined,
                  customBgName: effAppearance.customBgDataUrl ? effAppearance.customBgName || '自定义壁纸' : undefined,
                }
              : {}),
          }
        : item
    );
    setAppearance({
      themeId: 'custom',
      activeCustomThemeId: activeCustomPreset.id,
      customColors: { paper, sheet, accent, ...(ink ? { ink } : {}), ...(border ? { border } : {}) },
      savedCustomThemes: nextList,
    });
    setCustomPresetName('');
    flashPresetToast(`已更新个人主题「${nextName}」`);
  };

  const handleApplySavedCustomTheme = (preset: CustomThemePreset) => {
    setAppearance({
      themeId: 'custom',
      activeCustomThemeId: preset.id,
      customColors: {
        paper: preset.paper,
        sheet: preset.sheet,
        accent: preset.accent,
        ink: preset.ink || '',
        border: preset.border || '',
      },
      ...(typeof preset.bgOpacity === 'number' ? { bgOpacity: preset.bgOpacity } : {}),
      ...(typeof preset.cardAlpha === 'number' ? { cardAlpha: preset.cardAlpha } : {}),
      customBgDataUrl: preset.customBgDataUrl || '',
      customBgName: preset.customBgName || '',
    });
  };

  const handleDeleteSavedCustomTheme = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const target = savedCustomThemes.find((p) => p.id === id);
    const nextList = savedCustomThemes.filter((p) => p.id !== id);
    setAppearance({
      savedCustomThemes: nextList,
      activeCustomThemeId: effAppearance.activeCustomThemeId === id ? '' : effAppearance.activeCustomThemeId,
    });
    if (target) {
      flashPresetToast(`已删除预设「${target.name}」`);
    }
  };

  return (
    <div className="wl-scroll-page">
      <div className="wl-container wl-container-settings" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div>
          <h1 style={{ margin: '0 0 8px', fontSize: '1.55rem' }}>{t.settingsTitle}</h1>
          <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: '0.94rem' }}>{t.settingsSubtitle}</p>
        </div>

        {updateInfo?.hasUpdate && (
          <div className="wl-update-hint-bar" role="status" aria-live="polite">
            <div className="wl-update-hint-main">
              <Sparkles size={15} color="var(--accent)" />
              <span>
                发现舒芊新版本 <strong className="wl-mono-num">v{updateInfo.latestVersion}</strong>
                <span className="wl-update-hint-cur">（当前 v{appVersion}）</span>
              </span>
            </div>
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              onClick={() => openSafeExternalUrl(updateInfo.releaseUrl || SHUQIAN_RELEASES_PAGE_URL)}
            >
              <ExternalLink size={13} />
              <span>查看更新并下载</span>
            </button>
          </div>
        )}

        <div className="wl-subtabs" style={{ marginBottom: 4, alignSelf: 'flex-start' }}>
          <button
            className={`wl-subtab ${settingsTab === 'appearance' ? 'active' : ''}`}
            onClick={() => setSettingsTab('appearance')}
          >
            <Palette size={15} />
            <span>{t.tabAppearance}</span>
          </button>
          <button
            className={`wl-subtab ${settingsTab === 'api' ? 'active' : ''}`}
            onClick={() => setSettingsTab('api')}
          >
            <KeyRound size={15} />
            <span>{t.tabApi}</span>
          </button>
        </div>

        {settingsTab === 'appearance' && (() => {
          const customThemeStudioBody = (
            <>
              {effAppearance.themeId !== 'custom' && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft wl-btn-sm"
                    onClick={() => setAppearance({ themeId: 'custom' })}
                  >
                    <Palette size={14} />
                    <span>切换到自定义主题</span>
                  </button>
                </div>
              )}

              {/* Step 1: Custom Background Image Upload (with Interactive Visual Cropper) */}
              <div className="wl-bg-upload-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', flex: '1 1 280px', minWidth: 0 }}>
                  {effAppearance.customBgDataUrl ? (
                    <img
                      src={effAppearance.customBgDataUrl}
                      alt="自定义背景预览"
                      style={{
                        width: 76,
                        height: 48,
                        objectFit: 'cover',
                        borderRadius: 10,
                        border: '1.5px solid var(--card-edge)',
                        flexShrink: 0,
                      }}
                    />
                  ) : null}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                      {effAppearance.customBgDataUrl
                        ? `${t.customBgActivePrefix}${effAppearance.customBgName || '本机图片'}`
                        : '1. 上传本机图片作为自定义壁纸（支持可视化裁切）'}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--ink-2)', marginTop: 2 }}>
                      {t.customBgHint}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    ref={wallpaperInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      void handleUploadWallpaper(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    className="wl-btn wl-btn-soft wl-btn-sm"
                    onClick={() => wallpaperInputRef.current?.click()}
                  >
                    <ImagePlus size={15} />
                    <span>{effAppearance.customBgDataUrl ? t.changeBgBtn : t.chooseBgBtn}</span>
                  </button>
                  {effAppearance.customBgDataUrl && (
                    <>
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft wl-btn-sm"
                        onClick={() =>
                          setCropDraft({
                            src: effAppearance.customBgDataUrl!,
                            name: effAppearance.customBgName || '当前壁纸',
                          })
                        }
                        title="重新调整裁切区域与缩放比例"
                      >
                        <Crop size={14} />
                        <span>调整裁切</span>
                      </button>
                      <button
                        type="button"
                        className="wl-btn wl-btn-soft wl-btn-sm"
                        onClick={() => void handleExtractPaletteFromWallpaper()}
                        title="自动从当前上传的图片提取一整套和谐配色"
                      >
                        <Sparkles size={14} />
                        <span>智能配色</span>
                      </button>
                      <button
                        type="button"
                        className="wl-btn wl-btn-ghost wl-btn-sm"
                        onClick={() => setAppearance({ customBgDataUrl: '', customBgName: '' })}
                      >
                        <Trash2 size={14} />
                        <span>清除</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
              {bgUploadError && (
                <div style={{ fontSize: '0.85rem', color: 'var(--err)', fontWeight: 600 }}>{bgUploadError}</div>
              )}

              {/* Step 2: Full-Page 5-Color Palette Controls */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--ink-2)' }}>
                  2. 自由搭配页面各项颜色
                </span>
                <div className="wl-custom-color-grid">
                  {(
                    [
                      { key: 'paper' as const, label: '页面底色', fallback: '#F7F1E7', optional: false },
                      { key: 'sheet' as const, label: '卡片纸面色', fallback: '#FFFCF6', optional: false },
                      { key: 'accent' as const, label: '主强调色', fallback: '#B4603E', optional: false },
                      {
                        key: 'ink' as const,
                        label: '主要文字色',
                        fallback: isHexDark(effAppearance.customColors?.paper || '#F7F1E7') ? '#EFF3FA' : '#2A2726',
                        optional: true,
                      },
                      {
                        key: 'border' as const,
                        label: '卡片边框色',
                        fallback: effAppearance.customColors?.accent || '#B4603E',
                        optional: true,
                      },
                    ] as const
                  ).map((item) => {
                    const rawVal = effAppearance.customColors?.[item.key]?.trim() || '';
                    const val = rawVal || item.fallback;
                    const isAuto = item.optional && !rawVal;
                    return (
                      <div key={item.key} className="wl-custom-color-tile">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span>{item.label}</span>
                          {item.optional && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--ink-3)', fontWeight: 500 }}>
                              {isAuto ? '自动适配对比度' : '已手动指定'}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {item.optional && !isAuto && (
                            <button
                              type="button"
                              className="wl-btn wl-btn-ghost wl-btn-sm"
                              style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                              onClick={() =>
                                setAppearance({
                                  themeId: 'custom',
                                  customColors: {
                                    paper: effAppearance.customColors?.paper || '#F7F1E7',
                                    sheet: effAppearance.customColors?.sheet || '#FFFCF6',
                                    accent: effAppearance.customColors?.accent || '#B4603E',
                                    ink: effAppearance.customColors?.ink || '',
                                    border: effAppearance.customColors?.border || '',
                                    [item.key]: '',
                                  },
                                })
                              }
                            >
                              自动
                            </button>
                          )}
                          <code style={{ fontSize: '0.78rem', color: 'var(--ink-2)' }}>
                            {isAuto ? 'AUTO' : val.toUpperCase()}
                          </code>
                          <input
                            type="color"
                            aria-label={item.label}
                            value={val}
                            onChange={(e) =>
                              setAppearance({
                                themeId: 'custom',
                                customColors: {
                                  paper: effAppearance.customColors?.paper || '#F7F1E7',
                                  sheet: effAppearance.customColors?.sheet || '#FFFCF6',
                                  accent: effAppearance.customColors?.accent || '#B4603E',
                                  ink: effAppearance.customColors?.ink || '',
                                  border: effAppearance.customColors?.border || '',
                                  [item.key]: e.target.value,
                                },
                              })
                            }
                            style={{ width: 32, height: 28, border: 'none', background: 'none', cursor: 'pointer' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="wl-custom-save-bar">
                <input
                  type="text"
                  className="wl-input"
                  value={customPresetName}
                  onChange={(e) => setCustomPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveNewCustomTheme();
                    }
                  }}
                  placeholder={
                    activeCustomPreset
                      ? '新名称（留空沿用当前名称）'
                      : '给这套配色起个名字，如：秋日玫瑰星砂'
                  }
                  style={{ flex: '1 1 240px', minWidth: 200 }}
                />

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.84rem',
                    color: 'var(--ink-2)',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeBgInPreset}
                    onChange={(e) => setIncludeBgInPreset(e.target.checked)}
                    style={{ accentColor: 'var(--accent)', cursor: 'pointer' }}
                  />
                  <span>一并记住透光度与自定义壁纸</span>
                </label>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="wl-btn wl-btn-primary wl-btn-sm"
                    onClick={handleSaveNewCustomTheme}
                  >
                    <BookmarkPlus size={14} />
                    <span>保存为新主题</span>
                  </button>

                  {activeCustomPreset && (
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      onClick={handleUpdateActiveCustomTheme}
                    >
                      <Save size={14} />
                      <span>更新「{activeCustomPreset.name}」</span>
                    </button>
                  )}
                </div>
              </div>

              {presetToast && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', color: 'var(--ok)', fontWeight: 600 }}>
                  <CheckCircle2 size={15} />
                  <span>{presetToast}</span>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink-2)' }}>
                    我保存的个人主题预设（{savedCustomThemes.length} 套）
                  </span>
                </div>

                {savedCustomThemes.length === 0 ? (
                  <div
                    style={{
                      padding: '16px 18px',
                      borderRadius: 13,
                      border: '1.5px dashed var(--rule-crisp)',
                      color: 'var(--ink-3)',
                      fontSize: '0.85rem',
                      textAlign: 'center',
                    }}
                  >
                    还没有保存的个人主题。调好喜欢的配色（或上传喜欢的壁纸）后，点击上方「保存为新主题」，以后就能像内置主题一样随时一键切换。
                  </div>
                ) : (
                  <div className="wl-custom-preset-grid">
                    {savedCustomThemes.map((preset) => {
                      const isSelected =
                        effAppearance.themeId === 'custom' && effAppearance.activeCustomThemeId === preset.id;
                      const darkMode = isHexDark(preset.paper);
                      return (
                        <div
                          key={preset.id}
                          role="button"
                          tabIndex={0}
                          className={`wl-custom-preset-card ${isSelected ? 'selected' : ''}`}
                          onClick={() => handleApplySavedCustomTheme(preset)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleApplySavedCustomTheme(preset);
                            }
                          }}
                        >
                          <div
                            className="wl-theme-thumb"
                            style={
                              preset.customBgDataUrl
                                ? {
                                    backgroundColor: preset.paper,
                                    backgroundImage: `url("${preset.customBgDataUrl}")`,
                                    backgroundSize: 'cover',
                                  }
                                : {
                                    background: `linear-gradient(135deg, ${preset.paper} 0%, ${preset.sheet} 58%, ${preset.accent} 100%)`,
                                  }
                            }
                          >
                            <div className="wl-swatches">
                              <span className="wl-swatch" style={{ background: preset.paper }} />
                              <span className="wl-swatch" style={{ background: preset.sheet }} />
                              <span className="wl-swatch" style={{ background: preset.accent }} />
                              {preset.ink && <span className="wl-swatch" style={{ background: preset.ink }} />}
                              {preset.border && <span className="wl-swatch" style={{ background: preset.border }} />}
                            </div>
                          </div>

                          <button
                            type="button"
                            className="wl-custom-preset-del"
                            onClick={(e) => handleDeleteSavedCustomTheme(e, preset.id)}
                            title={`删除预设「${preset.name}」`}
                            aria-label={`删除预设 ${preset.name}`}
                          >
                            <Trash2 size={15} />
                          </button>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                            <strong
                              style={{
                                fontSize: '0.93rem',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {preset.name}
                            </strong>
                            {isSelected ? (
                              <span className="wl-tag accent" style={{ flexShrink: 0, padding: '2px 8px', fontSize: '0.72rem' }}>
                                <Check size={11} />
                                <span>使用中</span>
                              </span>
                            ) : (
                              <span className="wl-tag" style={{ flexShrink: 0, padding: '2px 8px', fontSize: '0.72rem' }}>
                                {darkMode ? '夜读' : '日间'}
                              </span>
                            )}
                          </div>

                          <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)', lineHeight: 1.4 }}>
                            {typeof preset.cardAlpha === 'number'
                              ? `透光 ${preset.cardAlpha}% · 显色 ${preset.bgOpacity ?? 100}%`
                              : `${preset.paper.toUpperCase()} / ${preset.accent.toUpperCase()}`}
                            {preset.customBgDataUrl ? ' · 含壁纸' : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          );

          const opacitySliders = (
            <div className="wl-slider-panel">
              <label className="wl-slider-item">
                <span>{t.bgOpacityLabel}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={effAppearance.bgOpacity ?? DEFAULT_APPEARANCE.bgOpacity}
                  onChange={(e) => setAppearance({ bgOpacity: Number(e.target.value) })}
                />
                <code style={{ minWidth: 38, color: 'var(--ink-2)' }}>{effAppearance.bgOpacity ?? DEFAULT_APPEARANCE.bgOpacity}%</code>
              </label>

              <label className="wl-slider-item">
                <span>{t.cardAlphaLabel}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={effAppearance.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha}
                  onChange={(e) => setAppearance({ cardAlpha: Number(e.target.value) })}
                />
                <code style={{ minWidth: 38, color: 'var(--ink-2)' }}>{effAppearance.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha}%</code>
                <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 500 }}>
                  （0% 极透玻璃透出画卷 ↔ 100% 实底厚纸）
                </span>
              </label>
            </div>
          );

          const motionAndInspirationControls = (
            <>
              <div className="wl-setting-seg-row">
                <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>{t.fadeSpeedLabel}</span>
                <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3">
                  {TRANSITION_PRESETS.map((tp) => (
                    <button
                      key={tp.ms}
                      type="button"
                      className={`wl-seg-btn ${effAppearance.transitionMs === tp.ms ? 'active' : ''}`}
                      onClick={() => setAppearance({ transitionMs: tp.ms as PageTransitionMs })}
                      title={tp.desc}
                    >
                      {tp.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="wl-setting-seg-row">
                <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>主题背景形态：</span>
                <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2" role="group" aria-label="主题背景动态与静态切换">
                  <button
                    type="button"
                    className={`wl-seg-btn ${effAppearance.ambientMotion !== false ? 'active' : ''}`}
                    onClick={() => setAppearance({ ambientMotion: true })}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={14} />
                      <span>动态画卷（枝叶摇曳 / 蓝鲸游弋）</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`wl-seg-btn ${effAppearance.ambientMotion === false ? 'active' : ''}`}
                    onClick={() => setAppearance({ ambientMotion: false })}
                  >
                    静态画面（纯静谧壁纸）
                  </button>
                </div>
              </div>

              <div className="wl-setting-seg-row">
                <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>探索灵感示例：</span>
                <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2">
                  <button
                    type="button"
                    className={`wl-seg-btn ${!effAppearance.hideExploreInspirations ? 'active' : ''}`}
                    onClick={() => setAppearance({ hideExploreInspirations: false })}
                  >
                    显示推荐词
                  </button>
                  <button
                    type="button"
                    className={`wl-seg-btn ${effAppearance.hideExploreInspirations ? 'active' : ''}`}
                    onClick={() => setAppearance({ hideExploreInspirations: true })}
                  >
                    已永久隐藏
                  </button>
                </div>
              </div>
            </>
          );

          const contentWidthControl = (
            <div className="wl-setting-seg-row">
              <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>
                内容宽度
              </span>
              <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3" role="group" aria-label="内容宽度">
                {(
                  [
                    { id: 'standard' as ContentWidthMode, label: '标准', desc: '固定经典居中阅读宽度 (1120px)' },
                    { id: 'wide' as ContentWidthMode, label: '宽松', desc: '大屏与全屏自动放宽内容区 (推荐)' },
                    { id: 'full' as ContentWidthMode, label: '铺满', desc: '充分利用宽屏横向空间' },
                  ] as const
                ).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`wl-seg-btn ${(effAppearance.contentWidth || 'wide') === w.id ? 'active' : ''}`}
                    onClick={() => setAppearance({ contentWidth: w.id })}
                    title={w.desc}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>
          );

          return (
            <div key="settings-appearance" className="wl-tab-panel" style={{ display: 'flex', flexDirection: 'column', gap: isClean4A ? 16 : 18 }}>
              {/* Section 0: UI Layout Style Switcher (Unified order in both Classic & Clean) */}
              <section className="wl-card" style={{ padding: isClean4A ? '16px 20px' : '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <SlidersHorizontal size={17} color="var(--accent)" />
                    <strong style={{ fontSize: '1.02rem' }}>界面风格方案</strong>
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                    切换带柔和过渡 · 主题、壁纸、字体与对比度两边共用，边角/描边/透光/动效各存一份
                  </span>
                </div>
                <div className="wl-layout-style-grid" role="group" aria-label="界面风格方案">
                  <button
                    type="button"
                    aria-pressed={!isClean4A}
                    className={`wl-layout-style-card ${!isClean4A ? 'selected' : ''}`}
                    onClick={() => handleSwitchUiLayout('classic')}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: '0.96rem' }}>经典手账风</strong>
                      <span className="wl-tag">原有风格</span>
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>
                      保留手账描边折带与经典书页层次感
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isClean4A}
                    className={`wl-layout-style-card ${isClean4A ? 'selected' : ''}`}
                    onClick={() => handleSwitchUiLayout('clean4a')}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: '0.96rem' }}>清爽留白风</strong>
                      <span className="wl-tag accent">极简留白</span>
                    </div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>
                      圆润细边磨砂卡片、宽敞留白与单行摘要
                    </span>
                  </button>
                </div>
              </section>

              {/* Section 1: Unified 8-Theme 4x2 Compact Grid */}
              <section className="wl-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Palette size={17} color="var(--accent)" />
                    <strong style={{ fontSize: '1.02rem' }}>主题画面（日 / 夜 8 款）</strong>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div
                      className="wl-seg-group wl-bg-motion-quick-switch"
                      role="group"
                      aria-label="主题背景动态与静态开关"
                    >
                      <button
                        type="button"
                        className={`wl-seg-btn ${effAppearance.ambientMotion !== false ? 'active' : ''}`}
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                        onClick={() => setAppearance({ ambientMotion: true })}
                      >
                        <Sparkles size={12} />
                        <span>动态画卷</span>
                      </button>
                      <button
                        type="button"
                        className={`wl-seg-btn ${effAppearance.ambientMotion === false ? 'active' : ''}`}
                        style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                        onClick={() => setAppearance({ ambientMotion: false })}
                      >
                        <span>静态画面</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      className="wl-btn wl-btn-ghost wl-btn-sm"
                      onClick={() => {
                        setAppearance({
                          uiLayoutStyle: DEFAULT_APPEARANCE.uiLayoutStyle,
                          themeId: DEFAULT_APPEARANCE.themeId,
                          patternId: DEFAULT_APPEARANCE.patternId,
                          transitionMs: DEFAULT_APPEARANCE.transitionMs,
                          cardEdgeStyle: DEFAULT_APPEARANCE.cardEdgeStyle,
                          cardCornerStyle: DEFAULT_APPEARANCE.cardCornerStyle,
                          cardAlpha: DEFAULT_APPEARANCE.cardAlpha,
                          bgOpacity: DEFAULT_APPEARANCE.bgOpacity,
                          ambientMotion: DEFAULT_APPEARANCE.ambientMotion,
                          fontFamily: DEFAULT_APPEARANCE.fontFamily,
                          fontWeight: DEFAULT_APPEARANCE.fontWeight,
                          fontScale: DEFAULT_APPEARANCE.fontScale,
                          textContrast: DEFAULT_APPEARANCE.textContrast,
                          contentWidth: DEFAULT_APPEARANCE.contentWidth,
                          hideExploreInspirations: DEFAULT_APPEARANCE.hideExploreInspirations,
                          customBgDataUrl: '',
                          customBgName: '',
                          activeCustomThemeId: '',
                        });
                      }}
                    >
                      <RotateCcw size={13} />
                      <span>恢复默认</span>
                    </button>
                  </div>
                </div>
                <div className="wl-theme-grid-4a">
                  {THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`wl-theme-card-4a ${effAppearance.themeId === preset.id ? 'selected' : ''}`}
                      title={`${preset.name}（${preset.mode === 'day' ? '日间' : '夜读'}）— ${preset.tagline} · 动效：${preset.fxHint}`}
                      onClick={() =>
                        setAppearance({
                          themeId: preset.id as ThemePresetId,
                          patternId: 'theme-art',
                          activeCustomThemeId: '',
                        })
                      }
                    >
                      <div
                        className="wl-theme-thumb-4a"
                        style={{
                          backgroundColor: preset.vars.paper,
                          backgroundImage: preset.bgImage ? `url("${preset.bgImage}")` : undefined,
                        }}
                      >
                        <div className="wl-swatches">
                          {preset.previewSwatches.map((hex, i) => (
                            <span key={i} className="wl-swatch" style={{ background: hex }} />
                          ))}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, minWidth: 0 }}>
                        <strong style={{ fontSize: '0.82rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {preset.name}
                        </strong>
                        {effAppearance.themeId === preset.id && (
                          <Check size={13} color="var(--accent)" style={{ flexShrink: 0 }} />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Section 2: Unified Font Chips + Contrast / Corners / Edges / Width on Layer 1 */}
              <section className="wl-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Type size={17} color="var(--accent)" />
                    <strong style={{ fontSize: '1.02rem' }}>字体与护眼</strong>
                  </div>
                  <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>共 {FONT_FAMILY_PRESETS.length} 款字体 · 点选即预览</span>
                </div>

                <div className="wl-font-grid-4a">
                  {FONT_FAMILY_PRESETS.map((f) => {
                    const selected = effAppearance.fontFamily === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className={`wl-font-chip-4a ${selected ? 'selected' : ''}`}
                        style={{ fontFamily: f.cssFamily }}
                        title={`${f.name} · ${f.badge} — ${f.sample}`}
                        onClick={() => setAppearance({ fontFamily: f.id as FontFamilyId })}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                        {selected && <Check size={13} color="var(--accent)" style={{ flexShrink: 0 }} />}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 18px', paddingTop: 4 }}>
                  <div className="wl-setting-seg-row">
                    <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>字号</span>
                    <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3">
                      {FONT_SCALES.map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          className={`wl-seg-btn ${effAppearance.fontScale === sc.id ? 'active' : ''}`}
                          onClick={() => setAppearance({ fontScale: sc.id as FontScale })}
                          title={sc.desc}
                        >
                          {sc.id === 'compact' ? '标准' : sc.id === 'comfortable' ? '舒适' : '宽松'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="wl-setting-seg-row">
                    <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>字重</span>
                    <div className="wl-seg-group wl-seg-wrap" data-seg-cols="4">
                      {FONT_WEIGHT_PRESETS.map((fw) => {
                        const [fwLabel, fwNum] = fw.name.split(' ');
                        return (
                          <button
                            key={fw.weight}
                            type="button"
                            className={`wl-seg-btn ${effAppearance.fontWeight === fw.weight ? 'active' : ''}`}
                            style={{ fontWeight: fw.weight }}
                            onClick={() => setAppearance({ fontWeight: fw.weight as FontWeightLevel })}
                          >
                            <span className="wl-fw-name">{fwLabel}</span>
                            {fwNum && <span className="wl-fw-num">{fwNum}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="wl-setting-seg-row">
                    <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>对比度</span>
                    <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2">
                      {(
                        [
                          { id: 'soft' as TextContrastLevel, label: '柔和' },
                          { id: 'standard' as TextContrastLevel, label: '标准清晰' },
                          { id: 'high' as TextContrastLevel, label: '高对比护眼' },
                          { id: 'ultra' as TextContrastLevel, label: '极锐' },
                        ] as const
                      ).map((lv) => (
                        <button
                          key={lv.id}
                          type="button"
                          className={`wl-seg-btn ${(effAppearance.textContrast || 'standard') === lv.id ? 'active' : ''}`}
                          onClick={() => setAppearance({ textContrast: lv.id })}
                          title="加深文字对比并智能提高卡片护眼底度，避免背景色干扰阅读"
                        >
                          {lv.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="wl-setting-seg-row">
                    <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>边角</span>
                    <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2">
                      <button
                        type="button"
                        className={`wl-seg-btn ${(effAppearance.cardCornerStyle || 'rounded') === 'rounded' ? 'active' : ''}`}
                        onClick={() => setAppearance({ cardCornerStyle: 'rounded' as CardCornerStyle })}
                      >
                        温和圆角
                      </button>
                      <button
                        type="button"
                        className={`wl-seg-btn ${effAppearance.cardCornerStyle === 'sharp' ? 'active' : ''}`}
                        onClick={() => setAppearance({ cardCornerStyle: 'sharp' as CardCornerStyle })}
                      >
                        利落方角
                      </button>
                    </div>
                  </div>

                  <div className="wl-setting-seg-row">
                    <span style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--ink-2)' }}>边框</span>
                    <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3">
                      {CARD_EDGE_PRESETS.map((edge) => (
                        <button
                          key={edge.id}
                          type="button"
                          className={`wl-seg-btn ${effAppearance.cardEdgeStyle === edge.id ? 'active' : ''}`}
                          onClick={() => setAppearance({ cardEdgeStyle: edge.id as CardEdgeStyle })}
                          title={edge.desc}
                        >
                          {edge.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {contentWidthControl}
                </div>
              </section>

              {/* Section 3: Unified Collapsed Drawer for Wallpaper, Custom Palette, Opacity & Motion */}
              <SmoothAccordion
                variant="card"
                forceOpen={effAppearance.themeId === 'custom' || Boolean(effAppearance.customBgDataUrl)}
                summary={
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Sparkles size={17} color="var(--accent)" />
                    <strong style={{ fontSize: '1.0rem' }}>自定义壁纸、透明微调与切页动画</strong>
                    {effAppearance.themeId === 'custom' && (
                      <span className="wl-tag accent">
                        {activeCustomPreset ? `使用中：${activeCustomPreset.name}` : '已启用自定义'}
                      </span>
                    )}
                  </div>
                }
                hint={`卡片透光 ${effAppearance.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha}% · ${effAppearance.ambientMotion !== false ? '动效开' : '动效关'}${savedCustomThemes.length > 0 ? ` · 已存 ${savedCustomThemes.length} 套壁纸` : ''}`}
              >
                {opacitySliders}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '14px 24px' }}>
                  {motionAndInspirationControls}
                </div>
                <div style={{ borderTop: '1px solid var(--rule-soft)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {customThemeStudioBody}
                </div>
              </SmoothAccordion>
            </div>
          );
        })()}

        {settingsTab === 'api' && (
          <div key="settings-api" className="wl-tab-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
        {clipboardCandidate && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '10px 14px', borderRadius: 12, background: 'var(--ok-soft)', border: '1px solid var(--ok-border)' }}>
            <div style={{ fontSize: 13, color: 'var(--ink)' }}>
              <ClipboardPaste size={14} style={{ display: 'inline', marginRight: 6, color: 'var(--ok)' }} />
              检测到剪贴板中的 API 密钥：<code>{clipboardCandidate.key.slice(0, 8)}••••{clipboardCandidate.key.slice(-4)}</code>
              {clipboardCandidate.hintProvider ? `（自动识别为 ${MAIN_API_PRESETS.find((p) => p.id === clipboardCandidate.hintProvider)?.name || clipboardCandidate.hintProvider}）` : ''}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="wl-btn wl-btn-ok wl-btn-sm" onClick={() => void handleApplyClipboardKey()}>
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
        )}

        {/* 1. Main Teaching AI Provider (Promoted to Top Screen in 1A) */}
        <section className="wl-card wl-settings-card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <KeyRound size={18} color="var(--accent)" />
              <strong style={{ fontSize: 16 }}>1. 主力伴学 API（DeepSeek 速度首选 · 支持多种免费平台）</strong>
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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 9 }}>
            {MAIN_API_PRESETS.map((p) => {
              const isLive = mainProvider.presetId === p.id && mainActiveReady;
              const hasSaved = Boolean(getSavedMainEntry(p.id)?.apiKey?.trim()) || (p.id === 'custom' && isProviderConfigured(getSavedMainEntry(p.id)));
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`wl-level-option ${mainDraft.presetId === p.id ? 'selected' : ''}`}
                  style={{ padding: '10px 12px', position: 'relative' }}
                  onClick={() => selectMainPreset(p.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, width: '100%' }}>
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
                    <span style={{ fontSize: 11.5, color: p.isFree ? 'var(--ok)' : 'var(--accent)', fontWeight: 600 }}>{p.badge}</span>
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
            <div style={{ fontSize: 13, color: 'var(--ink-2)', background: 'var(--card-bg-sub)', padding: '10px 13px', borderRadius: 11, border: '1px solid var(--rule-soft)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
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
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                接口地址 (Base URL)
              </label>
              <input
                className="wl-input"
                placeholder="https://api.deepseek.com/v1"
                value={mainDraft.baseUrl}
                onChange={({ target: { value } }) => updateMainDraft({ baseUrl: value })}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                模型名称 (Model)
              </label>
              <input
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
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              API Key（本地加密存储 · 每个平台独立保存，切换不丢失）
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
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
              >
                {showMainKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button
                type="button"
                className="wl-btn wl-btn-soft wl-btn-sm"
                disabled={testingMain}
                onClick={handleTestMain}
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
              {mainActiveReady && mainDraft.presetId !== mainProvider.presetId && isProviderConfigured(mainDraft) && (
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

        {/* Compact Default-Collapsed Free API Tutorial Drawer Below Main API (1A) */}
        <SmoothAccordion
          variant="card"
          summary={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <BookOpen size={16} color="var(--accent)" />
              <strong style={{ fontSize: '0.96rem' }}>免费 AI 密钥领取指南（智谱永久免费 · 魔搭等）</strong>
              <span className="wl-tag ok wl-hide-mobile">学生友好 · 复制 Key 回舒芊自动填入</span>
            </div>
          }
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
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
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>{p.name}</strong>
                  <span className="wl-tag accent" style={{ fontSize: 11 }}>{p.domestic ? '国内直连' : '海外直连'}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ok)', fontWeight: 600 }}>{p.freeQuota}</div>
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: 2 }}>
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
        <section className="wl-card wl-settings-card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 15 }}>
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
                          const isLiveVision = visionProvider.presetId === p.id && isProviderConfigured(visionProvider);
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
                        <input
                          className="wl-input"
                          placeholder="视觉 API Base URL"
                          value={visionDraft.baseUrl}
                          onChange={({ target: { value } }) => updateVisionDraft({ baseUrl: value })}
                        />
                        <input
                          className="wl-input"
                          placeholder="视觉模型名（如 glm-4v-flash）"
                          value={visionDraft.model}
                          onChange={({ target: { value } }) => updateVisionDraft({ model: value })}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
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
                        >
                          {showVisionKey ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                        <button
                          type="button"
                          className="wl-btn wl-btn-soft wl-btn-sm"
                          disabled={testingVision}
                          onClick={handleTestVision}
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
                        <div style={{ fontSize: 12.5, color: 'var(--ok)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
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

        {/* 3. Voice Read-Aloud & Foreign Language Dual-Track Studio (v1.8) */}
        <VoiceStudioSection />

        {/* 4. Student Learning Profile & Local Data */}
        <section className="wl-card" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserRound size={18} color="var(--ok)" />
            <strong style={{ fontSize: 16 }}>4. 学习档案与本地数据</strong>
          </div>

          <div className="wl-settings-fields" style={{ gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                你的称呼
              </label>
              <input
                className="wl-input"
                value={studentProfile.name}
                onChange={({ target: { value } }) =>
                  updateSettings((prev) => ({
                    ...prev,
                    studentProfile: { ...prev.studentProfile, name: value },
                  }))
                }
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                当前学习阶段（决定讲解深浅与比喻风格）
              </label>
              <select
                className="wl-select"
                value={studentProfile.stage}
                onChange={({ target: { value } }) =>
                  updateSettings((prev) => ({
                    ...prev,
                    studentProfile: {
                      ...prev.studentProfile,
                      stage: value as StudentProfile['stage'],
                    },
                  }))
                }
              >
                {(['初中', '高中', '大学', '考研/考证', '自学/通用'] as const).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '12px 14px',
              borderRadius: 12,
              background: 'var(--card-bg-sub)',
              border: '1px solid var(--rule-soft)',
            }}
          >
            <div className="wl-setting-seg-row" style={{ justifyContent: 'space-between', width: '100%' }}>
              <strong style={{ fontSize: 14 }}>讲解节奏与科普深度</strong>
              <div className="wl-seg-group wl-seg-wrap" data-seg-cols="3" role="group" aria-label="讲解节奏与科普深度">
                {(
                  [
                    { id: 'auto', label: '按场景自动' },
                    { id: 'deep', label: '全部科普深讲' },
                    { id: 'compact', label: '全部小步互动' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`wl-seg-btn ${(db.settings.teachingDepth || 'auto') === opt.id ? 'active' : ''}`}
                    style={{ padding: '4px 10px', fontSize: 12.5 }}
                    onClick={() =>
                      updateSettings((prev) => ({
                        ...prev,
                        teachingDepth: opt.id,
                      }))
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
              默认「按场景自动」：书桌刷题保持精炼高效、直击得分点；自由探索默认切换到「深度科普漫游」，先连贯讲透概念渊源与典故，讲完后附带顺势引导问答与多候选选项帮记忆，不半路打断思路（自由探索顶部栏也可随时一键切换）。
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              padding: '12px 14px',
              borderRadius: 12,
              background: 'var(--card-bg-sub)',
              border: '1px solid var(--rule-soft)',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={db.settings.academicVerification?.enabled !== false}
                onChange={({ target: { checked } }) =>
                  updateSettings((prev) => ({
                    ...prev,
                    academicVerification: { enabled: checked },
                  }))
                }
              />
              <ShieldCheck size={16} color="var(--ok)" />
              <span>学术来源考据与联网交叉核验（推荐开启）</span>
            </label>
            <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5, paddingLeft: 24 }}>
              讲题或自由探索涉及具体理论、定律、经典实验与人物时，舒芊会自动附上可折叠来源考据卡，并通过 OpenAlex 学术库与中文维基百科一键交叉核验，降低 AI 幻觉风险。
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 14px',
              borderRadius: 12,
              background: 'var(--card-bg-sub)',
              border: '1px solid var(--rule-soft)',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
              <Sparkles size={13} style={{ display: 'inline', marginRight: 5 }} />
              {t.dataLocationPrefix}<code style={{ fontSize: 12.5 }}>{dataPath || 'Local Storage'}</code>
            </div>
            {isDesktopElectron() && window.warmlamp && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {window.warmlamp.chooseDataDir && (
                  <button
                    className="wl-btn wl-btn-soft wl-btn-sm"
                    onClick={() => void handleChooseDataDir()}
                  >
                    <FolderCog size={14} />
                    <span>{t.changeDataDirBtn}</span>
                  </button>
                )}
                <button
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() => window.warmlamp?.openDataFolder()}
                >
                  <FolderOpen size={14} />
                  <span>{t.openDataDirBtn}</span>
                </button>
              </div>
            )}
          </div>
          {dataDirMsg && (
            <div style={{ fontSize: 12.5, color: 'var(--ok)', fontWeight: 600 }}>{dataDirMsg}</div>
          )}

          {/* U1: Cross-Device Export & Smart Merge Backup */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '13px 14px',
              borderRadius: 12,
              background: 'var(--card-bg-sub)',
              border: '1px solid var(--rule)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14 }}>跨设备数据备份与智能合并（电脑 ↔ 手机）</strong>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink-2)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={backupIncludeKeys}
                  onChange={(e) => setBackupIncludeKeys(e.target.checked)}
                />
                <span>导出时包含 API 密钥</span>
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                onClick={() => setLanSyncOpen(true)}
              >
                <QrCode size={14} />
                <span>局域网 Wi-Fi 扫码同步</span>
              </button>
              <button type="button" className="wl-btn wl-btn-soft wl-btn-sm" onClick={handleExportBackup}>
                <Download size={14} />
                <span>导出完整备份 (.json)</span>
              </button>
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-sm"
                onClick={() => backupInputRef.current?.click()}
              >
                <UploadCloud size={14} />
                <span>导入备份合并 / 恢复</span>
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleBackupFileSelected(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {backupPending && (
              <div
                style={{
                  padding: '11px 12px',
                  borderRadius: 11,
                  background: 'var(--sheet)',
                  border: '1.5px solid var(--accent-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12.8, fontWeight: 600 }}>
                  准备导入「{backupPending.filename}」：含书桌 {backupPending.data.materials.length} 份、对话 {(backupPending.data.chats || []).length} 组、探索 {backupPending.data.explorations.length} 项、模型 {backupPending.data.mentalModels.length} 条、记忆 {(backupPending.data.learnerMemories || []).length} 条
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--ink-2)' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={backupPending.importSettings}
                      onChange={(e) => setBackupPending((p) => (p ? { ...p, importSettings: e.target.checked } : p))}
                    />
                    <span>同步外观与伴学设置</span>
                  </label>
                  {backupPending.includesApiKeys && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={backupPending.importApiKeys}
                        onChange={(e) => setBackupPending((p) => (p ? { ...p, importApiKeys: e.target.checked } : p))}
                      />
                      <span>覆盖导入其中的 API 密钥</span>
                    </label>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="wl-btn wl-btn-primary wl-btn-sm" onClick={() => handleApplyBackupImport('merge')}>
                    智能合并到当前设备（推荐）
                  </button>
                  <button type="button" className="wl-btn wl-btn-ghost wl-btn-sm" onClick={() => handleApplyBackupImport('replace')}>
                    全量覆盖恢复
                  </button>
                  <button type="button" className="wl-btn wl-btn-ghost wl-btn-sm" onClick={() => setBackupPending(null)}>
                    取消
                  </button>
                </div>
              </div>
            )}

            {backupMsg && (
              <div style={{ fontSize: 12.5, fontWeight: 600, color: backupMsg.ok ? 'var(--ok)' : 'var(--err)' }}>
                {backupMsg.text}
              </div>
            )}
          </div>

          {/* Gentle GitHub Releases Update Check */}
          <div className="wl-version-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 14 }}>版本与更新检查</strong>
                <span className="wl-version-badge wl-mono-num">v{appVersion}</span>
                {updateInfo?.hasUpdate && (
                  <span className="wl-version-new-pill wl-mono-num">
                    可更新至 v{updateInfo.latestVersion}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  disabled={checkingUpdate}
                  onClick={() => void handleManualCheckUpdate()}
                >
                  {checkingUpdate ? <Loader2 size={13} className="wl-spin" /> : <RefreshCw size={13} />}
                  <span>{checkingUpdate ? '正在检查…' : '检查更新'}</span>
                </button>
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() => openSafeExternalUrl(updateInfo?.releaseUrl || SHUQIAN_RELEASES_PAGE_URL)}
                >
                  <ExternalLink size={13} />
                  <span>GitHub Releases</span>
                </button>
              </div>
            </div>
            <div style={{ fontSize: 12.4, color: 'var(--ink-2)', lineHeight: 1.55 }}>
              {updateStatusMsg ? (
                <span>{updateStatusMsg}</span>
              ) : updateInfo?.hasUpdate ? (
                <span>
                  检测到新版本 <strong className="wl-mono-num">v{updateInfo.latestVersion}</strong>
                  {updateInfo.releaseNotes ? `：${updateInfo.releaseNotes}` : '，可按需前往 GitHub Releases 下载安装包。'}
                </span>
              ) : (
                <span>启动时每 12 小时静默核对一次 GitHub Releases，无弹窗打扰；离线环境下完全静默。</span>
              )}
            </div>
          </div>
        </section>
          </div>
        )}
      </div>

      <LanSyncModal open={lanSyncOpen} onClose={() => setLanSyncOpen(false)} />

      <WallpaperCropModal
        open={Boolean(cropDraft)}
        imageSrc={cropDraft?.src || null}
        fileName={cropDraft?.name}
        onCancel={() => setCropDraft(null)}
        onConfirm={(dataUrl) => void handleConfirmCroppedWallpaper(dataUrl)}
      />
    </div>
  );
};
