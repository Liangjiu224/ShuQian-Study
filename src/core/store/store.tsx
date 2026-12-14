import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createDefaultSettings } from '../ai/presets';
import { loadRawDatabase, saveRawDatabase } from '../platform';
import { normalizeSpeechSettings } from '../speech/tts';
import { applyAppearanceToDocument, DEFAULT_APPEARANCE, normalizeAppearance } from '../theme/themes';
import {
  AppSettings,
  ExplorationTopic,
  LearnerMemoryItem,
  MentalModelCard,
  QuestionItem,
  QuickChatSession,
  StudyMaterial,
  WarmLampDatabase,
  TeachingTurn,
} from '../types';
import { IncomingMemorySignal, upsertLearnerMemories } from '../pedagogy/memory';
import { mergeDatabases, MergeStats } from './backup';
import { createDemoData } from './demo-data';

const CURRENT_SCHEMA_VERSION = 1;

function createFreshDatabase(): WarmLampDatabase {
  const demo = createDemoData();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: createDefaultSettings(),
    materials: demo.materials,
    mentalModels: demo.mentalModels,
    explorations: [],
    chats: [],
    learnerMemories: [],
  };
}

function hydrateDatabase(raw: string | null): WarmLampDatabase {
  if (raw === null) return createFreshDatabase();
  try {
    const parsed = JSON.parse(raw) as Partial<WarmLampDatabase>;
    if (!Array.isArray(parsed.materials) || !Array.isArray(parsed.mentalModels)) throw new Error();
    const finishTurn = (turn: TeachingTurn) => turn.streaming
      ? { ...turn, streaming: false, error: turn.blocks.length ? undefined : '上次讲解已中断，可继续提问。' }
      : turn;
    const defaults = createDefaultSettings();
    const rawAppearance = parsed.settings?.appearance;
    const isLegacyAppearance = !rawAppearance || (rawAppearance.uiVersion ?? 1) < DEFAULT_APPEARANCE.uiVersion;
    const appearance = isLegacyAppearance
      ? normalizeAppearance({
          ...defaults.appearance,
          themeId: rawAppearance?.themeId || defaults.appearance.themeId,
          language: rawAppearance?.language || defaults.appearance.language,
          customBgDataUrl: rawAppearance?.customBgDataUrl || '',
          customBgName: rawAppearance?.customBgName || '',
          fontScale: rawAppearance?.fontScale || defaults.appearance.fontScale,
          customColors: rawAppearance?.customColors || defaults.appearance.customColors,
          savedCustomThemes: rawAppearance?.savedCustomThemes || [],
          activeCustomThemeId: rawAppearance?.activeCustomThemeId || '',
          uiVersion: DEFAULT_APPEARANCE.uiVersion,
        })
      : normalizeAppearance({
          ...defaults.appearance,
          ...rawAppearance,
          customColors: {
            ...defaults.appearance.customColors!,
            ...(rawAppearance?.customColors || {}),
          },
          savedCustomThemes: rawAppearance?.savedCustomThemes || [],
          activeCustomThemeId: rawAppearance?.activeCustomThemeId || '',
        });
    const mainProvider = { ...defaults.mainProvider, ...(parsed.settings?.mainProvider || {}) };
    const visionProvider = { ...defaults.visionProvider, ...(parsed.settings?.visionProvider || {}) };
    const savedMainProviders = { ...(parsed.settings?.savedMainProviders || {}) };
    if (
      mainProvider.presetId &&
      (mainProvider.apiKey.trim() ||
        mainProvider.baseUrl.includes('127.0.0.1') ||
        mainProvider.baseUrl.includes('localhost')) &&
      !savedMainProviders[mainProvider.presetId]
    ) {
      savedMainProviders[mainProvider.presetId] = {
        baseUrl: mainProvider.baseUrl,
        apiKey: mainProvider.apiKey,
        model: mainProvider.model,
        temperature: mainProvider.temperature,
      };
    }
    const savedVisionProviders = { ...(parsed.settings?.savedVisionProviders || {}) };
    if (visionProvider.presetId && visionProvider.apiKey.trim() && !savedVisionProviders[visionProvider.presetId]) {
      savedVisionProviders[visionProvider.presetId] = {
        baseUrl: visionProvider.baseUrl,
        apiKey: visionProvider.apiKey,
        model: visionProvider.model,
      };
    }
    const settings: AppSettings = {
      ...defaults,
      ...(parsed.settings || {}),
      mainProvider,
      visionProvider,
      savedMainProviders,
      savedVisionProviders,
      studentProfile: { ...defaults.studentProfile, ...(parsed.settings?.studentProfile || {}) },
      appearance,
      speech: normalizeSpeechSettings(parsed.settings?.speech),
      memory: {
        enabled: parsed.settings?.memory?.enabled !== false,
      },
      academicVerification: {
        enabled: parsed.settings?.academicVerification?.enabled !== false,
      },
      teachingDepth:
        parsed.settings?.teachingDepth === 'deep' || parsed.settings?.teachingDepth === 'compact'
          ? parsed.settings.teachingDepth
          : 'auto',
    };
    const explorations: ExplorationTopic[] = Array.isArray(parsed.explorations)
      ? parsed.explorations.map((ex) => ({
          ...ex,
          coPlanTurns: (ex.coPlanTurns || []).map(finishTurn),
          stages: (ex.stages || []).map((st) => ({
            ...st,
            lessons: (st.lessons || []).map((ls) => ({
              ...ls,
              turns: (ls.turns || []).map(finishTurn),
              branches: (ls.branches || []).map((b) => ({ ...b, turns: b.turns.map(finishTurn) })),
            })),
          })),
          conceptNodes: (ex.conceptNodes || []).map((nd) => ({
            ...nd,
            turns: (nd.turns || []).map(finishTurn),
            branches: (nd.branches || []).map((b) => ({ ...b, turns: b.turns.map(finishTurn) })),
          })),
        }))
      : [];
    const chats: QuickChatSession[] = Array.isArray(parsed.chats)
      ? parsed.chats.map((ch) => ({
          ...ch,
          messages: (ch.messages || []).map((msg) =>
            msg.streaming
              ? { ...msg, streaming: false, error: msg.content ? undefined : '上次对话已中断，可重新发送。' }
              : msg
          ),
        }))
      : [];
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      settings,
      materials: parsed.materials.map((m) => ({
        ...m,
        ...(['queued', 'extracting', 'analyzing'].includes(m.status) ? {
          status: 'error' as const,
          errorMessage: m.rawExtractedText ? '上次评估中断，可打开资料重新评估。' : '上次读取中断，请重新上传原文件。',
        } : {}),
        questions: m.questions.map((q) => ({
          ...q,
          turns: q.turns.map(finishTurn),
          branches: q.branches.map((b) => ({ ...b, turns: b.turns.map(finishTurn) })),
        })),
      })),
      mentalModels: parsed.mentalModels,
      explorations,
      chats,
      learnerMemories: Array.isArray(parsed.learnerMemories) ? parsed.learnerMemories : [],
    };
  } catch {
    throw new Error('学习记录格式异常，请检查本地数据文件或从备份恢复。');
  }
}

