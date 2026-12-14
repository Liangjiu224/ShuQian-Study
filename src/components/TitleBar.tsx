import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrainCircuit, Compass, Copy, Home, MessageCircle, Minus, Moon, Search, Settings, Square, Sun, X } from './ShuQianIcons';
import { getDict } from '../core/i18n/translations';
import { isDesktopElectron } from '../core/platform';
import { useStore } from '../core/store/store';
import { isAppearanceDark, normalizeAppearance } from '../core/theme/themes';
import { ThemePresetId } from '../core/types';

export type NavTab = 'home' | 'explore' | 'chat' | 'models' | 'settings';
export type RouteDirection = 'forward' | 'backward' | 'fade';

interface TitleBarProps {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onOpenApiSettings?: () => void;
  onOpenSearch?: () => void;
  transitionNonce?: number;
  transitionDir?: RouteDirection;
}

const NAV_ITEMS: Array<{ id: NavTab; icon: React.ComponentType<{ size?: number; strokeWidth?: number }> }> = [
  { id: 'home', icon: Home },
  { id: 'explore', icon: Compass },
  { id: 'chat', icon: MessageCircle },
  { id: 'models', icon: BrainCircuit },
  { id: 'settings', icon: Settings },
];

export const TitleBar: React.FC<TitleBarProps> = ({
  activeTab,
  onNavigate,
  onOpenApiSettings,
  onOpenSearch,
  transitionNonce = 0,
  transitionDir = 'fade',
}) => {
  const { db, updateSettings } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const t = getDict(effAppearance.language);
  const isDark = isAppearanceDark(effAppearance);
  const [maximized, setMaximized] = useState(false);
  const desktop = isDesktopElectron();

  // Remember the user's preferred day & night theme for instant 1-click topbar switching
  const lastDayThemeRef = useRef<ThemePresetId>('journal');
  const lastNightThemeRef = useRef<ThemePresetId>('cosmos');
  useEffect(() => {
    if (effAppearance.themeId === 'custom') return;
    if (isDark) lastNightThemeRef.current = effAppearance.themeId;
    else lastDayThemeRef.current = effAppearance.themeId;
  }, [effAppearance.themeId, isDark]);

  // Smooth gliding active pill indicator geometry (exact integer px -> zero text blur)
  const navRef = useRef<HTMLElement | null>(null);
  const pillRefs = useRef<Record<NavTab, HTMLButtonElement | null>>({
    home: null,
    explore: null,
    chat: null,
    models: null,
    settings: null,
  });
  const [sliderStyle, setSliderStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const hasApi =
    Boolean(db.settings.mainProvider.apiKey.trim()) ||
    db.settings.mainProvider.baseUrl.includes('127.0.0.1') ||
    db.settings.mainProvider.baseUrl.includes('localhost');

  useLayoutEffect(() => {
    const updateSlider = () => {
      const btn = pillRefs.current[activeTab];
      if (!btn) return;
      const left = Math.round(btn.offsetLeft);
      const width = Math.round(btn.offsetWidth);
      setSliderStyle((prev) =>
        prev.left === left && prev.width === width && prev.ready
          ? prev
          : { left, width, ready: true }
      );
    };

    updateSlider();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSlider) : null;
    if (ro && navRef.current) ro.observe(navRef.current);
    window.addEventListener('resize', updateSlider);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSlider);
    };
  }, [activeTab, effAppearance.fontFamily, effAppearance.fontScale]);

  useEffect(() => {
    if (!desktop || !window.warmlamp) return;
    window.warmlamp.isMaximized().then(setMaximized).catch(() => {});
    return window.warmlamp.onMaximizeChange(setMaximized);
  }, [desktop]);

  const handleToggleDayNight = () => {
    const nextTheme = isDark ? lastDayThemeRef.current : lastNightThemeRef.current;
    updateSettings((prev) => ({
      ...prev,
      appearance: {
        ...normalizeAppearance(prev.appearance),
        themeId: nextTheme,
        patternId: 'theme-art',
        activeCustomThemeId: '',
      },
    }));
  };

  const navLabels: Record<NavTab, string> = {
    home: t.navDesk,
    explore: t.navExplore,
    chat: t.navChat,
    models: t.navModels,
    settings: t.navSettings,
  };

  return (
    <header className="wl-titlebar">
      <button
        className="wl-brand wl-no-drag"
        onClick={() => onNavigate('home')}
        title="回到舒芊书桌"
      >
        <span className="wl-brand-icon-wrap">
          <img src="./icon.png" alt="舒芊" className="wl-brand-icon" />
        </span>
        <span className="wl-brand-text">
          <span className="wl-brand-name">{t.brandName}</span>
          <span className="wl-brand-sub">{t.brandSubtitle}</span>
        </span>
      </button>

      <nav ref={navRef} className="wl-nav-pills wl-no-drag" aria-label="主导航">
        {sliderStyle.ready && (
          <span
            className="wl-nav-slider"
            aria-hidden="true"
            style={{
              left: `${sliderStyle.left}px`,
              width: `${sliderStyle.width}px`,
            }}
          />
        )}
        {NAV_ITEMS.map(({ id, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              ref={(el) => {
                pillRefs.current[id] = el;
              }}
              className={`wl-nav-pill ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(id)}
            >
              <Icon size={17} strokeWidth={active ? 2.2 : 1.9} />
              <span>{navLabels[id]}</span>
            </button>
          );
        })}
      </nav>

      <div className="wl-titlebar-right wl-no-drag">
        {onOpenSearch && (
          <button
            type="button"
            className="wl-search-trigger-btn"
            onClick={onOpenSearch}
            title="全库快捷搜索 (Ctrl+K)"
            aria-label="全库快捷搜索"
          >
            <Search size={15} />
            <span className="wl-search-trigger-label">搜索</span>
          </button>
        )}
        <button
          className="wl-mode-toggle"
          onClick={handleToggleDayNight}
          title={isDark ? '切换回日间治愈模式' : '切换到黑夜护眼模式'}
          aria-label={isDark ? '切换回日间治愈模式' : '切换到黑夜护眼模式'}
        >
          {isDark ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        <button
          className={`wl-api-chip ${hasApi ? 'is-ready' : 'is-warn'}`}
          onClick={() => (onOpenApiSettings ? onOpenApiSettings() : onNavigate('settings'))}
          title="点击配置免费或商业 AI 接口"
        >
          <span className={`wl-status-dot ${hasApi ? 'ready' : 'warn'}`} />
          <span className="wl-api-chip-label">{hasApi ? db.settings.mainProvider.model : t.noApi}</span>
        </button>

        {desktop && window.warmlamp && (
          <div className="wl-win-controls">
            <button
              className="wl-win-btn"
              onClick={() => window.warmlamp?.windowMinimize()}
              title="最小化"
            >
              <Minus size={15} />
            </button>
            <button
              className="wl-win-btn"
              onClick={() => window.warmlamp?.windowToggleMaximize()}
              title={maximized ? '还原窗口' : '最大化'}
            >
              {maximized ? <Copy size={14} /> : <Square size={13} />}
            </button>
            <button
              className="wl-win-btn close"
              onClick={() => window.warmlamp?.windowClose()}
              title="关闭"
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>

      {transitionNonce > 0 && (
        <span
          key={transitionNonce}
          className={`wl-route-sheen dir-${transitionDir}`}
          aria-hidden="true"
        />
      )}
    </header>
  );
};

interface MobileBottomNavProps {
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, onNavigate }) => {
  const { db } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const t = getDict(effAppearance.language);
  const mobileLabels: Record<NavTab, string> = {
    home: '书桌',
    explore: '探索',
    chat: '对话',
    models: '模型',
    settings: '设置',
  };

  return (
    <nav className="wl-mobile-bottom-nav" aria-label="移动端主导航">
      {NAV_ITEMS.map(({ id, icon: Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            className={`wl-mobile-nav-item ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => onNavigate(id)}
          >
            <span className="wl-mobile-nav-pill">
              <Icon size={19} strokeWidth={active ? 2.2 : 1.85} />
            </span>
            <span className="wl-mobile-nav-label">{mobileLabels[id]}</span>
          </button>
        );
      })}
    </nav>
  );
};
