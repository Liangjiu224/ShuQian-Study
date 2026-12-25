import React, { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { BackgroundPattern } from './components/BackgroundPattern';
import { ConceptCardModal } from './components/ConceptCardModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import {
  StageTransitionKind,
  StageTransitionSignal,
  TransitionStage,
} from './components/PageTransitionPane';
import { MobileBottomNav, NavTab, RouteDirection, TitleBar } from './components/TitleBar';
import { UploadModal } from './components/UploadModal';
import { openSafeExternalUrl, sanitizeExternalHref } from './core/ai/safe-links';
import { UploadedSourceInput } from './core/ingest/extractor';
import { createId, mergeReanalyzedQuestions, runMaterialIngestionPipeline } from './core/ingest/queue';
import { consumeTopBackLayer } from './core/navigation/back-stack';
import { isMobileNative } from './core/platform';
import { speechController } from './core/speech/tts';
import { parseDatabaseBackup } from './core/store/backup';
import { getLanSyncHostOptions, publishLanSyncHostMerged } from './core/store/lan-sync-state';
import { StoreProvider, useStore } from './core/store/store';
import {
  computePageTransitionTiming,
  isAppearanceDark,
  normalizeAppearance,
  resolveAppearanceVars,
} from './core/theme/themes';
import { checkGithubReleaseUpdate } from './core/update-check';
import { SettingsSectionId, StudyMaterial } from './core/types';
import { ChatPage } from './pages/ChatPage';
import { ExplorePage } from './pages/ExplorePage';
import { HomePage } from './pages/HomePage';
import { MaterialPage } from './pages/MaterialPage';
import { ModelsPage } from './pages/ModelsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudyRoomPage } from './pages/StudyRoomPage';

type RouteState =
  | { view: 'home' }
  | { view: 'explore'; topicId?: string | null; initialMode?: 'roadmap' | 'concept' | 'example'; initialLessonId?: string; initialGoal?: string }
  | { view: 'chat'; chatId?: string | null }
  | { view: 'models'; tab?: 'models' | 'memory'; filter?: 'all' | 'due' }
  | { view: 'settings'; tab?: SettingsSectionId }
  | { view: 'material'; materialId: string }
  | { view: 'study'; materialId: string; questionId: string };

function routeOrder(r: RouteState): number {
  switch (r.view) {
    case 'home': return 0;
    case 'material': return 0.4;
    case 'study': return 0.8;
    case 'explore': return 1;
    case 'chat': return 2;
    case 'models': return 3;
    case 'settings': return 4;
  }
}

function routeDepth(r: RouteState): number {
  switch (r.view) {
    case 'study': return 2;
    case 'material': return 1;
    case 'explore': return r.topicId ? 1 : 0;
    default: return 0;
  }
}

