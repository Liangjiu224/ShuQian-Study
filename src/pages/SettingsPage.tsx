import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { StageTransitionSignal, TransitionStage } from '../components/PageTransitionPane';
import { AiProviderSettingsSection } from '../components/settings/AiProviderSettingsSection';
import { AppearanceSettingsSection } from '../components/settings/AppearanceSettingsSection';
import { DataAndStudySettingsSection } from '../components/settings/DataAndStudySettingsSection';
import {
  filterSettingsSearch,
  resolveSectionOnSearch,
  SETTINGS_SECTIONS,
} from '../components/settings/settings-catalog';
import { TypographySettingsSection } from '../components/settings/TypographySettingsSection';
import { ExternalLink, Search, Sparkles, X } from '../components/ShuQianIcons';
import { VoiceStudioSection } from '../components/VoiceStudioSection';
import { openSafeExternalUrl } from '../core/ai/safe-links';
import { getDict } from '../core/i18n/translations';
import { isDesktopElectron, isMobileNative } from '../core/platform';
import { useStore } from '../core/store/store';
import { computePageTransitionTiming, normalizeAppearance } from '../core/theme/themes';
import { SettingsSectionId } from '../core/types';
import {
  checkGithubReleaseUpdate,
  getAppVersion,
  getCachedReleaseUpdate,
  ReleaseUpdateInfo,
  SHUQIAN_RELEASES_PAGE_URL,
} from '../core/update-check';