type MaterialPatch = Partial<StudyMaterial> | ((current: StudyMaterial) => Partial<StudyMaterial>);

interface StoreContextValue {
  db: WarmLampDatabase;
  loaded: boolean;
  updateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  addMaterial: (mat: StudyMaterial) => void;
  updateMaterial: (materialId: string, patch: MaterialPatch) => void;
  deleteMaterial: (materialId: string) => void;
  togglePinMaterial: (materialId: string) => void;
  updateQuestion: (
    materialId: string,
    questionId: string,
    updater: (prev: QuestionItem) => QuestionItem
  ) => void;
  addMentalModel: (model: MentalModelCard) => void;
  updateMentalModel: (modelId: string, updater: (prev: MentalModelCard) => MentalModelCard) => void;
  deleteMentalModel: (modelId: string) => void;
  addExploration: (topic: ExplorationTopic) => void;
  updateExploration: (
    topicId: string,
    updater: (prev: ExplorationTopic) => ExplorationTopic
  ) => void;
  deleteExploration: (topicId: string) => void;
  togglePinExploration: (topicId: string) => void;
  addChat: (chat: QuickChatSession) => void;
  updateChat: (chatId: string, updater: (prev: QuickChatSession) => QuickChatSession) => void;
  deleteChat: (chatId: string) => void;
  togglePinChat: (chatId: string) => void;
  importBackupData: (
    incoming: WarmLampDatabase,
    options: { mode: 'merge' | 'replace'; importSettings?: boolean; importApiKeys?: boolean }
  ) => MergeStats;
  upsertMemories: (signals: IncomingMemorySignal[]) => void;
  updateMemoryItem: (id: string, patch: Partial<LearnerMemoryItem>) => void;
  deleteMemoryItem: (id: string) => void;
  clearMemories: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<WarmLampDatabase>(() => createFreshDatabase());
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const saved = useRef<WarmLampDatabase | null>(null);

