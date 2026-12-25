// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackgroundPattern } from '../src/components/BackgroundPattern';
import { SpringPillBg } from '../src/components/SpringPillBg';
import { PageTransitionPane, TransitionStage } from '../src/components/PageTransitionPane';
import {
  mergeReorderedSubsetIds,
  sortMentalModels,
  sortTasksByPinnedAndRecent,
} from '../src/core/pedagogy/scroll-policy';
import { AnimatePresence } from 'motion/react';
import {
  advanceDualWallpaperSlots,
  applyAppearanceToDocument,
  commitDualWallpaperSlot,
  computeFrostedGlassTokens,
  computeMotionDurationTokens,
  computePageTransitionTiming,
  computeThemeRippleDurationMs,
  consumeLastThemeTransitionOrigin,
  computeThemeRippleRadius,
  createInitialDualWallpaperState,
  DEFAULT_APPEARANCE,
  extractStyleProfile,
  extractThemeClickOrigin,
  FROSTED_GLASS_PRESETS,
  getCachedWallpaperDrawable,
  getCachedWallpaperImage,
  getWallpaperDecodeCacheSize,
  isWallpaperDecoded,
  normalizeAppearance,
  preloadAllMobilePresetWallpapers,
  preloadAllPresetWallpapers,
  preloadAndDecodeWallpaper,
  registerWallpaperUnderlayPreparer,
  resetAppliedAppearanceCache,
  resetWallpaperDecodeCache,
  runThemeSwitchTransition,
  switchUiLayoutAppearance,
} from '../src/core/theme/themes';

