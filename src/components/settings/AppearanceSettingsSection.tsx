import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { getDict } from '../../core/i18n/translations';
import { useStore } from '../../core/store/store';
import {
  applyAppearanceToDocument,
  DEFAULT_APPEARANCE,
  FROSTED_GLASS_PRESETS,
  isPortraitMobileViewport,
  normalizeAppearance,
  preloadAllPresetWallpapers,
  preloadAndDecodeWallpaper,
  resolveTargetWallpaperUrl,
  runThemeSwitchTransition,
  switchUiLayoutAppearance,
  THEME_PRESETS,
} from '../../core/theme/themes';
import { SpringPillBg } from '../SpringPillBg';
import {
  AppearanceSettings,
  CustomThemePreset,
  FrostedGlassMode,
  ThemePresetId,
  UiLayoutStyle,
} from '../../core/types';
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Crop,
  ImagePlus,
  Palette,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from '../ShuQianIcons';
import { SmoothAccordion } from '../SmoothCollapse';
import { WallpaperCropModal } from '../WallpaperCropModal';
import {
  extractPaletteFromImage,
  isHexDark,
  readFileAsDataUrl,
} from './settings-catalog';

interface AppearanceSettingsSectionProps {
  searchQuery?: string;
}

export const AppearanceSettingsSection: React.FC<AppearanceSettingsSectionProps> = ({
  searchQuery = '',
}) => {
  const { db, updateSettings } = useStore();
  const { appearance } = db.settings;
  const effAppearance = normalizeAppearance(appearance);
  const t = getDict(effAppearance.language);
  const isClean4A = effAppearance.uiLayoutStyle === 'clean4a';
  const savedCustomThemes = effAppearance.savedCustomThemes || [];
  const activeCustomPreset =
    effAppearance.themeId === 'custom' && effAppearance.activeCustomThemeId
      ? savedCustomThemes.find((p) => p.id === effAppearance.activeCustomThemeId) || null
      : null;

  const [bgUploadError, setBgUploadError] = useState('');
  const [cropDraft, setCropDraft] = useState<{ src: string; name: string } | null>(null);
  const [customPresetName, setCustomPresetName] = useState('');
  const [includeBgInPreset, setIncludeBgInPreset] = useState(true);
  const [presetToast, setPresetToast] = useState('');
  const presetToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const layoutSwitchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (presetToastTimer.current) clearTimeout(presetToastTimer.current);
      if (layoutSwitchTimer.current) clearTimeout(layoutSwitchTimer.current);
    };
  }, []);

  const flashPresetToast = (msg: string) => {
    setPresetToast(msg);
    if (presetToastTimer.current) clearTimeout(presetToastTimer.current);
    presetToastTimer.current = setTimeout(() => setPresetToast(''), 3200);
  };

  useEffect(() => {
    void preloadAllPresetWallpapers(isPortraitMobileViewport(), 1500);
  }, []);

  const setAppearance = (patch: Partial<AppearanceSettings>) => {
    updateSettings((prev) => ({
      ...prev,
      appearance: {
        ...normalizeAppearance(prev.appearance),
        ...patch,
        uiVersion: DEFAULT_APPEARANCE.uiVersion,
        customColors: patch.customColors
          ? {
              ...(prev.appearance.customColors || {
                paper: '#F7F1E7',
                sheet: '#FFFCF6',
                accent: '#B4603E',
              }),
              ...patch.customColors,
            }
          : prev.appearance.customColors,
      },
    }));
  };

  const applyThemeWithRipple = (
    patch: Partial<AppearanceSettings>,
    event?: React.MouseEvent<HTMLElement>
  ) => {
    const nextAppearance = normalizeAppearance({
      ...effAppearance,
      ...patch,
      customColors: patch.customColors
        ? {
            ...(effAppearance.customColors || {
              paper: '#F7F1E7',
              sheet: '#FFFCF6',
              accent: '#B4603E',
            }),
            ...patch.customColors,
          }
        : effAppearance.customColors,
    });
    void runThemeSwitchTransition({
      currentAppearance: effAppearance,
      nextAppearance,
      event,
      commit: () => setAppearance(patch),
    });
  };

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
            frostedGlass: effAppearance.frostedGlass ?? DEFAULT_APPEARANCE.frostedGlass,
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
                  frostedGlass: effAppearance.frostedGlass ?? DEFAULT_APPEARANCE.frostedGlass,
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

  const handleApplySavedCustomTheme = (
    preset: CustomThemePreset,
    event?: React.MouseEvent<HTMLElement>
  ) => {
    applyThemeWithRipple(
      {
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
        ...(preset.frostedGlass ? { frostedGlass: preset.frostedGlass } : {}),
        customBgDataUrl: preset.customBgDataUrl || '',
        customBgName: preset.customBgName || '',
      },
      event
    );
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

  const searchCustomOpened = /壁纸|裁切|裁剪|配色|调色|自定义|wallpaper|custom/i.test(searchQuery);
  const currentFrost = effAppearance.frostedGlass || DEFAULT_APPEARANCE.frostedGlass;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: isClean4A ? 16 : 18 }}>
      {/* 1. UI Layout Style Switcher */}
      <section className="wl-card wl-settings-card" style={{ padding: isClean4A ? '16px 20px' : '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SlidersHorizontal size={17} color="var(--accent)" />
            <strong style={{ fontSize: '1.02rem' }}>界面风格方案</strong>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
            主题、壁纸、字体与对比度共用，边角/描边/透光/磨砂/动效各存一份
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

      {/* 2. Unified 8-Theme 4x2 Compact Grid */}
      <section className="wl-card wl-settings-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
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
                {effAppearance.ambientMotion !== false && (
                  <SpringPillBg layoutId="wl-seg-appearance-motion-quick" />
                )}
                <Sparkles size={12} />
                <span>动态画卷</span>
              </button>
              <button
                type="button"
                className={`wl-seg-btn ${effAppearance.ambientMotion === false ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                onClick={() => setAppearance({ ambientMotion: false })}
              >
                {effAppearance.ambientMotion === false && (
                  <SpringPillBg layoutId="wl-seg-appearance-motion-quick" />
                )}
                <span>静态画面</span>
              </button>
            </div>
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={(e) => {
                applyThemeWithRipple(
                  {
                    uiLayoutStyle: DEFAULT_APPEARANCE.uiLayoutStyle,
                    themeId: DEFAULT_APPEARANCE.themeId,
                    patternId: DEFAULT_APPEARANCE.patternId,
                    transitionMs: DEFAULT_APPEARANCE.transitionMs,
                    cardEdgeStyle: DEFAULT_APPEARANCE.cardEdgeStyle,
                    cardCornerStyle: DEFAULT_APPEARANCE.cardCornerStyle,
                    cardAlpha: DEFAULT_APPEARANCE.cardAlpha,
                    frostedGlass: DEFAULT_APPEARANCE.frostedGlass,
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
                  },
                  e
                );
              }}
            >
              <RotateCcw size={13} />
              <span>恢复默认</span>
            </button>
          </div>
        </div>

        <div className="wl-theme-grid-4a">
          {THEME_PRESETS.map((preset) => {
            const preheatPreset = () => {
              const targetUrl = resolveTargetWallpaperUrl({
                ...effAppearance,
                themeId: preset.id as ThemePresetId,
                patternId: 'theme-art',
                activeCustomThemeId: '',
              });
              if (targetUrl) void preloadAndDecodeWallpaper(targetUrl, 1200);
            };
            return (
            <button
              key={preset.id}
              type="button"
              className={`wl-theme-card-4a ${effAppearance.themeId === preset.id ? 'selected' : ''}`}
              title={`${preset.name}（${preset.mode === 'day' ? '日间' : '夜读'}）— ${preset.tagline} · 动效：${preset.fxHint}`}
              onPointerDown={preheatPreset}
              onPointerEnter={preheatPreset}
              onFocus={preheatPreset}
              onClick={(e) =>
                applyThemeWithRipple(
                  {
                    themeId: preset.id as ThemePresetId,
                    patternId: 'theme-art',
                    activeCustomThemeId: '',
                  },
                  e
                )
              }
            >
              <div
                className="wl-theme-thumb-4a"
                style={{
                  backgroundColor: preset.vars.paper,
                  backgroundImage: (() => {
                    const thumb = isPortraitMobileViewport()
                      ? preset.mobileBgImage || preset.bgImage
                      : preset.bgImage;
                    return thumb ? `url("${thumb}")` : undefined;
                  })(),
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
            );
          })}
        </div>
      </section>

      {/* 3. Frosted Glass, Card Opacity, Background Color & Ambient Motion */}
      <section className="wl-card wl-settings-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={17} color="var(--accent)" />
            <strong style={{ fontSize: '1.02rem' }}>磨砂质感与透光微调</strong>
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
            拖动即刻生效，当前界面即真实透光与磨砂层次
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px 16px',
          }}
        >
          <div className="wl-setting-seg-row" style={{ flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--ink)' }}>全局磨砂玻璃</span>
            <div
              className="wl-seg-group wl-seg-wrap wl-frost-seg"
              data-seg-cols="3"
              role="group"
              aria-label="全局磨砂玻璃强度"
            >
              {FROSTED_GLASS_PRESETS.map((fg) => (
                <button
                  key={fg.id}
                  type="button"
                  className={`wl-seg-btn ${currentFrost === fg.id ? 'active' : ''}`}
                  title={fg.desc}
                  onClick={() => setAppearance({ frostedGlass: fg.id as FrostedGlassMode })}
                >
                  {currentFrost === fg.id && <SpringPillBg layoutId="wl-seg-appearance-frost" />}
                  {fg.name}
                </button>
              ))}
            </div>
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--ink-2)' }}>
            {FROSTED_GLASS_PRESETS.find((fg) => fg.id === currentFrost)?.desc}
          </span>
        </div>

        <div className="wl-slider-panel">
          <label className="wl-slider-item" htmlFor="wl-set-card-alpha">
            <span>{t.cardAlphaLabel}</span>
            <input
              id="wl-set-card-alpha"
              type="range"
              min={0}
              max={100}
              value={effAppearance.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha}
              onChange={(e) => setAppearance({ cardAlpha: Number(e.target.value) })}
            />
            <code className="wl-mono-num" style={{ minWidth: 42, color: 'var(--ink-2)' }}>
              {effAppearance.cardAlpha ?? DEFAULT_APPEARANCE.cardAlpha}%
            </code>
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 500 }}>
              （0% 水晶通透玻璃 ↔ 100% 实底厚纸）
            </span>
          </label>

          <label className="wl-slider-item" htmlFor="wl-set-bg-opacity">
            <span>{t.bgOpacityLabel}</span>
            <input
              id="wl-set-bg-opacity"
              type="range"
              min={0}
              max={100}
              value={effAppearance.bgOpacity ?? DEFAULT_APPEARANCE.bgOpacity}
              onChange={(e) => setAppearance({ bgOpacity: Number(e.target.value) })}
            />
            <code className="wl-mono-num" style={{ minWidth: 42, color: 'var(--ink-2)' }}>
              {effAppearance.bgOpacity ?? DEFAULT_APPEARANCE.bgOpacity}%
            </code>
          </label>
        </div>

        <div className="wl-setting-seg-row">
          <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--ink-2)' }}>主题背景形态</span>
          <div className="wl-seg-group wl-seg-wrap" data-seg-cols="2" role="group" aria-label="主题背景动态与静态切换">
            <button
              type="button"
              className={`wl-seg-btn ${effAppearance.ambientMotion !== false ? 'active' : ''}`}
              onClick={() => setAppearance({ ambientMotion: true })}
            >
              {effAppearance.ambientMotion !== false && (
                <SpringPillBg layoutId="wl-seg-appearance-motion" />
              )}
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
              {effAppearance.ambientMotion === false && (
                <SpringPillBg layoutId="wl-seg-appearance-motion" />
              )}
              静态画面（纯静谧壁纸）
            </button>
          </div>
        </div>
      </section>

      {/* 4. Custom Wallpaper Cropper & Smart 5-Color Theme Studio */}
      <SmoothAccordion
        variant="card"
        forceOpen={
          effAppearance.themeId === 'custom' ||
          Boolean(effAppearance.customBgDataUrl) ||
          searchCustomOpened
        }
        summary={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <ImagePlus size={17} color="var(--accent)" />
            <strong style={{ fontSize: '1.0rem' }}>自定义壁纸裁剪与智能配色方案</strong>
            {effAppearance.themeId === 'custom' && (
              <span className="wl-tag accent">
                {activeCustomPreset ? `使用中：${activeCustomPreset.name}` : '已启用自定义'}
              </span>
            )}
          </div>
        }
        hint={
          savedCustomThemes.length > 0
            ? `已保存 ${savedCustomThemes.length} 套个人主题`
            : '上传壁纸支持可视化裁切与一键提取配色'
        }
      >
        {effAppearance.themeId !== 'custom' && (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="wl-btn wl-btn-soft wl-btn-sm"
              onClick={(e) => applyThemeWithRipple({ themeId: 'custom' }, e)}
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
              const inputId = `wl-custom-color-${item.key}`;
              return (
                <div key={item.key} className="wl-custom-color-tile">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <label htmlFor={inputId}>{item.label}</label>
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
                    <code className="wl-mono-num" style={{ fontSize: '0.78rem', color: 'var(--ink-2)' }}>
                      {isAuto ? 'AUTO' : val.toUpperCase()}
                    </code>
                    <input
                      id={inputId}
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
          <label htmlFor="wl-custom-theme-name" className="wl-sr-only">
            个人主题预设名称
          </label>
          <input
            id="wl-custom-theme-name"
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
              我保存的个人主题预设（<span className="wl-mono-num">{savedCustomThemes.length}</span> 套）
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
                    className={`wl-custom-preset-card ${isSelected ? 'selected' : ''}`}
                    onPointerEnter={() => {
                      if (preset.customBgDataUrl) {
                        void preloadAndDecodeWallpaper(preset.customBgDataUrl, 1200);
                      }
                    }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('button')) return;
                      handleApplySavedCustomTheme(preset, e);
                    }}
                  >
                    <button
                      type="button"
                      onClick={(e) => handleApplySavedCustomTheme(preset, e)}
                      aria-label={`切换个人主题 ${preset.name}`}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        background: 'none',
                        border: 0,
                        padding: 0,
                        cursor: 'pointer',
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
                    </button>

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
      </SmoothAccordion>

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