  useEffect(() => {
    let active = true;
    loadRawDatabase().then((raw) => {
      if (!active) return;
      const hydrated = hydrateDatabase(raw);
      let migratedUi = false;
      if (raw !== null) {
        try {
          const parsedRaw = JSON.parse(raw) as Partial<WarmLampDatabase>;
          migratedUi = (parsedRaw.settings?.appearance?.uiVersion ?? 1) < DEFAULT_APPEARANCE.uiVersion;
        } catch {
          migratedUi = false;
        }
        if (!migratedUi) saved.current = hydrated;
      }
      setDb(hydrated);
      setLoaded(true);
    }).catch((err) => {
      if (active) setLoadError((err as Error).message || '无法读取学习记录');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!loaded || db === saved.current) return;
    let active = true;
    const flush = () => {
      window.clearTimeout(timer);
      if (saved.current === db) return;
      saveRawDatabase(JSON.stringify(db)).then(() => {
        if (active) { saved.current = db; setSaveError(''); }
      }).catch((err) => {
        if (active) setSaveError((err as Error).message || '写入失败');
      });
    };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (saved.current === db) return;
      if (!window.warmlamp) { flush(); return; }
      const result = window.warmlamp.flushStore(JSON.stringify(db));
      if (!result.ok) {
        setSaveError(result.error || '写入失败');
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const timer = window.setTimeout(flush, 280);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onLeave);
    };
  }, [db, loaded]);

  useEffect(() => {
    applyAppearanceToDocument(db.settings.appearance);
  }, [db.settings.appearance]);

  const mutate = setDb;

  const updateSettings = useCallback(
    (updater: (prev: AppSettings) => AppSettings) => {
      mutate((prev) => ({ ...prev, settings: updater(prev.settings) }));
    },
    [mutate]
  );

  const addMaterial = useCallback(
    (mat: StudyMaterial) => {
      mutate((prev) => ({ ...prev, materials: [mat, ...prev.materials] }));
    },
    [mutate]
  );

  const updateMaterial = useCallback(
    (materialId: string, patch: MaterialPatch) => {
      mutate((prev) => ({
        ...prev,
        materials: prev.materials.map((m) => (m.id === materialId ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)),
      }));
    },
    [mutate]
  );

  const deleteMaterial = useCallback(
    (materialId: string) => {
      mutate((prev) => ({
        ...prev,
        materials: prev.materials.filter((m) => m.id !== materialId),
      }));
    },
    [mutate]
  );

  const togglePinMaterial = useCallback(
    (materialId: string) => {
      mutate((prev) => ({
        ...prev,
        materials: prev.materials.map((m) => {
          if (m.id !== materialId) return m;
          const nextPinned = !m.pinned;
          return {
            ...m,
            pinned: nextPinned,
            pinnedAt: nextPinned ? Date.now() : undefined,
          };
        }),
      }));
    },
    [mutate]
  );

  const updateQuestion = useCallback(
    (materialId: string, questionId: string, updater: (prev: QuestionItem) => QuestionItem) => {
      mutate((prev) => ({
        ...prev,
        materials: prev.materials.map((m) => {
          if (m.id !== materialId) return m;
          return {
            ...m,
            updatedAt: Date.now(),
            questions: m.questions.map((q) => (q.id === questionId ? updater(q) : q)),
          };
        }),
      }));
    },
    [mutate]
  );

  const addMentalModel = useCallback(
    (model: MentalModelCard) => {
      mutate((prev) => ({
        ...prev,
        mentalModels: [model, ...prev.mentalModels.filter((m) => m.id !== model.id)],
      }));
    },
    [mutate]
  );

  const updateMentalModel = useCallback(
    (modelId: string, updater: (prev: MentalModelCard) => MentalModelCard) => {
      mutate((prev) => ({
        ...prev,
        mentalModels: prev.mentalModels.map((m) => (m.id === modelId ? updater(m) : m)),
      }));
    },
    [mutate]
  );

  const deleteMentalModel = useCallback(
    (modelId: string) => {
      mutate((prev) => ({
        ...prev,
        mentalModels: prev.mentalModels.filter((m) => m.id !== modelId),
      }));
    },
    [mutate]
  );

  const addExploration = useCallback(
    (topic: ExplorationTopic) => {
      mutate((prev) => ({
        ...prev,
        explorations: [topic, ...prev.explorations.filter((e) => e.id !== topic.id)],
      }));
    },
    [mutate]
  );