describe('v3.3.0 Batch 1 — Dual-Slot Wallpaper Pre-Decode & Cache', () => {
  beforeEach(() => {
    resetWallpaperDecodeCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps base slot mounted while pre-decoding and fades incoming slot in without key remounts', () => {
    const s0 = createInitialDualWallpaperState('./backgrounds/journal-bookmark.jpg');
    expect(s0).toEqual({
      activeSlot: 'a',
      slotA: './backgrounds/journal-bookmark.jpg',
      slotB: '',
      fadingSlot: null,
    });

    // Switch to cosmos: slot A stays base, slot B takes incoming image as fadingSlot
    const s1 = advanceDualWallpaperSlots(s0, './backgrounds/cosmos.jpg');
    expect(s1).toEqual({
      activeSlot: 'a',
      slotA: './backgrounds/journal-bookmark.jpg',
      slotB: './backgrounds/cosmos.jpg',
      fadingSlot: 'b',
    });

    // Commit transition: slot B becomes active base, slot A clears cleanly
    const s2 = commitDualWallpaperSlot(s1);
    expect(s2).toEqual({
      activeSlot: 'b',
      slotA: '',
      slotB: './backgrounds/cosmos.jpg',
      fadingSlot: null,
    });

    // Switch back to whale: alternates back to slot A
    const s3 = advanceDualWallpaperSlots(s2, './backgrounds/whale.jpg');
    expect(s3.activeSlot).toBe('b');
    expect(s3.fadingSlot).toBe('a');
    expect(s3.slotA).toBe('./backgrounds/whale.jpg');
    expect(s3.slotB).toBe('./backgrounds/cosmos.jpg');

    // Immediate swap (static mode / reduced motion / View Transition active) commits synchronously
    const s4 = advanceDualWallpaperSlots(s2, './backgrounds/meadow.jpg', { immediate: true });
    expect(s4).toEqual({
      activeSlot: 'a',
      slotA: './backgrounds/meadow.jpg',
      slotB: '',
      fadingSlot: null,
    });
  });

  it('preloads and retains strong HTMLImageElement LRU references and falls back cleanly on timeout', async () => {
    class MockImage {
      decoding = '';
      complete = false;
      naturalWidth = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = '';
      set src(val: string) {
        this._src = val;
        queueMicrotask(() => {
          this.complete = true;
          this.naturalWidth = 1920;
          this.onload?.();
        });
      }
      get src() {
        return this._src;
      }
      decode() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal('Image', MockImage as unknown as typeof Image);

    const ok = await preloadAndDecodeWallpaper('./backgrounds/salt-blue.jpg', 200);
    expect(ok).toBe(true);
    expect(isWallpaperDecoded('./backgrounds/salt-blue.jpg')).toBe(true);
    const cachedImg = getCachedWallpaperImage('./backgrounds/salt-blue.jpg');
    expect(cachedImg).toBeInstanceOf(MockImage);

    // Subsequent call resolves immediately from decoded cache
    const cachedOk = await preloadAndDecodeWallpaper('./backgrounds/salt-blue.jpg', 50);
    expect(cachedOk).toBe(true);

    // LRU cap stays bounded when many unique wallpapers are decoded
    for (let i = 0; i < 20; i++) {
      await preloadAndDecodeWallpaper(`./backgrounds/extra-${i}.jpg`, 100);
    }
    expect(getWallpaperDecodeCacheSize()).toBeLessThanOrEqual(16);

    // Hanging image resolves false cleanly after timeout without throwing
    class HangingImage {
      decoding = '';
      complete = false;
      naturalWidth = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = '';
    }
    vi.stubGlobal('Image', HangingImage as unknown as typeof Image);
    const timedOut = await preloadAndDecodeWallpaper('./backgrounds/hanging.jpg', 45);
    expect(timedOut).toBe(false);
    expect(isWallpaperDecoded('./backgrounds/hanging.jpg')).toBe(false);
  });

  it('renders real <img> slots and synchronizes target wallpaper on frame 0 during View Transitions', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        React.createElement(BackgroundPattern, {
          appearance: { ...DEFAULT_APPEARANCE, themeId: 'journal' },
        })
      );
    });

    const initialImg = host.querySelector('img[data-bg-slot="a"]') as HTMLImageElement | null;
    expect(initialImg).not.toBeNull();
    expect(initialImg?.getAttribute('src')).toBe('./backgrounds/journal-bookmark.jpg');
    expect(initialImg?.className).toContain('is-slot-base');
    expect(host.querySelector('div[data-bg-slot="a"]')).toBeNull();

    // Under active View Transition, switching theme updates the active <img> src synchronously
    document.documentElement.dataset.themeVt = '1';
    await act(async () => {
      root.render(
        React.createElement(BackgroundPattern, {
          appearance: { ...DEFAULT_APPEARANCE, themeId: 'cosmos' },
        })
      );
    });
    const vtImg = host.querySelector('img[data-bg-slot="a"]') as HTMLImageElement | null;
    expect(vtImg?.getAttribute('src')).toBe('./backgrounds/night-cosmos.svg');
    expect(vtImg?.className).toContain('is-slot-base');
    document.documentElement.dataset.themeVt = '0';

    // Non-VT fallback uses top-layer fade-out (new <img> mounted underneath as is-slot-underlay, old fades out on top)
    class InstantFallbackImg {
      decoding = '';
      complete = true;
      naturalWidth = 1920;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = '';
      decode() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal('Image', InstantFallbackImg as unknown as typeof Image);
    await act(async () => {
      root.render(
        React.createElement(BackgroundPattern, {
          appearance: { ...DEFAULT_APPEARANCE, themeId: 'whale' },
        })
      );
      await new Promise((r) => setTimeout(r, 80));
    });
    const imgA = host.querySelector('img[data-bg-slot="a"]');
    const imgB = host.querySelector('img[data-bg-slot="b"]');
    expect(imgA).not.toBeNull();
    expect(imgB).not.toBeNull();
    expect(imgB?.className).toContain('is-slot-underlay');
    expect(imgA?.className).toMatch(/is-slot-top-hold|is-slot-fading-out/);

    await act(async () => {
      await new Promise((r) => setTimeout(r, 480));
    });
    const promotedImg = host.querySelector('img[data-bg-slot="b"]');
    expect(promotedImg?.getAttribute('src')).toBe('./backgrounds/night-whale.jpg');
    expect(promotedImg?.className).toContain('is-slot-base');
    expect(host.querySelector('img[data-bg-slot="a"]')).toBeNull();

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});

