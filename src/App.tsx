import React, { useEffect, useRef, useState } from 'react';
import { BackgroundPattern } from './components/BackgroundPattern';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { MobileBottomNav, NavTab, RouteDirection, TitleBar } from './components/TitleBar';
import { UploadModal } from './components/UploadModal';
import { openSafeExternalUrl, sanitizeExternalHref } from './core/ai/safe-links';
import { UploadedSourceInput } from './core/ingest/extractor';
import { createId, mergeReanalyzedQuestions, runMaterialIngestionPipeline } from './core/ingest/queue';
import { consumeTopBackLayer } from './core/navigation/back-stack';
import { isMobileNative } from './core/platform';
import { speechController } from './core/speech/tts';
import { StoreProvider, useStore } from './core/store/store';
import { isAppearanceDark, normalizeAppearance, resolveAppearanceVars } from './core/theme/themes';
import { StudyMaterial } from './core/types';
import { ChatPage } from './pages/ChatPage';
import { ExplorePage } from './pages/ExplorePage';
import { HomePage } from './pages/HomePage';
import { MaterialPage } from './pages/MaterialPage';
import { ModelsPage } from './pages/ModelsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StudyRoomPage } from './pages/StudyRoomPage';

type RouteState =
  | { view: 'home' }
  | { view: 'explore'; topicId?: string | null; initialMode?: 'roadmap' | 'concept' | 'example'; initialLessonId?: string }
  | { view: 'chat'; chatId?: string | null }
  | { view: 'models'; tab?: 'models' | 'memory' }
  | { view: 'settings'; tab?: 'appearance' | 'api' }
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

const WarmLampInner: React.FC = () => {
  const { db, loaded, addMaterial, updateMaterial } = useStore();
  const [route, setRouteState] = useState<RouteState>({ view: 'home' });
  const [transitionInfo, setTransitionInfo] = useState<{ nonce: number; dir: RouteDirection }>({
    nonce: 0,
    dir: 'fade',
  });
  const [uploadOpen, setUploadOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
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
    return () => document.removeEventListener('click', onDocumentClick, true);
  }, []);

  // Sync native mobile status bar theme & Android hardware back navigation
  useEffect(() => {
    if (!isMobileNative()) return;
    let alive = true;
    const eff = normalizeAppearance(db.settings.appearance);
    const dark = isAppearanceDark(eff);
    const palette = resolveAppearanceVars(eff);

    import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => {
        if (!alive) return;
        StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
        StatusBar.setBackgroundColor({ color: palette.paper }).catch(() => {});
      })
      .catch(() => {});
    return () => {
      alive = false;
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

    let removeListener: (() => Promise<void>) | undefined;
    if (isMobileNative()) {
      import('@capacitor/app')
        .then(async ({ App: CapApp }) => {
          const handle = await CapApp.addListener('backButton', () => {
            handleBackNavigation(true);
          });
          removeListener = () => handle.remove();
        })
        .catch(() => {});
    }

    return () => {
      delete win.__shuqianTriggerBack;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mouseup', onMouseUp);
      if (exitToastTimerRef.current) window.clearTimeout(exitToastTimerRef.current);
      void removeListener?.();
    };
  }, []);

  const setRoute = (next: RouteState) => {
    speechController.stop();
    setRouteState((prev) => {
      const prevOrder = routeOrder(prev);
      const nextOrder = routeOrder(next);
      const dir: RouteDirection =
        nextOrder > prevOrder ? 'forward' : nextOrder < prevOrder ? 'backward' : 'fade';
      setTransitionInfo((t) => ({ nonce: t.nonce + 1, dir }));
      return next;
    });
  };

  const analyzing = useRef(new Set<string>());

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
    if (tab === 'explore') setRoute({ view: 'explore', topicId: null });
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

    runMaterialIngestionPipeline(matId, input, db.settings, {
      onUpdate: (patch) => updateMaterial(matId, patch),
    });
  };

  const handleReanalyzeMaterial = async (mat: StudyMaterial) => {
    if (!mat.rawExtractedText || analyzing.current.has(mat.id)) return;
    analyzing.current.add(mat.id);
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
          onUpdate: (patch) =>
            updateMaterial(mat.id, (current) => ({
              ...patch,
              sourceImages: current.sourceImages,
              sourceType: current.sourceType,
              extractionMethod: current.extractionMethod,
              questions: patch.questions
                ? mergeReanalyzedQuestions(current.questions, patch.questions)
                : current.questions,
            })),
        }
      );
    } finally {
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
          onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
          onActiveTopicChange={setExploreInRoom}
          closeTopicSignal={closeExploreSignal}
        />
      );
    }
    if (route.view === 'models') {
      return (
        <ModelsPage
          initialTab={route.tab}
          onOpenQuestion={(materialId, questionId) =>
            setRoute({ view: 'study', materialId, questionId })
          }
          onOpenExplore={(topicId, lessonId) =>
            setRoute({ view: 'explore', topicId, initialLessonId: lessonId })
          }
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
        onOpenExplore={(topicId) => setRoute({ view: 'explore', topicId: topicId ?? null })}
        onOpenModels={(tab) => setRoute({ view: 'models', tab })}
        onOpenSettings={() => setRoute({ view: 'settings', tab: 'api' })}
      />
    );
  };

  const mobileImmersive =
    route.view === 'study' ||
    (route.view === 'explore' && exploreInRoom);

  return (
    <div className="wl-app" data-mobile-immersive={mobileImmersive ? '1' : '0'}>
      <BackgroundPattern appearance={db.settings.appearance} />
      <TitleBar
        activeTab={activeNavTab}
        onNavigate={handleNavigateTab}
        onOpenApiSettings={() => setRoute({ view: 'settings', tab: 'api' })}
        onOpenSearch={() => setSearchOpen(true)}
        transitionNonce={transitionInfo.nonce}
        transitionDir={transitionInfo.dir}
      />
      <div className="wl-main-viewport">
        {transitionInfo.nonce > 0 && (
          <div
            key={`sweep-${transitionInfo.nonce}`}
            className={`wl-page-sweep dir-${transitionInfo.dir}`}
            aria-hidden="true"
          />
        )}
        <div key={routeKey} className="wl-view-enter" data-dir={transitionInfo.dir}>
          {loaded ? renderViewport() : null}
        </div>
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
      {exitToast && (
        <div className="wl-back-exit-toast" role="status" aria-live="polite">
          再滑一次退回桌面
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <StoreProvider>
    <WarmLampInner />
  </StoreProvider>
);

export default App;