export const SettingsPage: React.FC<{ initialTab?: SettingsSectionId }> = ({
  initialTab = 'appearance',
}) => {
  const { db } = useStore();
  const effAppearance = normalizeAppearance(db.settings.appearance);
  const t = getDict(effAppearance.language);
  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const allowMotion = effAppearance.ambientMotion !== false && !reducedMotion;

  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialTab);
  const [sectionDir, setSectionDir] = useState<1 | -1>(1);
  const [sectionSwitchNonce, setSectionSwitchNonce] = useState(0);
  const prevSectionRef = useRef<SettingsSectionId>(initialTab);
  const settingsSignalRef = useRef<StageTransitionSignal>({ dir: 'forward', kind: 'tab' });
  const [searchQuery, setSearchQuery] = useState('');
  const [appVersion, setAppVersion] = useState<string>(() => getAppVersion());
  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo | null>(() => getCachedReleaseUpdate());
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMsg, setUpdateStatusMsg] = useState('');

  const selectSection = (nextSec: SettingsSectionId) => {
    const prevIdx = SETTINGS_SECTIONS.findIndex((s) => s.id === prevSectionRef.current);
    const nextIdx = SETTINGS_SECTIONS.findIndex((s) => s.id === nextSec);
    if (prevIdx !== -1 && nextIdx !== -1 && nextIdx !== prevIdx) {
      setSectionDir(nextIdx > prevIdx ? 1 : -1);
      setSectionSwitchNonce((n) => n + 1);
    }
    prevSectionRef.current = nextSec;
    setActiveSection(nextSec);
  };

  useEffect(() => {
    selectSection(initialTab);
  }, [initialTab]);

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

  const searchResult = useMemo(() => filterSettingsSearch(searchQuery), [searchQuery]);

  const handleSearchChange = (nextQuery: string) => {
    setSearchQuery(nextQuery);
    selectSection(resolveSectionOnSearch(activeSection, nextQuery));
  };

  const activeMeta =
    SETTINGS_SECTIONS.find((s) => s.id === activeSection) || SETTINGS_SECTIONS[0];

  const renderSectionBody = () => {
    switch (activeSection) {
      case 'appearance':
        return <AppearanceSettingsSection searchQuery={searchQuery} />;
      case 'typography':
        return <TypographySettingsSection />;
      case 'api':
        return <AiProviderSettingsSection />;
      case 'voice':
        return <VoiceStudioSection />;
      case 'data':
        return (
          <DataAndStudySettingsSection
            appVersion={appVersion}
            updateInfo={updateInfo}
            checkingUpdate={checkingUpdate}
            updateStatusMsg={updateStatusMsg}
            onManualCheckUpdate={handleManualCheckUpdate}
          />
        );
    }
  };

  return (
    <div className="wl-scroll-page">
      <div className="wl-container wl-container-settings" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="wl-settings-page-head">
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: '1.5rem' }}>{t.settingsTitle}</h1>
            <p style={{ margin: 0, color: 'var(--ink-2)', fontSize: '0.92rem' }}>{t.settingsSubtitle}</p>
          </div>
          <span className="wl-mono-badge wl-hide-mobile">v{appVersion}</span>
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

        {/* Mobile Top Compact Search & Horizontally Scrollable Pills */}
        <div className="wl-settings-mobile-bar">
          <div className="wl-settings-search-box">
            <Search size={14} color="var(--ink-3)" />
            <label htmlFor="wl-settings-search-mobile" className="wl-sr-only">
              搜索设置项
            </label>
            <input
              id="wl-settings-search-mobile"
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  handleSearchChange('');
                }
              }}
              placeholder="搜索设置项（如：磨砂、文楷、免费、扫码）…"
            />
            {searchQuery && (
              <button
                type="button"
                className="wl-settings-search-clear"
                aria-label="清空设置搜索"
                onClick={() => handleSearchChange('')}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <nav className="wl-settings-mobile-pills" aria-label="设置分区导航">
            {SETTINGS_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              const hits = searchResult.sectionMatchCounts[sec.id];
              const dimmed = Boolean(searchResult.queryNormalized) && hits === 0;
              return (
                <button
                  key={sec.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  className={`wl-settings-mobile-pill ${isActive ? 'active' : ''} ${dimmed ? 'is-dimmed' : ''}`}
                  onClick={() => selectSection(sec.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="wl-settings-nav-mobile"
                      className="wl-settings-mobile-pill-bg"
                      aria-hidden="true"
                      transition={
                        allowMotion
                          ? { type: 'spring', stiffness: 450, damping: 36, mass: 0.78 }
                          : { duration: 0 }
                      }
                    />
                  )}
                  <Icon size={14} />
                  <span>{sec.mobileTitle}</span>
                  {searchResult.queryNormalized && hits > 0 && (
                    <span className="wl-settings-hit-badge wl-mono-num">{hits}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Desktop Master-Detail Grid */}
        <div className="wl-settings-master-detail">
          <aside className="wl-settings-sidebar" aria-label="设置分类">
            <div className="wl-card wl-settings-sidebar-card">
              <div className="wl-settings-search-box">
                <Search size={14} color="var(--ink-3)" />
                <label htmlFor="wl-settings-search-desktop" className="wl-sr-only">
                  搜索设置项
                </label>
                <input
                  id="wl-settings-search-desktop"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && searchQuery) {
                      e.preventDefault();
                      handleSearchChange('');
                    }
                  }}
                  placeholder="搜索设置项…"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="wl-settings-search-clear"
                    aria-label="清空设置搜索"
                    onClick={() => handleSearchChange('')}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <nav className="wl-settings-nav-list" aria-label="设置分区">
                {SETTINGS_SECTIONS.map((sec) => {
                  const Icon = sec.icon;
                  const isActive = activeSection === sec.id;
                  const hits = searchResult.sectionMatchCounts[sec.id];
                  const dimmed = Boolean(searchResult.queryNormalized) && hits === 0;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      className={`wl-settings-nav-btn ${isActive ? 'active' : ''} ${dimmed ? 'is-dimmed' : ''}`}
                      onClick={() => selectSection(sec.id)}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="wl-settings-nav-desktop"
                          className="wl-settings-nav-active-bg"
                          aria-hidden="true"
                          transition={
                            allowMotion
                              ? { type: 'spring', stiffness: 440, damping: 35, mass: 0.78 }
                              : { duration: 0 }
                          }
                        />
                      )}
                      <Icon size={16} />
                      <span className="wl-settings-nav-label">{sec.title}</span>
                      {searchResult.queryNormalized && hits > 0 && (
                        <span className="wl-settings-hit-badge wl-mono-num">{hits}</span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="wl-settings-sidebar-foot">
                <span>{activeMeta.subtitle}</span>
              </div>
            </div>
          </aside>

          <section className="wl-settings-detail" aria-label={activeMeta.title}>
            {searchResult.queryNormalized && (
              <div className="wl-card wl-settings-search-strip" role="status" aria-live="polite">
                {searchResult.matchedItems.length > 0 ? (
                  <>
                    <div className="wl-settings-search-strip-head">
                      <span>
                        找到 <strong className="wl-mono-num">{searchResult.matchedItems.length}</strong> 项相关设置，点击直达分区：
                      </span>
                      <button
                        type="button"
                        className="wl-btn wl-btn-ghost wl-btn-xs"
                        onClick={() => handleSearchChange('')}
                      >
                        清空搜索
                      </button>
                    </div>
                    <div className="wl-settings-search-chips">
                      {searchResult.matchedItems.map((item) => {
                        const sec = SETTINGS_SECTIONS.find((s) => s.id === item.section);
                        const isCur = item.section === activeSection;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`wl-check-pill ${isCur ? 'wl-btn-soft' : ''}`}
                            onClick={() => selectSection(item.section)}
                          >
                            <span>{item.title}</span>
                            {sec && (
                              <span style={{ opacity: 0.72, fontSize: '0.76em' }}>
                                · {sec.mobileTitle}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="wl-settings-search-strip-head">
                    <span>未找到与「{searchQuery.trim()}」匹配的设置项</span>
                    <button
                      type="button"
                      className="wl-btn wl-btn-soft wl-btn-xs"
                      onClick={() => handleSearchChange('')}
                    >
                      清空搜索词
                    </button>
                  </div>
                )}
              </div>
            )}

            {(() => {
              const isMobile =
                isMobileNative() ||
                (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 760px)').matches));
              const timing = computePageTransitionTiming(effAppearance.transitionMs, allowMotion, isMobile);
              const dir = isMobile
                ? (sectionDir > 0 ? 'forward' : 'backward')
                : (sectionDir > 0 ? 'down' : 'up');
              settingsSignalRef.current = { dir, kind: 'tab' };
              return (
                <TransitionStage
                  stageKey={activeSection}
                  mode="wait"
                  className="wl-settings-panel-motion"
                  dir={dir}
                  kind="tab"
                  latestSignalRef={settingsSignalRef}
                  animated={allowMotion && sectionSwitchNonce > 0}
                  exitAnimated={allowMotion}
                  enterMs={Math.min(260, Math.round(timing.enterSec * 1000))}
                  exitMs={Math.min(140, Math.round(timing.exitSec * 1000))}
                  travelPx={isMobile ? 24 : 14}
                >
                  {renderSectionBody()}
                </TransitionStage>
              );
            })()}
          </section>
        </div>
      </div>
    </div>
  );
};