describe('v3.3.1 — Unified Mobile & Desktop Circular View Transition (Zero Veil Flicker)', () => {
  beforeEach(() => {
    resetWallpaperDecodeCache();
    resetAppliedAppearanceCache();
    delete document.documentElement.dataset.themeVeil;
    delete document.documentElement.dataset.themeVt;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  it('uses unified zero-stall GPU canvas radial-ripple + atomic snap on BOTH mobile and desktop (zero startViewTransition freeze)', async () => {
    class InstantImage {
      decoding = '';
      complete = true;
      naturalWidth = 1080;
      naturalHeight = 1080;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = '';
      decode() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal('Image', InstantImage as unknown as typeof Image);
    const prepareSpy = vi.fn(async () => {});
    registerWallpaperUnderlayPreparer(prepareSpy);

    const startVtSpy = vi.fn((cb: () => void) => {
      cb();
      return { ready: Promise.resolve(), finished: Promise.resolve() };
    });
    Object.defineProperty(document, 'startViewTransition', {
      value: startVtSpy,
      configurable: true,
      writable: true,
    });

    // 1. Mobile viewport: skips startViewTransition & prepareWallpaperUnderlay, records exact tapped origin for GPU <canvas>
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('max-width: 760px') || query.includes('max-width: 900px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const mobileCommit = vi.fn();
    await runThemeSwitchTransition({
      currentAppearance: { ...DEFAULT_APPEARANCE, themeId: 'journal', transitionMs: 280 },
      nextAppearance: { ...DEFAULT_APPEARANCE, themeId: 'cosmos', transitionMs: 280 },
      event: { clientX: 340, clientY: 28, detail: 1 },
      commit: mobileCommit,
    });

    expect(startVtSpy).not.toHaveBeenCalled();
    expect(prepareSpy).not.toHaveBeenCalled();
    expect(mobileCommit).toHaveBeenCalledTimes(1);
    expect(isWallpaperDecoded('./backgrounds/mobile/cosmos-mobile.jpg')).toBe(true);
    expect(getCachedWallpaperDrawable('./backgrounds/mobile/cosmos-mobile.jpg')).not.toBeNull();
    expect(document.documentElement.dataset.themeVeil).toBeUndefined();
    const mobileOrigin = consumeLastThemeTransitionOrigin(2000);
    expect(mobileOrigin).not.toBeNull();
    expect(mobileOrigin?.x).toBe(340);
    expect(mobileOrigin?.y).toBe(28);
    expect(consumeLastThemeTransitionOrigin(2000)).toBeNull();
    expect(computeThemeRippleDurationMs(280, true)).toBe(420);
    expect(computeThemeRippleDurationMs(480, true)).toBe(520);
    expect(computeThemeRippleDurationMs(680, true)).toBe(620);

    // Same-polarity switch keeps themeSnap locked (never overwrites with 220ms themeSwitching lag)
    document.documentElement.dataset.themeSnap = '1';
    applyAppearanceToDocument({ ...DEFAULT_APPEARANCE, themeId: 'whale', transitionMs: 280 });
    expect(document.documentElement.dataset.themeSnap).toBe('1');
    expect(document.documentElement.dataset.themeSwitching).toBe('0');
    document.documentElement.dataset.themeSnap = '0';

    // Mobile idle helper warms all 8 portrait preset wallpapers into the LRU cache
    await preloadAllMobilePresetWallpapers(300);
    expect(isWallpaperDecoded('./backgrounds/mobile/whale-mobile.jpg')).toBe(true);
    expect(isWallpaperDecoded('./backgrounds/mobile/saltblue-mobile.jpg')).toBe(true);

    // 2. Desktop viewport: ALSO uses unified zero-stall GPU <canvas> radial-ripple (zero startViewTransition cold freeze!)
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    // Desktop preset preheater warms all 8 desktop assets (including night-cosmos.svg) into LRU cache
    await preloadAllPresetWallpapers(false, 300, ['./backgrounds/journal-bookmark.jpg', './backgrounds/night-cosmos.svg']);
    expect(isWallpaperDecoded('./backgrounds/night-cosmos.svg')).toBe(true);
    expect(isWallpaperDecoded('./backgrounds/night-whale.jpg')).toBe(true);
    expect(isWallpaperDecoded('./backgrounds/salt-blue.jpg')).toBe(true);

    const desktopCommit = vi.fn();
    await runThemeSwitchTransition({
      currentAppearance: { ...DEFAULT_APPEARANCE, themeId: 'cosmos', transitionMs: 280 },
      nextAppearance: { ...DEFAULT_APPEARANCE, themeId: 'journal', transitionMs: 280 },
      event: { clientX: 1180, clientY: 32, detail: 1 },
      commit: desktopCommit,
    });

    expect(startVtSpy).not.toHaveBeenCalled();
    expect(prepareSpy).not.toHaveBeenCalled();
    expect(desktopCommit).toHaveBeenCalledTimes(1);
    const desktopOrigin = consumeLastThemeTransitionOrigin(2000);
    expect(desktopOrigin).not.toBeNull();
    expect(desktopOrigin?.x).toBe(1180);
    expect(desktopOrigin?.y).toBe(32);
    expect(computeThemeRippleDurationMs(280, false)).toBe(340);
    expect(document.documentElement.dataset.themeVeil).toBeUndefined();

    registerWallpaperUnderlayPreparer(null);
    Reflect.deleteProperty(document, 'startViewTransition');
  });
});

describe('v3.3.0 Batch 1 — Theme Ripple Geometry & Origin Extraction', () => {
  it('computes exact enclosing radius from any click origin to farthest viewport corner', () => {
    expect(computeThemeRippleRadius(0, 0, 1280, 800)).toBe(Math.ceil(Math.hypot(1280, 800)));
    expect(computeThemeRippleRadius(640, 400, 1280, 800)).toBe(Math.ceil(Math.hypot(640, 400)));
    expect(computeThemeRippleRadius(1200, 40, 1280, 800)).toBe(Math.ceil(Math.hypot(1200, 760)));
  });

  it('extracts pointer click coordinates or falls back to element rect / viewport center on keyboard trigger', () => {
    expect(extractThemeClickOrigin({ clientX: 980, clientY: 36, detail: 1 })).toEqual({ x: 980, y: 36 });

    const mockBtn = {
      getBoundingClientRect: () => ({ left: 100, top: 20, width: 40, height: 32 } as DOMRect),
    } as unknown as EventTarget;
    expect(extractThemeClickOrigin({ clientX: 0, clientY: 0, detail: 0, currentTarget: mockBtn })).toEqual({
      x: 120,
      y: 36,
    });

    expect(extractThemeClickOrigin(undefined, { width: 390, height: 844 })).toEqual({ x: 195, y: 422 });
  });
});

describe('v3.3.0 Batch 1 — Decoupled Feynman Frosted Glass Tokens & Appearance Normalization', () => {
  it('defaults frostedGlass to soft and preserves it across normalize, style profiles, and layout switches', () => {
    expect(DEFAULT_APPEARANCE.frostedGlass).toBe('soft');
    expect(FROSTED_GLASS_PRESETS.map((p) => p.id)).toEqual(['off', 'soft', 'rich']);

    const normDefault = normalizeAppearance();
    expect(normDefault.frostedGlass).toBe('soft');

    const normRich = normalizeAppearance({ frostedGlass: 'rich', cardAlpha: 80 });
    expect(normRich.frostedGlass).toBe('rich');
    expect(extractStyleProfile(normRich).frostedGlass).toBe('rich');

    const switched = switchUiLayoutAppearance(normRich, 'classic');
    expect(switched.styleProfiles?.clean4a?.frostedGlass).toBe('rich');
  });

  it('calibrates dual-coupled 0% -> 100% frosted glass gradient (whisper blur at 0%, progressive thickening across off / soft / rich)', () => {
    // 0% near-clear transparency with whisper blur to separate card edges cleanly (Scheme 1A)
    const off0 = computeFrostedGlassTokens(0, 'off', false);
    expect(off0.enabled).toBe(false);
    expect(off0.blurPx).toBe(0);
    expect(off0.cardAlphaPct).toBe(0);
    expect(off0.veilOpacity).toBe(0);

    const soft0 = computeFrostedGlassTokens(0, 'soft', false);
    expect(soft0.enabled).toBe(true);
    expect(soft0.cardAlphaPct).toBe(0);
    expect(soft0.paneAlphaPct).toBe(0);
    expect(soft0.topbarAlphaPct).toBe(2);
    expect(soft0.controlAlphaPct).toBe(2);
    expect(soft0.veilOpacity).toBe(0);
    expect(soft0.blurPx).toBe(3);
    expect(soft0.mobileBlurPx).toBe(3);
    expect(soft0.saturatePct).toBe(108);

    const rich0 = computeFrostedGlassTokens(0, 'rich', false);
    expect(rich0.cardAlphaPct).toBe(1);
    expect(rich0.paneAlphaPct).toBe(0);
    expect(rich0.topbarAlphaPct).toBe(4);
    expect(rich0.controlAlphaPct).toBe(4);
    expect(rich0.veilOpacity).toBe(0);
    expect(rich0.blurPx).toBe(5);
    expect(rich0.mobileBlurPx).toBe(4);
    expect(rich0.saturatePct).toBe(112);

    // Progressive dual-coupled opacity AND blur gradients across 0% / 25% / 50% / 75% / 100%
    expect([0, 25, 50, 75, 100].map((v) => computeFrostedGlassTokens(v, 'soft', false).cardAlphaPct)).toEqual([
      0, 15, 38, 66, 94,
    ]);
    expect([0, 25, 50, 75, 100].map((v) => computeFrostedGlassTokens(v, 'soft', false).blurPx)).toEqual([
      3, 6, 10, 14, 16,
    ]);
    expect([0, 25, 50, 75, 100].map((v) => computeFrostedGlassTokens(v, 'soft', false).chromeAlphaPct)).toEqual([
      16, 26, 36, 45, 54,
    ]);
    expect([0, 25, 50, 75, 100].map((v) => computeFrostedGlassTokens(v, 'rich', false).chromeAlphaPct)).toEqual([
      18, 29, 40, 50, 60,
    ]);
    expect([0, 25, 50, 75, 100].map((v) => computeFrostedGlassTokens(v, 'off', false).chromeAlphaPct)).toEqual([
      14, 25, 36, 46, 56,
    ]);
    expect([0, 25, 50, 75, 100].map((v) => computeFrostedGlassTokens(v, 'rich', false).cardAlphaPct)).toEqual([
      1, 18, 42, 70, 96,
    ]);
    expect([0, 25, 50, 75, 100].map((v) => computeFrostedGlassTokens(v, 'rich', false).blurPx)).toEqual([
      5, 9, 14, 17, 19,
    ]);

    const off50 = computeFrostedGlassTokens(50, 'off', false);
    expect(off50.enabled).toBe(false);
    expect(off50.blurPx).toBe(0);
    expect(off50.mobileBlurPx).toBe(0);
    expect(off50.cardAlphaPct).toBe(48);

    const soft50 = computeFrostedGlassTokens(50, 'soft', false);
    expect(soft50.blurPx).toBe(10);
    expect(soft50.mobileBlurPx).toBe(9);
    expect(soft50.saturatePct).toBe(128);

    const richDark50 = computeFrostedGlassTokens(50, 'rich', true);
    expect(richDark50.enabled).toBe(true);
    expect(richDark50.blurPx).toBe(14);
    expect(richDark50.mobileBlurPx).toBe(11);
    expect(richDark50.saturatePct).toBe(136);
    expect(richDark50.cardAlphaPct).toBeGreaterThan(computeFrostedGlassTokens(50, 'rich', false).cardAlphaPct);
  });

  it('derives unified motion tokens, ultra-transparent flag, and short-circuits idempotent applyAppearanceToDocument calls', () => {
    resetAppliedAppearanceCache();
    expect(computeMotionDurationTokens(280, true)).toEqual({ sheetMs: 230, modalMs: 190, popoverMs: 140 });
    expect(computeMotionDurationTokens(480, true)).toEqual({ sheetMs: 320, modalMs: 260, popoverMs: 200 });
    expect(computeMotionDurationTokens(680, true)).toEqual({ sheetMs: 420, modalMs: 340, popoverMs: 260 });
    expect(computeMotionDurationTokens(680, false)).toEqual({ sheetMs: 0, modalMs: 0, popoverMs: 0 });

    expect(computePageTransitionTiming(280, true, false)).toEqual({ enterSec: 0.22, exitSec: 0.16, distancePx: 28 });
    expect(computePageTransitionTiming(480, true, true)).toEqual({ enterSec: 0.30, exitSec: 0.20, distancePx: 36 });
    expect(computePageTransitionTiming(680, true, false)).toEqual({ enterSec: 0.38, exitSec: 0.24, distancePx: 28 });
    expect(computePageTransitionTiming(680, false, true)).toEqual({ enterSec: 0, exitSec: 0, distancePx: 0 });

    const appearanceRich = {
      ...DEFAULT_APPEARANCE,
      themeId: 'cosmos' as const,
      cardAlpha: 60,
      frostedGlass: 'rich' as const,
      transitionMs: 480 as const,
    };
    applyAppearanceToDocument(appearanceRich);

    const root = document.documentElement;
    expect(root.dataset.frosted).toBe('rich');
    expect(root.dataset.ultraTransparent).toBe('0');
    expect(root.style.getPropertyValue('--frost-blur')).toBe('15px');
    expect(root.style.getPropertyValue('--frost-blur-mobile')).toBe('12px');
    expect(root.style.getPropertyValue('--frost-saturate')).toBe('138%');
    expect(root.style.getPropertyValue('--motion-sheet-ms')).toBe('320ms');
    expect(root.style.getPropertyValue('--motion-modal-ms')).toBe('260ms');
    expect(root.style.getPropertyValue('--motion-popover-ms')).toBe('200ms');

    // Exact duplicate call short-circuits without rewriting 40+ CSS variables
    const setPropSpy = vi.spyOn(root.style, 'setProperty');
    applyAppearanceToDocument(appearanceRich);
    expect(setPropSpy).not.toHaveBeenCalled();

    // Changing cardAlpha to 0% & ambientMotion false updates CSS variables immediately
    applyAppearanceToDocument({
      ...DEFAULT_APPEARANCE,
      cardAlpha: 0,
      frostedGlass: 'soft',
      ambientMotion: false,
    });
    expect(setPropSpy).toHaveBeenCalled();
    expect(root.dataset.frosted).toBe('soft');
    expect(root.dataset.ultraTransparent).toBe('1');
    expect(root.style.getPropertyValue('--frost-blur')).toBe('3px');
    expect(root.style.getPropertyValue('--chrome-alpha-pct')).toBe('16%');
    expect(root.style.getPropertyValue('--bg-veil-opacity')).toBe('0');
    expect(root.style.getPropertyValue('--card-alpha-pct')).toBe('0%');
    expect(root.style.getPropertyValue('--motion-sheet-ms')).toBe('0ms');
    expect(root.style.getPropertyValue('--motion-modal-ms')).toBe('0ms');
    expect(root.style.getPropertyValue('--motion-popover-ms')).toBe('0ms');
    setPropSpy.mockRestore();

    applyAppearanceToDocument({
      ...DEFAULT_APPEARANCE,
      frostedGlass: 'off',
    });
    expect(root.dataset.frosted).toBe('off');
    expect(root.style.getPropertyValue('--frost-blur')).toBe('0px');
  });

  it('renders SpringPillBg indicator cleanly in dynamic and static ambient modes (Scheme 7A)', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    document.documentElement.dataset.ambient = '1';
    await act(async () => {
      root.render(React.createElement(SpringPillBg, { layoutId: 'test-pill', className: 'wl-seg-pill-bg' }));
    });
    expect(host.querySelector('.wl-seg-pill-bg')?.getAttribute('aria-hidden')).toBe('true');

    document.documentElement.dataset.ambient = '0';
    await act(async () => {
      root.render(React.createElement(SpringPillBg, { layoutId: 'test-pill', className: 'wl-seg-pill-bg' }));
    });
    expect(host.querySelector('span.wl-seg-pill-bg')).not.toBeNull();

    await act(async () => {
      root.unmount();
    });
    host.remove();
    document.documentElement.dataset.ambient = '1';
  });

  it('keeps PageTransitionPane wrapper free of transform/opacity Backdrop Roots while passing directional CSS tokens', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        React.createElement(
          AnimatePresence,
          { initial: false },
          React.createElement(
            PageTransitionPane,
            {
              key: 'tab-explore',
              className: 'wl-view-enter',
              dir: 'forward',
              kind: 'tab',
              animated: true,
              enterMs: 300,
              exitMs: 200,
              travelPx: 36,
            },
            React.createElement('div', { className: 'wl-card' }, 'explore')
          )
        )
      );
    });

    const stage = host.querySelector('.wl-view-enter') as HTMLElement | null;
    expect(stage).not.toBeNull();
    expect(stage?.dataset.stageState).toBe('enter');
    expect(stage?.dataset.dir).toBe('forward');
    expect(stage?.dataset.routeAnim).toBe('1');
    expect(stage?.style.transform).toBe('');
    expect(stage?.style.opacity).toBe('');
    expect(stage?.style.getPropertyValue('--page-travel')).toBe('36px');
    expect(stage?.style.getPropertyValue('--page-enter-ms')).toBe('300ms');

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it('guarantees TransitionStage unmounts exited views even across rapid Q2 -> Q1 -> Settings bursts containing SpringPillBg', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    const renderKey = (stageKey: string, label: string) =>
      React.createElement(
        TransitionStage,
        {
          stageKey,
          className: 'wl-view-enter',
          dir: 'forward',
          kind: 'tab',
          animated: true,
          exitAnimated: true,
          enterMs: 120,
          exitMs: 80,
          travelPx: 24,
        },
        React.createElement(
          'div',
          { className: 'wl-study-shell', 'data-view': label },
          React.createElement(SpringPillBg, { layoutId: 'wl-study-mobile-pane-bg' }),
          label
        )
      );

    await act(async () => {
      root.render(renderKey('study:m1:q2', 'Q2'));
    });
    await act(async () => {
      root.render(renderKey('study:m1:q1', 'Q1'));
    });
    // Rapid second jump mid-exit (exact sequence that deadlocked AnimatePresence + layoutId!)
    await act(async () => {
      root.render(renderKey('settings', 'Settings'));
    });

    // At most 1 exiting + 1 entering pane ever exists mid-flight (never 3 stacked ghost pages!)
    expect(host.querySelectorAll('.wl-view-enter').length).toBeLessThanOrEqual(2);

    // After exitMs + buffer, exiting pane is 100% deterministically unmounted
    await act(async () => {
      await new Promise((r) => setTimeout(r, 180));
    });
    const finalStages = host.querySelectorAll('.wl-view-enter');
    expect(finalStages.length).toBe(1);
    expect((finalStages[0] as HTMLElement).dataset.stageState).toBe('enter');
    expect(finalStages[0].textContent).toContain('Settings');
    expect(host.querySelector('[data-view="Q1"]')).toBeNull();
    expect(host.querySelector('[data-view="Q2"]')).toBeNull();

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it('preserves manual card drag order across pinned/unpinned groups, mental models, and filtered subsets', () => {
    const items = [
      { id: 'a', pinned: true, pinnedAt: 100, manualOrder: 1, updatedAt: 500 },
      { id: 'b', pinned: true, pinnedAt: 50, manualOrder: 0, updatedAt: 400 },
      { id: 'c', pinned: false, manualOrder: 2, updatedAt: 900 },
      { id: 'd', pinned: false, manualOrder: 0, updatedAt: 100 },
      { id: 'newItem', pinned: false, updatedAt: 1000 },
    ];
    expect(sortTasksByPinnedAndRecent(items).map((x) => x.id)).toEqual(['b', 'a', 'newItem', 'd', 'c']);

    const models = [
      { id: 'm1', createdAt: 500, manualOrder: 2 },
      { id: 'm2', createdAt: 100, manualOrder: 0 },
      { id: 'm3', createdAt: 300, manualOrder: 1 },
      { id: 'mNew', createdAt: 900 },
    ];
    expect(sortMentalModels(models).map((m) => m.id)).toEqual(['mNew', 'm2', 'm3', 'm1']);

    // Subset reorder (e.g. HomePage top-3 preview or ModelsPage filtered category) preserves non-visible slots
    expect(mergeReorderedSubsetIds(['m0', 'm1', 'm2', 'm3', 'm4', 'm5'], ['m5', 'm0', 'm2'])).toEqual([
      'm5',
      'm1',
      'm0',
      'm3',
      'm4',
      'm2',
    ]);
  });

  it('keeps dark-mode material meta tags backed by high-contrast surfaces and mobile settings header inset', () => {
    const themeCss = fs.readFileSync(path.resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');
    const materialSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/MaterialPage.tsx'), 'utf8');

    expect(materialSrc).toContain('className="wl-material-meta-tags"');
    expect(themeCss).toMatch(/\[data-dark='1'\]\s+\.wl-material-meta-tags\s+\.wl-tag\.ok\s*\{[\s\S]*?var\(--paper\)[\s\S]*?92%/);
    expect(themeCss).toMatch(/@media\s*\(max-width:\s*860px\)\s*\{[\s\S]*?\.wl-settings-page-head\s*\{[\s\S]*?padding:\s*4px\s+10px\s+0;/);
  });
});
