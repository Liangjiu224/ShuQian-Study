import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createDefaultSettings } from '../ai/presets';
import { createId } from '../ingest/queue';
import { createDefaultMediaBackend, loadRawDatabase, saveRawDatabase } from '../platform';
import { normalizeSpeechSettings } from '../speech/tts';
import { applyAppearanceToDocument, DEFAULT_APPEARANCE, normalizeAppearance } from '../theme/themes';
import {
  AppSettings,
  ExplorationTopic,
  KnowledgeMapAiCache,
  LearnerMemoryItem,
  MentalModelCard,
  QuestionItem,
  QuickChatSession,
  ReviewSchedule,
  StudyMaterial,
  WarmLampDatabase,
  TeachingTurn,
} from '../types';
import { IncomingMemorySignal, normalizeConceptKey, upsertLearnerMemories } from '../pedagogy/memory';
import { mergeDatabases, MergeStats, parseDatabaseBackup } from './backup';
import { createDemoData } from './demo-data';
import { externalizeAndWriteMedia, externalizeAndWriteMediaSync, hydrateDatabaseMedia } from './media-store';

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

function hydrateParsedDatabase(parsed: Partial<WarmLampDatabase>): WarmLampDatabase {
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
    const rawMilestone = parsed.settings?.studyReview?.milestoneEvery;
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
      studyReview: {
        milestoneEvery:
          rawMilestone === 0 || rawMilestone === 3 || rawMilestone === 4 || rawMilestone === 5
            ? rawMilestone
            : 4,
      },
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
    const rawKmapCache = parsed.knowledgeMapCache;
    const knowledgeMapCache: KnowledgeMapAiCache | undefined =
      rawKmapCache &&
      typeof rawKmapCache === 'object' &&
      typeof rawKmapCache.updatedAt === 'number' &&
      rawKmapCache.assignments &&
      typeof rawKmapCache.assignments === 'object'
        ? {
            updatedAt: rawKmapCache.updatedAt,
            assignments: rawKmapCache.assignments,
            bridges: Array.isArray(rawKmapCache.bridges) ? rawKmapCache.bridges : [],
          }
        : undefined;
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
      knowledgeMapCache,
    };
}

function hydrateDatabase(raw: string | null): WarmLampDatabase {
  if (raw === null) return createFreshDatabase();
  try {
    const parsed = JSON.parse(raw) as Partial<WarmLampDatabase>;
    return hydrateParsedDatabase(parsed);
  } catch {
    throw new Error('学习记录格式异常，请检查本地数据文件或从备份恢复。');
  }
}

type MaterialPatch = Partial<StudyMaterial> | ((current: StudyMaterial) => Partial<StudyMaterial>);

export interface MemoryDemoteUndoSnapshot {
  existedBefore: boolean;
  memoryId: string;
  concept: string;
  memoryPrev?: LearnerMemoryItem;
  affectedModels: Array<{ id: string; prevSchedule: ReviewSchedule }>;
}

export interface MarkNotMasteredTarget {
  memoryId?: string;
  concept?: string;
  subject?: string;
  sourceMaterialId?: string;
  sourceQuestionId?: string;
  sourceExploreTopicId?: string;
  sourceLessonId?: string;
  sourceLabel?: string;
}