const WarmLampInner: React.FC = () => {
  const { db, loaded, addMaterial, updateMaterial, importBackupData } = useStore();
  const [route, setRouteState] = useState<RouteState>({ view: 'home' });
  const [transitionInfo, setTransitionInfo] = useState<{
    nonce: number;
    dir: RouteDirection;
    kind: StageTransitionKind;
  }>({
    nonce: 0,
    dir: 'fade',
    kind: 'tab',
  });
  const latestRouteSignalRef = useRef<StageTransitionSignal>({ dir: 'fade', kind: 'tab' });
  const [uploadOpen, setUploadOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [conceptModalOpen, setConceptModalOpen] = useState(false);
  const [conceptModalTerm, setConceptModalTerm] = useState('');
  const [exploreInRoom, setExploreInRoom] = useState(false);
  const [closeExploreSignal, setCloseExploreSignal] = useState(0);
  const [exitToast, setExitToast] = useState(false);
  const lastHomeBackAtRef = useRef(0);
  const exitToastTimerRef = useRef<number | null>(null);

  const routeRef = useRef(route);
  routeRef.current = route;
  const uploadOpenRef = useRef(uploadOpen);
  uploadOpenRef.current = uploadOpen;
  const exploreInRoomRef = useRef(exploreInRoom);
  exploreInRoomRef.current = exploreInRoom;

  useEffect(() => {
    if (route.view !== 'explore') {
      setExploreInRoom(false);
    }
  }, [route.view]);

  // Top-level LAN sync peer-merge listener so closing LanSyncModal never drops mobile syncs while host is active
  const importBackupDataRef = useRef(importBackupData);
  importBackupDataRef.current = importBackupData;
  useEffect(() => {
    if (!window.warmlamp?.onLanSyncPeerMerged) return;
    return window.warmlamp.onLanSyncPeerMerged((payload) => {
      const parsed = parseDatabaseBackup(payload.backupJson);
      if (!parsed.ok) return;
      const opts = getLanSyncHostOptions();
      const stats = importBackupDataRef.current(parsed.data, {
        mode: 'merge',
        importSettings: opts.importSettings,
        importApiKeys: opts.includeApiKeys && Boolean(parsed.includesApiKeys),
      });
      publishLanSyncHostMerged({
        at: payload.receivedAt || Date.now(),
        stats,
      });
    });
  }, []);

  // Silent background GitHub Releases update check (cached 12h, zero startup popups; displayed gently in Settings only)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkGithubReleaseUpdate({ force: false });
    }, 3500);
    return () => window.clearTimeout(timer);
  }, []);

  // Global document link guard: prevent any broken/prose-autolinked <a href> from navigating away
  useEffect(() => {
    const onDocumentClick = (e: globalThis.MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const rawHref = (anchor.getAttribute('href') || '').trim();
      if (!rawHref || rawHref.startsWith('#') || anchor.hasAttribute('download')) return;
      e.preventDefault();
      if (sanitizeExternalHref(rawHref)) {
        openSafeExternalUrl(rawHref);
      }
    };
    document.addEventListener('click', onDocumentClick, true);
    return () => {
      document.removeEventListener('click', onDocumentClick, true);
    };
  }, []);

  // Desktop-only subtle cursor-tracking warm spotlight on interactive cards (zero overhead on mobile touch)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia?.('(hover: hover)').matches) return;
    let activeCard: HTMLElement | null = null;
    let rafId: number | null = null;
    let pendingX = 0;
    let pendingY = 0;

    const flush = () => {
      rafId = null;
      if (!activeCard) return;
      const rect = activeCard.getBoundingClientRect();
      activeCard.style.setProperty('--mx', `${Math.round(pendingX - rect.left)}px`);
      activeCard.style.setProperty('--my', `${Math.round(pendingY - rect.top)}px`);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const target = e.target as HTMLElement | null;
      const card = target?.closest?.(
        '.wl-material-card, .wl-material-q-card, .wl-model-card, .wl-chat-starter-card, .wl-card-interactive'
      ) as HTMLElement | null;
      if (!card) {
        activeCard = null;
        return;
      }
      activeCard = card;
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (rafId === null) rafId = requestAnimationFrame(flush);
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  // Sync native mobile status bar theme (deduplicated & rAF-deferred so DecorView never fights WebView theme frames)
  const lastStatusBarSigRef = useRef('');
  useEffect(() => {
    if (!isMobileNative()) return;
    const eff = normalizeAppearance(db.settings.appearance);
    const dark = isAppearanceDark(eff);
    const palette = resolveAppearanceVars(eff);
    const sig = `${dark ? '1' : '0'}|${palette.paper}`;
    if (lastStatusBarSigRef.current === sig) return;
    lastStatusBarSigRef.current = sig;

    let alive = true;
    const raf = window.requestAnimationFrame(() => {
      import('@capacitor/status-bar')
        .then(({ StatusBar, Style }) => {
          if (!alive) return;
          StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
          StatusBar.setBackgroundColor({ color: palette.paper }).catch(() => {});
        })
        .catch(() => {});
    });
    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
    };
  }, [db.settings.appearance]);

  const handleBackNavigation = (fromNativeGesture = false) => {
    if (consumeTopBackLayer()) return;
    if (uploadOpenRef.current) {
      setUploadOpen(false);
      return;
    }
    const cur = routeRef.current;
    if (cur.view === 'study') {
      setRoute({ view: 'material', materialId: cur.materialId });
    } else if (cur.view === 'material') {
      setRoute({ view: 'home' });
    } else if (cur.view === 'explore' && exploreInRoomRef.current) {
      setCloseExploreSignal((s) => s + 1);
      setRoute({ view: 'explore', topicId: null });
    } else if (cur.view === 'explore' || cur.view === 'chat' || cur.view === 'models' || cur.view === 'settings') {
      setRoute({ view: 'home' });
    } else if (fromNativeGesture) {
      const now = Date.now();
      if (now - lastHomeBackAtRef.current <= 2200) {
        lastHomeBackAtRef.current = 0;
        setExitToast(false);
        if (isMobileNative()) {
          import('@capacitor/app')
            .then(({ App: CapApp }) => CapApp.minimizeApp().catch(() => {}))
            .catch(() => {});
        }
      } else {
        lastHomeBackAtRef.current = now;
        setExitToast(true);
        if (exitToastTimerRef.current) window.clearTimeout(exitToastTimerRef.current);
        exitToastTimerRef.current = window.setTimeout(() => setExitToast(false), 2200);
      }
    }
  };

  useEffect(() => {
    const win = window as Window & { __shuqianTriggerBack?: () => void };
    win.__shuqianTriggerBack = () => handleBackNavigation(true);

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape' && !e.isComposing) {
        if (consumeTopBackLayer()) e.preventDefault();
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        handleBackNavigation(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mouseup', onMouseUp);

    let alive = true;
    let removeListener: (() => Promise<void>) | undefined;
    if (isMobileNative()) {
      import('@capacitor/app')
        .then(async ({ App: CapApp }) => {
          const handle = await CapApp.addListener('backButton', () => {
            handleBackNavigation(true);
          });
          if (!alive) {
            void handle.remove().catch(() => {});
          } else {
            removeListener = () => handle.remove();
          }
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
      delete win.__shuqianTriggerBack;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mouseup', onMouseUp);
      if (exitToastTimerRef.current) window.clearTimeout(exitToastTimerRef.current);
      void removeListener?.();
    };
  }, []);

  const materialsRef = useRef(db.materials);
  materialsRef.current = db.materials;

  const setRoute = (next: RouteState) => {
    speechController.stop();
    const prev = routeRef.current;
    let dir: RouteDirection = 'fade';
    let kind: StageTransitionKind = 'tab';

    if (prev.view === 'study' && next.view === 'study' && prev.materialId === next.materialId) {
      const mat = materialsRef.current.find((m) => m.id === next.materialId);
      const prevIdx = mat?.questions.findIndex((q) => q.id === prev.questionId) ?? -1;
      const nextIdx = mat?.questions.findIndex((q) => q.id === next.questionId) ?? -1;
      dir = nextIdx > prevIdx ? 'forward' : nextIdx < prevIdx ? 'backward' : 'fade';
      kind = 'tab';
    } else {
      const prevDepth = routeDepth(prev);
      const nextDepth = routeDepth(next);
      const prevOrder = routeOrder(prev);
      const nextOrder = routeOrder(next);
      if (nextDepth > prevDepth) {
        kind = 'drill-in';
        dir = 'forward';
      } else if (nextDepth < prevDepth && Math.abs(nextOrder - prevOrder) < 1) {
        kind = 'drill-out';
        dir = 'backward';
      } else {
        kind = 'tab';
        dir = nextOrder > prevOrder ? 'forward' : nextOrder < prevOrder ? 'backward' : 'fade';
      }
    }

    latestRouteSignalRef.current = { dir, kind };
    setRouteState(next);
    setTransitionInfo((t) => ({ nonce: t.nonce + 1, dir, kind }));
  };

  const analyzing = useRef(new Set<string>());
  const ingestControllersRef = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const existingIds = new Set(db.materials.map((m) => m.id));
    for (const [matId, ctrl] of ingestControllersRef.current.entries()) {
      if (!existingIds.has(matId)) {
        ctrl.abort();
        ingestControllersRef.current.delete(matId);
        analyzing.current.delete(matId);
      }
    }
  }, [db.materials]);

  useEffect(() => () => {
    for (const ctrl of ingestControllersRef.current.values()) {
      ctrl.abort();
    }
    ingestControllersRef.current.clear();
  }, []);

  const activeNavTab: NavTab =
    route.view === 'explore'
      ? 'explore'
      : route.view === 'chat'
        ? 'chat'
        : route.view === 'models'
          ? 'models'
          : route.view === 'settings'
            ? 'settings'
            : 'home';

  const handleNavigateTab = (tab: NavTab) => {
    if (tab === 'explore') {
      if (exploreInRoomRef.current) setCloseExploreSignal((s) => s + 1);
      setRoute({ view: 'explore', topicId: null });
    }
    else if (tab === 'chat') setRoute({ view: 'chat', chatId: null });
    else if (tab === 'settings') setRoute({ view: 'settings', tab: 'appearance' });
    else setRoute({ view: tab });
  };

  const handleSubmitUpload = (input: UploadedSourceInput) => {
    const matId = createId('mat');
    const now = Date.now();
    const initialMaterial: StudyMaterial = {
      id: matId,
      title: input.name.replace(/\.[^.]+$/, '') || '正在解析的新资料',
      subject: '识别中',
      sourceType: input.textContent !== undefined ? 'text' : 'image',
      fileName: input.name,
      createdAt: now,
      updatedAt: now,
      status: 'queued',
      progressPercent: 5,
      progressText: '已加入后台识题与评估队列...',
      rawExtractedText: '',
      userNote: input.userNote?.trim() || undefined,
      questions: [],
    };

    addMaterial(initialMaterial);
    setRoute({ view: 'home' });

    const ctrl = new AbortController();
    analyzing.current.add(matId);
    ingestControllersRef.current.set(matId, ctrl);
    void runMaterialIngestionPipeline(
      matId,
      input,
      db.settings,
      {
        onUpdate: (patch) => {
          if (!ctrl.signal.aborted) updateMaterial(matId, patch);
        },
      },
      ctrl.signal
    ).finally(() => {
      if (ingestControllersRef.current.get(matId) === ctrl) {
        ingestControllersRef.current.delete(matId);
      }
      analyzing.current.delete(matId);
    });
  };

  const handleReanalyzeMaterial = async (mat: StudyMaterial) => {
    if (!mat.rawExtractedText || analyzing.current.has(mat.id)) return;
    const ctrl = new AbortController();
    analyzing.current.add(mat.id);
    ingestControllersRef.current.set(mat.id, ctrl);
    try {
      await runMaterialIngestionPipeline(
        mat.id,
        {
          name: mat.fileName,
          mime: 'text/plain',
          textContent: mat.rawExtractedText,
          userNote: mat.userNote,
        },
        db.settings,
        {
          onUpdate: (patch) => {
            if (ctrl.signal.aborted) return;
            updateMaterial(mat.id, (current) => ({
              ...patch,
              sourceImages: current.sourceImages,
              sourceType: current.sourceType,
              extractionMethod: current.extractionMethod,
              questions: patch.questions
                ? mergeReanalyzedQuestions(current.questions, patch.questions)
                : current.questions,
            }));
          },
        },
        ctrl.signal
      );
    } finally {
      if (ingestControllersRef.current.get(mat.id) === ctrl) {
        ingestControllersRef.current.delete(mat.id);
      }
      analyzing.current.delete(mat.id);
    }
  };

  const routeKey =
    route.view === 'study'
      ? `study:${route.materialId}:${route.questionId}`
      : route.view === 'material'
        ? `material:${route.materialId}`
        : route.view === 'explore'
          ? `explore:${route.topicId || 'hub'}`
          : route.view === 'chat'
            ? `chat:${route.chatId || 'active'}`
            : route.view;

  const renderViewport = () => {
    if (route.view === 'chat') {
      return (
        <ChatPage
          initialChatId={route.chatId}
          onConsumedInitialChatId={() =>
            setRouteState((prev) => (prev.view === 'chat' && prev.chatId ? { view: 'chat', chatId: undefined } : prev))
          }
          onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
          onOpenExplore={(topicId, mode) => setRoute({ view: 'explore', topicId, initialMode: mode })}
        />
      );
    }
    if (route.view === 'explore') {
      return (
        <ExplorePage
          initialTopicId={route.topicId}
          initialMode={route.initialMode}
          initialLessonId={route.initialLessonId}
          initialGoal={route.initialGoal}
          onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
          onOpenModels={() => setRoute({ view: 'models', tab: 'models' })}
          onOpenConceptCard={(term) => {
            setConceptModalTerm(term || '');
            setConceptModalOpen(true);
          }}
          onActiveTopicChange={setExploreInRoom}
          closeTopicSignal={closeExploreSignal}
        />
      );
    }
    if (route.view === 'models') {
      return (
        <ModelsPage
          initialTab={route.tab}
          initialFilter={route.filter}
          onOpenQuestion={(materialId, questionId) =>
            setRoute({ view: 'study', materialId, questionId })
          }
          onOpenExplore={(topicId, lessonId) =>
            setRoute({ view: 'explore', topicId, initialLessonId: lessonId })
          }
          onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
        />
      );
    }
    if (route.view === 'settings') return <SettingsPage initialTab={route.tab || 'appearance'} />;

    if (route.view === 'material') {
      const mat = db.materials.find((m) => m.id === route.materialId);
      if (mat) {
        return (
          <MaterialPage
            material={mat}
            onBack={() => setRoute({ view: 'home' })}
            onOpenQuestion={(qId) =>
              setRoute({ view: 'study', materialId: mat.id, questionId: qId })
            }
            onReanalyze={handleReanalyzeMaterial}
            onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
          />
        );
      }
    }

    if (route.view === 'study') {
      const mat = db.materials.find((m) => m.id === route.materialId);
      const q = mat?.questions.find((item) => item.id === route.questionId);
      if (mat && q) {
        return (
          <StudyRoomPage
            key={q.id}
            material={mat}
            question={q}
            onBackToMaterial={() => setRoute({ view: 'material', materialId: mat.id })}
            onSwitchQuestion={(qId) =>
              setRoute({ view: 'study', materialId: mat.id, questionId: qId })
            }
            onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
          />
        );
      }
    }

    return (
      <HomePage
        onOpenUpload={() => setUploadOpen(true)}
        onOpenMaterial={(materialId) => setRoute({ view: 'material', materialId })}
        onOpenQuestion={(materialId, questionId) =>
          setRoute({ view: 'study', materialId, questionId })
        }
        onOpenExplore={(topicId, lessonId) =>
          setRoute({ view: 'explore', topicId: topicId ?? null, initialLessonId: lessonId })
        }
        onOpenModels={(tab, filter) => setRoute({ view: 'models', tab, filter })}
        onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
      />
    );
  };

  const mobileImmersive =
    route.view === 'study' ||
    (route.view === 'explore' && exploreInRoom);

  const effAppearance = normalizeAppearance(db.settings.appearance);
  const reducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const ambientOn = effAppearance.ambientMotion !== false && !reducedMotion;
  const isMobileViewport =
    isMobileNative() ||
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 760px)').matches));
  const pageTiming = computePageTransitionTiming(effAppearance.transitionMs, ambientOn, isMobileViewport);
  const routeEnterMs = Math.round(pageTiming.enterSec * 1000);
  const routeExitMs = Math.round(pageTiming.exitSec * 1000);

  return (
    <div className="wl-app" data-mobile-immersive={mobileImmersive ? '1' : '0'}>
      <BackgroundPattern appearance={db.settings.appearance} readingMode={mobileImmersive} />
      <TitleBar
        activeTab={activeNavTab}
        onNavigate={handleNavigateTab}
        onOpenApiSettings={() => setRoute({ view: 'settings', tab: 'api' })}
        onOpenSearch={() => setSearchOpen(true)}
        transitionNonce={transitionInfo.nonce}
        transitionDir={transitionInfo.dir}
      />
      <div className="wl-main-viewport">
        {ambientOn && transitionInfo.nonce > 0 && (
          <div
            key={`sweep-${transitionInfo.nonce}`}
            className={`wl-page-sweep dir-${transitionInfo.dir}`}
            aria-hidden="true"
          />
        )}
        {loaded && (
          <TransitionStage
            stageKey={routeKey}
            className="wl-view-enter"
            dir={transitionInfo.dir}
            kind={transitionInfo.kind}
            latestSignalRef={latestRouteSignalRef}
            animated={ambientOn && transitionInfo.nonce > 0}
            exitAnimated={ambientOn}
            enterMs={routeEnterMs}
            exitMs={routeExitMs}
            travelPx={pageTiming.distancePx}
          >
            {renderViewport()}
          </TransitionStage>
        )}
      </div>
      <MobileBottomNav activeTab={activeNavTab} onNavigate={handleNavigateTab} />
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSubmitSource={handleSubmitUpload}
        onOpenExploreExample={() => setRoute({ view: 'explore', topicId: null, initialMode: 'example' })}
      />
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenConceptCard={(term) => {
          setConceptModalTerm(term);
          setConceptModalOpen(true);
        }}
        onSelectResult={(item) => {
          if (item.kind === 'chat') {
            setRoute({ view: 'chat', chatId: item.chatId || null });
          } else if (item.kind === 'study') {
            if (item.materialId && item.questionId) {
              setRoute({ view: 'study', materialId: item.materialId, questionId: item.questionId });
            } else if (item.materialId) {
              setRoute({ view: 'material', materialId: item.materialId });
            }
          } else if (item.kind === 'explore') {
            if (item.topicId) {
              setRoute({ view: 'explore', topicId: item.topicId, initialLessonId: item.lessonId });
            }
          } else if (item.kind === 'model') {
            if (item.materialId && item.questionId) {
              setRoute({ view: 'study', materialId: item.materialId, questionId: item.questionId });
            } else if (item.topicId) {
              setRoute({ view: 'explore', topicId: item.topicId, initialLessonId: item.lessonId });
            } else {
              setRoute({ view: 'models', tab: 'models' });
            }
          } else if (item.kind === 'memory') {
            setRoute({ view: 'models', tab: 'memory' });
          }
        }}
      />
      <ConceptCardModal
        open={conceptModalOpen}
        initialTerm={conceptModalTerm}
        onClose={() => setConceptModalOpen(false)}
        onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
        onExpandToExplore={(term, mode) =>
          setRoute({ view: 'explore', topicId: null, initialMode: mode, initialGoal: term })
        }
      />
      {exitToast && (
        <div className="wl-back-exit-toast" role="status" aria-live="polite">
          再滑一次退回桌面
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <MotionConfig reducedMotion="user">
    <StoreProvider>
      <WarmLampInner />
    </StoreProvider>
  </MotionConfig>
);

export default App;