  const updateExploration = useCallback(
    (topicId: string, updater: (prev: ExplorationTopic) => ExplorationTopic) => {
      mutate((prev) => ({
        ...prev,
        explorations: prev.explorations.map((e) => (e.id === topicId ? updater(e) : e)),
      }));
    },
    [mutate]
  );

  const deleteExploration = useCallback(
    (topicId: string) => {
      mutate((prev) => ({
        ...prev,
        explorations: prev.explorations.filter((e) => e.id !== topicId),
      }));
    },
    [mutate]
  );

  const togglePinExploration = useCallback(
    (topicId: string) => {
      mutate((prev) => ({
        ...prev,
        explorations: prev.explorations.map((e) => {
          if (e.id !== topicId) return e;
          const nextPinned = !e.pinned;
          return {
            ...e,
            pinned: nextPinned,
            pinnedAt: nextPinned ? Date.now() : undefined,
          };
        }),
      }));
    },
    [mutate]
  );

  const upsertMemories = useCallback(
    (signals: IncomingMemorySignal[]) => {
      mutate((prev) => {
        if (prev.settings.memory?.enabled === false) return prev;
        return {
          ...prev,
          learnerMemories: upsertLearnerMemories(prev.learnerMemories || [], signals),
        };
      });
    },
    [mutate]
  );

  const updateMemoryItem = useCallback(
    (id: string, patch: Partial<LearnerMemoryItem>) => {
      mutate((prev) => ({
        ...prev,
        learnerMemories: (prev.learnerMemories || []).map((m) =>
          m.id === id ? { ...m, ...patch, updatedAt: Date.now() } : m
        ),
      }));
    },
    [mutate]
  );

  const deleteMemoryItem = useCallback(
    (id: string) => {
      mutate((prev) => ({
        ...prev,
        learnerMemories: (prev.learnerMemories || []).filter((m) => m.id !== id),
      }));
    },
    [mutate]
  );

  const clearMemories = useCallback(() => {
    mutate((prev) => ({ ...prev, learnerMemories: [] }));
  }, [mutate]);

  const addChat = useCallback(
    (chat: QuickChatSession) => {
      mutate((prev) => ({
        ...prev,
        chats: [chat, ...(prev.chats || []).filter((c) => c.id !== chat.id)],
      }));
    },
    [mutate]
  );

  const updateChat = useCallback(
    (chatId: string, updater: (prev: QuickChatSession) => QuickChatSession) => {
      mutate((prev) => ({
        ...prev,
        chats: (prev.chats || []).map((c) => (c.id === chatId ? updater(c) : c)),
      }));
    },
    [mutate]
  );

  const deleteChat = useCallback(
    (chatId: string) => {
      mutate((prev) => ({
        ...prev,
        chats: (prev.chats || []).filter((c) => c.id !== chatId),
      }));
    },
    [mutate]
  );

  const togglePinChat = useCallback(
    (chatId: string) => {
      mutate((prev) => ({
        ...prev,
        chats: (prev.chats || []).map((c) => {
          if (c.id !== chatId) return c;
          const nextPinned = !c.pinned;
          return {
            ...c,
            pinned: nextPinned,
            pinnedAt: nextPinned ? Date.now() : undefined,
          };
        }),
      }));
    },
    [mutate]
  );

  const importBackupData = useCallback(
    (
      incoming: WarmLampDatabase,
      options: { mode: 'merge' | 'replace'; importSettings?: boolean; importApiKeys?: boolean }
    ): MergeStats => {
      const result = mergeDatabases(db, incoming, options);
      setDb(result.db);
      return result.stats;
    },
    [db]
  );

  if (loadError) return <div className="wl-card" role="alert">读取学习记录失败：{loadError}</div>;

  return (
    <StoreContext.Provider
      value={{
        db,
        loaded,
        updateSettings,
        addMaterial,
        updateMaterial,
        deleteMaterial,
        togglePinMaterial,
        updateQuestion,
        addMentalModel,
        updateMentalModel,
        deleteMentalModel,
        addExploration,
        updateExploration,
        deleteExploration,
        togglePinExploration,
        addChat,
        updateChat,
        deleteChat,
        togglePinChat,
        importBackupData,
        upsertMemories,
        updateMemoryItem,
        deleteMemoryItem,
        clearMemories,
      }}
    >
      {saveError && <div role="alert">学习记录保存失败：{saveError}</div>}
      {children}
    </StoreContext.Provider>
  );
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