interface StoreContextValue {
  db: WarmLampDatabase;
  loaded: boolean;
  updateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  addMaterial: (mat: StudyMaterial) => void;
  updateMaterial: (materialId: string, patch: MaterialPatch) => void;
  deleteMaterial: (materialId: string) => void;
  togglePinMaterial: (materialId: string) => void;
  reorderMaterials: (orderedIds: string[], pinSync?: { id: string; pinned: boolean }) => void;
  updateQuestion: (
    materialId: string,
    questionId: string,
    updater: (prev: QuestionItem) => QuestionItem
  ) => void;
  addMentalModel: (model: MentalModelCard) => void;
  updateMentalModel: (modelId: string, updater: (prev: MentalModelCard) => MentalModelCard) => void;
  deleteMentalModel: (modelId: string) => void;
  reorderMentalModels: (orderedIds: string[]) => void;
  addExploration: (topic: ExplorationTopic) => void;
  updateExploration: (
    topicId: string,
    updater: (prev: ExplorationTopic) => ExplorationTopic
  ) => void;
  deleteExploration: (topicId: string) => void;
  togglePinExploration: (topicId: string) => void;
  reorderExplorations: (orderedIds: string[], pinSync?: { id: string; pinned: boolean }) => void;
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
  markMemoryNotMastered: (target: MarkNotMasteredTarget) => MemoryDemoteUndoSnapshot | null;
  undoMarkMemoryNotMastered: (snapshot: MemoryDemoteUndoSnapshot) => void;
  deleteMemoryItem: (id: string) => void;
  clearMemories: () => void;
  updateKnowledgeMapCache: (cache: KnowledgeMapAiCache | undefined) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<WarmLampDatabase>(() => createFreshDatabase());
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [recoveryNotice, setRecoveryNotice] = useState('');
  const [confirmResetFresh, setConfirmResetFresh] = useState(false);
  const recoveryFileRef = useRef<HTMLInputElement | null>(null);
  const [saveError, setSaveError] = useState('');
  const saved = useRef<WarmLampDatabase | null>(null);
  const writeInFlightRef = useRef(false);
  const pendingDbRef = useRef<WarmLampDatabase | null>(null);
  const latestDbRef = useRef(db);
  latestDbRef.current = db;
  const mediaBackendRef = useRef(createDefaultMediaBackend());
  const writtenMediaIdsRef = useRef(new Set<string>());
  const prevReferencedMediaCountRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    loadRawDatabase().then(async (raw) => {
      if (!active) return;
      let parsedRaw: Partial<WarmLampDatabase> | null = null;
      if (raw !== null) {
        try {
          parsedRaw = JSON.parse(raw) as Partial<WarmLampDatabase>;
          if (!Array.isArray(parsedRaw?.materials) || !Array.isArray(parsedRaw?.mentalModels)) {
            throw new Error();
          }
        } catch {
          throw new Error('学习记录格式异常，请检查本地数据文件或从备份恢复。');
        }
        await hydrateDatabaseMedia(parsedRaw, mediaBackendRef.current, writtenMediaIdsRef.current);
      }
      if (!active) return;
      const hydrated = parsedRaw ? hydrateParsedDatabase(parsedRaw) : createFreshDatabase();
      let migratedUi = false;
      if (parsedRaw) {
        migratedUi = (parsedRaw.settings?.appearance?.uiVersion ?? 1) < DEFAULT_APPEARANCE.uiVersion;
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
    pendingDbRef.current = db;

    const drainWrites = async () => {
      if (writeInFlightRef.current) return;
      writeInFlightRef.current = true;
      try {
        while (pendingDbRef.current && pendingDbRef.current !== saved.current) {
          const snapshot = pendingDbRef.current;
          pendingDbRef.current = null;
          const { slimDb, referencedIds } = await externalizeAndWriteMedia(
            snapshot,
            mediaBackendRef.current,
            writtenMediaIdsRef.current
          );
          await saveRawDatabase(JSON.stringify(slimDb));
          saved.current = snapshot;
          const prevCount = prevReferencedMediaCountRef.current;
          prevReferencedMediaCountRef.current = referencedIds.size;
          if (prevCount === null || referencedIds.size < prevCount) {
            void mediaBackendRef.current.prune?.(Array.from(referencedIds)).catch(() => {});
          }
          if (active) setSaveError('');
        }
      } catch (err) {
        if (active) setSaveError((err as Error).message || '写入失败');
      } finally {
        writeInFlightRef.current = false;
        if (pendingDbRef.current && pendingDbRef.current !== saved.current) {
          void drainWrites();
        }
      }
    };

    const flush = () => {
      window.clearTimeout(timer);
      if (saved.current === latestDbRef.current) return;
      pendingDbRef.current = latestDbRef.current;
      void drainWrites();
    };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    const onLeave = (event: BeforeUnloadEvent) => {
      const current = latestDbRef.current;
      if (saved.current === current) return;
      if (!window.warmlamp) { flush(); return; }
      const { slimDb } = externalizeAndWriteMediaSync(
        current,
        mediaBackendRef.current,
        writtenMediaIdsRef.current
      );
      const result = window.warmlamp.flushStore(JSON.stringify(slimDb));
      if (!result.ok) {
        setSaveError(result.error || '写入失败');
        event.preventDefault();
        event.returnValue = '';
      } else {
        saved.current = current;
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

  const reorderMaterials = useCallback(
    (orderedIds: string[], pinSync?: { id: string; pinned: boolean }) => {
      mutate((prev) => {
        const orderIndex = new Map(orderedIds.map((id, idx) => [id, idx]));
        const now = Date.now();
        return {
          ...prev,
          materials: prev.materials.map((m) => {
            const idx = orderIndex.get(m.id);
            const syncPin = pinSync && pinSync.id === m.id;
            if (idx === undefined && !syncPin) return m;
            return {
              ...m,
              ...(idx !== undefined ? { manualOrder: idx } : {}),
              ...(syncPin
                ? {
                    pinned: pinSync.pinned,
                    pinnedAt: pinSync.pinned ? m.pinnedAt ?? now : undefined,
                  }
                : {}),
            };
          }),
        };
      });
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

  const reorderMentalModels = useCallback(
    (orderedIds: string[]) => {
      mutate((prev) => {
        const orderIndex = new Map(orderedIds.map((id, idx) => [id, idx]));
        return {
          ...prev,
          mentalModels: prev.mentalModels.map((m) => {
            const idx = orderIndex.get(m.id);
            return idx !== undefined ? { ...m, manualOrder: idx } : m;
          }),
        };
      });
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

  const reorderExplorations = useCallback(
    (orderedIds: string[], pinSync?: { id: string; pinned: boolean }) => {
      mutate((prev) => {
        const orderIndex = new Map(orderedIds.map((id, idx) => [id, idx]));
        const now = Date.now();
        return {
          ...prev,
          explorations: prev.explorations.map((e) => {
            const idx = orderIndex.get(e.id);
            const syncPin = pinSync && pinSync.id === e.id;
            if (idx === undefined && !syncPin) return e;
            return {
              ...e,
              ...(idx !== undefined ? { manualOrder: idx } : {}),
              ...(syncPin
                ? {
                    pinned: pinSync.pinned,
                    pinnedAt: pinSync.pinned ? e.pinnedAt ?? now : undefined,
                  }
                : {}),
            };
          }),
        };
      });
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

  const markMemoryNotMastered = useCallback(
    (target: MarkNotMasteredTarget): MemoryDemoteUndoSnapshot | null => {
      const current = latestDbRef.current;
      const now = Date.now();
      const mems = current.learnerMemories || [];
      const targetConceptKey = target.concept ? normalizeConceptKey('', target.concept) : '';
      const targetFullKey =
        target.subject && target.concept ? normalizeConceptKey(target.subject, target.concept) : '';

      const existing =
        (target.memoryId ? mems.find((m) => m.id === target.memoryId) : undefined) ||
        (targetFullKey
          ? mems.find((m) => normalizeConceptKey(m.subject, m.concept) === targetFullKey)
          : undefined) ||
        (targetConceptKey
          ? mems.find((m) => normalizeConceptKey('', m.concept) === targetConceptKey)
          : undefined);

      const conceptName = (existing?.concept || target.concept || '').trim();
      if (!conceptName) return null;

      const memoryId = existing?.id || createId('mem');
      const sourceQId = existing?.sourceQuestionId || target.sourceQuestionId;
      const sourceTopicId = existing?.sourceExploreTopicId || target.sourceExploreTopicId;
      const sourceLessonId = existing?.sourceLessonId || target.sourceLessonId;
      const normConcept = normalizeConceptKey('', conceptName);

      const matchesLinkedModel = (model: MentalModelCard): boolean => {
        if (sourceQId && model.sourceQuestionId && model.sourceQuestionId === sourceQId) return true;
        if (
          sourceTopicId &&
          model.sourceExploreTopicId &&
          model.sourceExploreTopicId === sourceTopicId &&
          (!sourceLessonId || !model.sourceLessonId || model.sourceLessonId === sourceLessonId)
        ) {
          return true;
        }
        const normTitle = normalizeConceptKey('', model.title);
        if (normConcept && normTitle && normTitle === normConcept) return true;
        if (conceptName.length >= 3 && model.title.toLowerCase().includes(conceptName.toLowerCase())) return true;
        return false;
      };

      const affectedModels: Array<{ id: string; prevSchedule: ReviewSchedule }> = [];
      for (const m of current.mentalModels || []) {
        if (matchesLinkedModel(m)) {
          affectedModels.push({ id: m.id, prevSchedule: { ...m.reviewSchedule } });
        }
      }
      const affectedIdSet = new Set(affectedModels.map((x) => x.id));

      mutate((prev) => {
        const list = prev.learnerMemories || [];
        const hasItem = list.some((m) => m.id === memoryId);
        const nextMemories: LearnerMemoryItem[] = hasItem
          ? list.map((m) =>
              m.id === memoryId
                ? {
                    ...m,
                    category: 'weak',
                    confidence: 2,
                    source: 'manual',
                    manualLock: { category: 'weak', lockedAt: now },
                    nextMemoryReviewAt: now,
                    updatedAt: now,
                  }
                : m
            )
          : [
              {
                id: memoryId,
                subject: (target.subject || '综合').trim() || '综合',
                concept: conceptName,
                detail: `手动标记为还没掌握「${conceptName}」，后续讲题需重新细讲`,
                category: 'weak',
                confidence: 2,
                hitCount: 1,
                source: 'manual',
                manualLock: { category: 'weak', lockedAt: now },
                nextMemoryReviewAt: now,
                sourceMaterialId: target.sourceMaterialId,
                sourceQuestionId: target.sourceQuestionId,
                sourceExploreTopicId: target.sourceExploreTopicId,
                sourceLessonId: target.sourceLessonId,
                sourceLabel: target.sourceLabel,
                createdAt: now,
                updatedAt: now,
              },
              ...list,
            ];

        const nextModels =
          affectedIdSet.size > 0
            ? prev.mentalModels.map((m) =>
                affectedIdSet.has(m.id)
                  ? {
                      ...m,
                      reviewSchedule: {
                        ...m.reviewSchedule,
                        nextReviewAt: now,
                      },
                    }
                  : m
              )
            : prev.mentalModels;

        return {
          ...prev,
          learnerMemories: nextMemories,
          mentalModels: nextModels,
        };
      });

      return {
        existedBefore: Boolean(existing),
        memoryId,
        concept: conceptName,
        memoryPrev: existing ? { ...existing } : undefined,
        affectedModels,
      };
    },
    [mutate]
  );

  const undoMarkMemoryNotMastered = useCallback(
    (snapshot: MemoryDemoteUndoSnapshot) => {
      const modelRestoreMap = new Map(snapshot.affectedModels.map((x) => [x.id, x.prevSchedule]));
      mutate((prev) => {
        const list = prev.learnerMemories || [];
        const nextMemories =
          snapshot.existedBefore && snapshot.memoryPrev
            ? list.map((m) => (m.id === snapshot.memoryId ? { ...snapshot.memoryPrev! } : m))
            : list.filter((m) => m.id !== snapshot.memoryId);

        const nextModels =
          modelRestoreMap.size > 0
            ? prev.mentalModels.map((m) => {
                const prevSched = modelRestoreMap.get(m.id);
                return prevSched ? { ...m, reviewSchedule: { ...prevSched } } : m;
              })
            : prev.mentalModels;

        return {
          ...prev,
          learnerMemories: nextMemories,
          mentalModels: nextModels,
        };
      });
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

  const updateKnowledgeMapCache = useCallback(
    (cache: KnowledgeMapAiCache | undefined) => {
      mutate((prev) => ({ ...prev, knowledgeMapCache: cache }));
    },
    [mutate]
  );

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
      const preview = mergeDatabases(latestDbRef.current, incoming, options);
      setDb((prev) => {
        const next = mergeDatabases(prev, incoming, options).db;
        latestDbRef.current = next;
        return next;
      });
      return preview.stats;
    },
    []
  );

  if (loadError) {
    const handleRecoverBackupFile = async (file?: File | null) => {
      if (!file) return;
      setRecoveryNotice('');
      try {
        const text = await file.text();
        const parsed = parseDatabaseBackup(text);
        if (!parsed.ok) {
          setRecoveryNotice(parsed.error);
          return;
        }
        const defaults = createDefaultSettings();
        const merged = mergeDatabases(createFreshDatabase(), parsed.data, {
          mode: 'replace',
          importSettings: Boolean(parsed.data.settings),
          importApiKeys: Boolean(parsed.includesApiKeys),
        }).db;
        const recovered: WarmLampDatabase = {
          ...merged,
          settings: merged.settings || defaults,
        };
        await saveRawDatabase(JSON.stringify(recovered));
        saved.current = recovered;
        setDb(recovered);
        setLoaded(true);
        setLoadError('');
      } catch (err) {
        setRecoveryNotice((err as Error)?.message || '读取备份文件失败，请确认文件未损坏。');
      }
    };

    const handleResetFresh = async () => {
      const fresh = createFreshDatabase();
      try {
        await saveRawDatabase(JSON.stringify(fresh));
        saved.current = fresh;
        setDb(fresh);
        setLoaded(true);
        setLoadError('');
      } catch (err) {
        setRecoveryNotice((err as Error)?.message || '初始化写入失败，请检查数据目录写入权限。');
      }
    };

    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--paper, #F6EFE4)',
          color: 'var(--ink, #2D241D)',
        }}
      >
        {/* Frameless window drag & close bar so corrupted state never traps the user */}
        <header
          style={{
            height: 46,
            padding: '0 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--rule-soft, rgba(120,96,72,0.16))',
            WebkitAppRegion: 'drag',
          } as React.CSSProperties}
        >
          <strong style={{ fontSize: 13.5 }}>舒芊 · 本地数据恢复</strong>
          {window.warmlamp?.isElectron && (
            <div
              style={{ display: 'flex', alignItems: 'center', gap: 6, WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            >
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-xs"
                onClick={() => window.warmlamp?.windowMinimize()}
                aria-label="最小化"
              >
                最小化
              </button>
              <button
                type="button"
                className="wl-btn wl-btn-ghost wl-btn-xs"
                onClick={() => window.warmlamp?.windowClose()}
                aria-label="关闭窗口"
              >
                关闭
              </button>
            </div>
          )}
        </header>

        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div
            className="wl-card"
            role="alert"
            style={{
              maxWidth: 520,
              width: '100%',
              padding: '24px 26px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>读取本地学习记录失败</h2>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--ink-2)', lineHeight: 1.6 }}>
              {loadError}
            </p>
            {recoveryNotice && (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--err, #B84233)', fontWeight: 600 }}>
                {recoveryNotice}
              </p>
            )}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {window.warmlamp?.isElectron && (
                <button
                  type="button"
                  className="wl-btn wl-btn-soft wl-btn-sm"
                  onClick={() => window.warmlamp?.openDataFolder()}
                >
                  打开数据目录
                </button>
              )}
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                onClick={() => recoveryFileRef.current?.click()}
              >
                从备份 JSON 恢复
              </button>
              <input
                ref={recoveryFileRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleRecoverBackupFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {!confirmResetFresh ? (
                <button
                  type="button"
                  className="wl-btn wl-btn-ghost wl-btn-sm"
                  onClick={() => setConfirmResetFresh(true)}
                >
                  重置为空白书桌
                </button>
              ) : (
                <button
                  type="button"
                  className="wl-btn wl-btn-sm"
                  style={{ background: 'var(--err, #B84233)', color: '#fff', borderColor: 'transparent' }}
                  onClick={() => void handleResetFresh()}
                >
                  确认清空当前损坏文件并重建
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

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
        reorderMaterials,
        updateQuestion,
        addMentalModel,
        updateMentalModel,
        deleteMentalModel,
        reorderMentalModels,
        addExploration,
        updateExploration,
        deleteExploration,
        togglePinExploration,
        reorderExplorations,
        addChat,
        updateChat,
        deleteChat,
        togglePinChat,
        importBackupData,
        upsertMemories,
        updateMemoryItem,
        markMemoryNotMastered,
        undoMarkMemoryNotMastered,
        deleteMemoryItem,
        clearMemories,
        updateKnowledgeMapCache,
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
