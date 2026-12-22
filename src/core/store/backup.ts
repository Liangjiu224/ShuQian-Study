import { isValidAzureRegion, isValidHttpEndpointUrl } from '../speech/tts';
import { sanitizeCustomBgDataUrl } from '../theme/themes';
import type {
  AppSettings,
  ExplorationTopic,
  KnowledgeMapAiCache,
  KnowledgeSemanticBridge,
  LearnerMemoryItem,
  MaterialReviewCheckpoint,
  MentalModelCard,
  QuickChatSession,
  SavedProviderEntry,
  SpeechSettings,
  StudyMaterial,
  TeachingTurn,
  WarmLampDatabase,
} from '../types';

export interface BackupEnvelope {
  format: 'shuqian-backup-v1';
  exportedAt: number;
  includesApiKeys: boolean;
  data: WarmLampDatabase;
}

export interface MergeStats {
  materials: number;
  explorations: number;
  chats: number;
  models: number;
  memories: number;
}

function stripSettingsSecrets(settings: AppSettings): AppSettings {
  const savedMainProviders: AppSettings['savedMainProviders'] = {};
  if (settings.savedMainProviders) {
    for (const [k, v] of Object.entries(settings.savedMainProviders)) {
      if (v) savedMainProviders[k] = { ...v, apiKey: '' };
    }
  }
  const savedVisionProviders: AppSettings['savedVisionProviders'] = {};
  if (settings.savedVisionProviders) {
    for (const [k, v] of Object.entries(settings.savedVisionProviders)) {
      if (v) savedVisionProviders[k] = { ...v, apiKey: '' };
    }
  }
  const speech = settings.speech
    ? {
        ...settings.speech,
        azureKey: '',
        ttsApiKey: '',
        geminiTtsKey: '',
      }
    : undefined;

  return {
    ...settings,
    mainProvider: { ...settings.mainProvider, apiKey: '' },
    visionProvider: { ...settings.visionProvider, apiKey: '' },
    savedMainProviders,
    savedVisionProviders,
    speech,
  };
}

export function hasAnySettingsSecrets(settings?: Partial<AppSettings> | null): boolean {
  if (!settings || typeof settings !== 'object') return false;
  if (settings.mainProvider?.apiKey?.trim()) return true;
  if (settings.visionProvider?.apiKey?.trim()) return true;
  if (settings.savedMainProviders) {
    for (const entry of Object.values(settings.savedMainProviders)) {
      if (entry?.apiKey?.trim()) return true;
    }
  }
  if (settings.savedVisionProviders) {
    for (const entry of Object.values(settings.savedVisionProviders)) {
      if (entry?.apiKey?.trim()) return true;
    }
  }
  const sp = settings.speech;
  if (sp?.azureKey?.trim() || sp?.ttsApiKey?.trim() || sp?.geminiTtsKey?.trim()) return true;
  return false;
}

function sanitizeTurnsArray(raw: unknown): TeachingTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is TeachingTurn => Boolean(t && typeof t === 'object' && typeof (t as TeachingTurn).id === 'string'))
    .map((t) => ({
      ...t,
      blocks: Array.isArray(t.blocks) ? t.blocks : [],
      streaming: false,
    }));
}

function sanitizeReviewCheckpoints(raw: unknown): MaterialReviewCheckpoint[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: MaterialReviewCheckpoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const cp = item as Partial<MaterialReviewCheckpoint>;
    if (typeof cp.id !== 'string' || !cp.id.trim()) continue;
    const kind = cp.kind === 'milestone' || cp.kind === 'final' ? cp.kind : 'milestone';
    cleaned.push({
      id: cp.id,
      kind,
      ...(cp.mode === 'weak_focus' || cp.mode === 'comprehensive' ? { mode: cp.mode } : {}),
      createdAt: typeof cp.createdAt === 'number' ? cp.createdAt : Date.now(),
      completedCountAtTrigger: typeof cp.completedCountAtTrigger === 'number' ? cp.completedCountAtTrigger : 0,
      questionIdsCovered: Array.isArray(cp.questionIdsCovered)
        ? cp.questionIdsCovered.filter((x): x is string => typeof x === 'string')
        : [],
      items: Array.isArray(cp.items)
        ? cp.items.filter((q) => Boolean(q && typeof q === 'object' && typeof q.id === 'string'))
        : [],
      scorePercent: typeof cp.scorePercent === 'number' ? Math.max(0, Math.min(100, Math.round(cp.scorePercent))) : 0,
      solidConcepts: Array.isArray(cp.solidConcepts)
        ? cp.solidConcepts.filter((s): s is string => typeof s === 'string')
        : [],
      weakConcepts: Array.isArray(cp.weakConcepts)
        ? cp.weakConcepts.filter((w) => Boolean(w && typeof w === 'object' && typeof w.concept === 'string'))
        : [],
      summary: typeof cp.summary === 'string' ? cp.summary : '',
    });
  }
  return cleaned;
}

function sanitizeMaterialsArray(raw: unknown): StudyMaterial[] {
  if (!Array.isArray(raw)) return [];
  const out: StudyMaterial[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const m = item as StudyMaterial;
    if (typeof m.id !== 'string' || !m.id.trim()) continue;
    const questions = Array.isArray(m.questions)
      ? m.questions
          .filter((q) => Boolean(q && typeof q === 'object' && typeof q.id === 'string'))
          .map((q) => ({
            ...q,
            prerequisites: Array.isArray(q.prerequisites) ? q.prerequisites : [],
            highlights: Array.isArray(q.highlights) ? q.highlights : [],
            turns: sanitizeTurnsArray(q.turns),
            branches: Array.isArray(q.branches)
              ? q.branches.map((b) => ({ ...b, turns: sanitizeTurnsArray(b.turns) }))
              : [],
            feynmanAttempts: Array.isArray(q.feynmanAttempts) ? q.feynmanAttempts : [],
            transferQuizzes: Array.isArray(q.transferQuizzes) ? q.transferQuizzes : [],
          }))
      : [];
    const stuckBusy = m.status === 'queued' || m.status === 'extracting' || m.status === 'analyzing';
    const reviewCheckpoints = sanitizeReviewCheckpoints(m.reviewCheckpoints);
    out.push({
      ...m,
      status: stuckBusy ? (questions.length > 0 ? 'ready' : 'error') : m.status || 'ready',
      ...(reviewCheckpoints !== undefined ? { reviewCheckpoints } : {}),
      ...(typeof m.lastMilestonePromptCount === 'number'
        ? { lastMilestonePromptCount: Math.max(0, Math.floor(m.lastMilestonePromptCount)) }
        : {}),
      questions,
    });
  }
  return out;
}

function sanitizeModelsArray(raw: unknown): MentalModelCard[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is MentalModelCard =>
      Boolean(item && typeof item === 'object' && typeof (item as MentalModelCard).id === 'string' && (item as MentalModelCard).id.trim())
  );
}

function sanitizeExplorationsArray(raw: unknown): ExplorationTopic[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is ExplorationTopic =>
      Boolean(item && typeof item === 'object' && typeof (item as ExplorationTopic).id === 'string' && (item as ExplorationTopic).id.trim())
    )
    .map((topic) => ({
      ...topic,
      stages: Array.isArray(topic.stages)
        ? topic.stages.map((st) => ({
            ...st,
            lessons: Array.isArray(st.lessons)
              ? st.lessons.map((ls) => ({
                  ...ls,
                  turns: sanitizeTurnsArray(ls.turns),
                  branches: Array.isArray(ls.branches)
                    ? ls.branches.map((b) => ({ ...b, turns: sanitizeTurnsArray(b.turns) }))
                    : [],
                }))
              : [],
          }))
        : [],
      conceptNodes: Array.isArray(topic.conceptNodes)
        ? topic.conceptNodes.map((cn) => ({
            ...cn,
            extensions: Array.isArray(cn.extensions) ? cn.extensions : [],
            turns: sanitizeTurnsArray(cn.turns),
            branches: Array.isArray(cn.branches)
              ? cn.branches.map((b) => ({ ...b, turns: sanitizeTurnsArray(b.turns) }))
              : [],
          }))
        : [],
      coPlanTurns: sanitizeTurnsArray(topic.coPlanTurns),
    }));
}

function sanitizeChatsArray(raw: unknown): QuickChatSession[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is QuickChatSession =>
      Boolean(item && typeof item === 'object' && typeof (item as QuickChatSession).id === 'string' && (item as QuickChatSession).id.trim())
    )
    .map((chat) => ({
      ...chat,
      messages: Array.isArray(chat.messages)
        ? chat.messages
            .filter((msg) => Boolean(msg && typeof msg === 'object' && typeof msg.id === 'string'))
            .map((msg) => ({ ...msg, streaming: false }))
        : [],
    }));
}

function sanitizeMemoriesArray(raw: unknown): LearnerMemoryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is LearnerMemoryItem =>
      Boolean(item && typeof item === 'object' && typeof (item as LearnerMemoryItem).id === 'string' && (item as LearnerMemoryItem).id.trim())
  );
}

function sanitizeKnowledgeMapCache(raw: unknown): KnowledgeMapAiCache | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<KnowledgeMapAiCache>;
  if (typeof r.updatedAt !== 'number' || !r.assignments || typeof r.assignments !== 'object') return undefined;
  const bridges: KnowledgeSemanticBridge[] = Array.isArray(r.bridges)
    ? r.bridges.filter(
        (b): b is KnowledgeSemanticBridge =>
          Boolean(b && typeof b === 'object' && typeof b.from === 'string' && typeof b.to === 'string')
      )
    : [];
  return {
    updatedAt: r.updatedAt,
    assignments: { ...r.assignments },
    bridges,
  };
}

function mergeKnowledgeMapCache(
  current: KnowledgeMapAiCache | undefined,
  incoming: KnowledgeMapAiCache | undefined
): KnowledgeMapAiCache | undefined {
  if (!current) return incoming ? sanitizeKnowledgeMapCache(incoming) : undefined;
  if (!incoming) return current;
  const newerIsIncoming = incoming.updatedAt >= current.updatedAt;
  const assignments = newerIsIncoming
    ? { ...current.assignments, ...incoming.assignments }
    : { ...incoming.assignments, ...current.assignments };
  const bridgeMap = new Map<string, KnowledgeSemanticBridge>();
  const ordered = newerIsIncoming
    ? [...current.bridges, ...incoming.bridges]
    : [...incoming.bridges, ...current.bridges];
  for (const b of ordered) {
    if (!b?.from || !b?.to) continue;
    const key = [b.from, b.to].sort().join('<->');
    bridgeMap.set(key, b);
  }
  return {
    updatedAt: Math.max(current.updatedAt, incoming.updatedAt),
    assignments,
    bridges: Array.from(bridgeMap.values()),
  };
}

function sanitizeSettingsAppearance(settings: AppSettings): AppSettings {
  if (!settings || !settings.appearance) return settings;
  const app = settings.appearance;
  const safeCustomBg = sanitizeCustomBgDataUrl(app.customBgDataUrl);
  const safeSavedThemes = Array.isArray(app.savedCustomThemes)
    ? app.savedCustomThemes.map((preset) => {
        const safePresetBg = sanitizeCustomBgDataUrl(preset.customBgDataUrl);
        return safePresetBg
          ? { ...preset, customBgDataUrl: safePresetBg }
          : { ...preset, customBgDataUrl: undefined };
      })
    : app.savedCustomThemes;
  const rawMilestone = settings.studyReview?.milestoneEvery;
  const normalizedStudyReview = settings.studyReview
    ? {
        milestoneEvery:
          rawMilestone === 0 || rawMilestone === 3 || rawMilestone === 4 || rawMilestone === 5
            ? rawMilestone
            : (4 as const),
      }
    : undefined;
  return {
    ...settings,
    ...(normalizedStudyReview ? { studyReview: normalizedStudyReview } : {}),
    appearance: {
      ...app,
      customBgDataUrl: safeCustomBg,
      savedCustomThemes: safeSavedThemes,
    },
  };
}

/**
 * Serializes the user's ShuQian database into a portable JSON backup envelope.
 * Excludes API keys by default for safe sharing/transfer between PC and phone.
 */
export function createDatabaseBackupJson(
  db: WarmLampDatabase,
  options?: { includeApiKeys?: boolean }
): string {
  const includeApiKeys = Boolean(options?.includeApiKeys);
  const cleanDb: WarmLampDatabase = {
    schemaVersion: db.schemaVersion ?? 1,
    settings: includeApiKeys ? structuredClone(db.settings) : stripSettingsSecrets(db.settings),
    materials: db.materials || [],
    mentalModels: db.mentalModels || [],
    explorations: db.explorations || [],
    chats: db.chats || [],
    learnerMemories: db.learnerMemories || [],
    ...(db.knowledgeMapCache ? { knowledgeMapCache: db.knowledgeMapCache } : {}),
  };

  const envelope: BackupEnvelope = {
    format: 'shuqian-backup-v1',
    exportedAt: Date.now(),
    includesApiKeys: includeApiKeys,
    data: cleanDb,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Parses either a `shuqian-backup-v1` envelope or a raw `warmlamp-data.json` object.
 * Performs deep structural validation, resets stale streaming flags, and checks all secret fields.
 */
export function parseDatabaseBackup(
  rawJson: string
):
  | { ok: true; data: WarmLampDatabase; exportedAt?: number; includesApiKeys?: boolean }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<BackupEnvelope> & Partial<WarmLampDatabase>;
    if (parsed && parsed.format === 'shuqian-backup-v1' && parsed.data && typeof parsed.data === 'object') {
      const d = parsed.data;
      if (!Array.isArray(d.materials) || !Array.isArray(d.mentalModels)) {
        return { ok: false, error: '备份文件中缺少必要的书桌/模型数据结构。' };
      }
      const settings = d.settings ? sanitizeSettingsAppearance(d.settings) : (undefined as unknown as AppSettings);
      const containsSecrets = hasAnySettingsSecrets(settings);
      return {
        ok: true,
        exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : undefined,
        includesApiKeys: Boolean(parsed.includesApiKeys) || containsSecrets,
        data: {
          schemaVersion: d.schemaVersion ?? 1,
          settings,
          materials: sanitizeMaterialsArray(d.materials),
          mentalModels: sanitizeModelsArray(d.mentalModels),
          explorations: sanitizeExplorationsArray(d.explorations),
          chats: sanitizeChatsArray(d.chats),
          learnerMemories: sanitizeMemoriesArray(d.learnerMemories),
          knowledgeMapCache: sanitizeKnowledgeMapCache(d.knowledgeMapCache),
        },
      };
    }

    if (parsed && Array.isArray(parsed.materials) && Array.isArray(parsed.mentalModels) && parsed.settings && typeof parsed.settings === 'object') {
      const settings = sanitizeSettingsAppearance(parsed.settings);
      return {
        ok: true,
        includesApiKeys: hasAnySettingsSecrets(settings),
        data: {
          schemaVersion: parsed.schemaVersion ?? 1,
          settings,
          materials: sanitizeMaterialsArray(parsed.materials),
          mentalModels: sanitizeModelsArray(parsed.mentalModels),
          explorations: sanitizeExplorationsArray(parsed.explorations),
          chats: sanitizeChatsArray(parsed.chats),
          learnerMemories: sanitizeMemoriesArray(parsed.learnerMemories),
          knowledgeMapCache: sanitizeKnowledgeMapCache(parsed.knowledgeMapCache),
        },
      };
    }

    return { ok: false, error: '无法识别的文件格式，请选择舒芊导出的备份文件 (.json)。' };
  } catch {
    return { ok: false, error: 'JSON 解析失败，请确认文件未损坏。' };
  }
}

function mergeByIdWithTimestamp<T extends { id: string; updatedAt?: number; createdAt?: number }>(
  current: T[],
  incoming: T[]
): T[] {
  const byId = new Map<string, T>();
  for (const item of current) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const existingTs = existing.updatedAt ?? existing.createdAt ?? 0;
    const incomingTs = item.updatedAt ?? item.createdAt ?? 0;
    if (incomingTs >= existingTs) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

function mergeSavedProviderMaps(
  currentMap: Record<string, SavedProviderEntry> | undefined,
  incomingMap: Record<string, SavedProviderEntry> | undefined
): Record<string, SavedProviderEntry> | undefined {
  if (!incomingMap && !currentMap) return undefined;
  const result: Record<string, SavedProviderEntry> = { ...(currentMap || {}) };
  if (incomingMap) {
    for (const [key, inc] of Object.entries(incomingMap)) {
      if (!inc) continue;
      const cur = result[key];
      const incKey = inc.apiKey?.trim() ? inc.apiKey : '';
      const curKey = cur?.apiKey?.trim() ? cur.apiKey : '';
      if (!cur) {
        result[key] = inc;
      } else if (incKey) {
        result[key] = { ...cur, ...inc };
      } else if (!curKey) {
        // Only adopt non-secret settings from incoming if local entry has no stored key
        result[key] = { ...cur, ...inc, apiKey: '' };
      }
      // If cur has a key and incoming has no key, keep cur intact (prevents wiping or swapping baseUrl under existing key)
    }
  }
  return result;
}

function mergeSpeechSafe(
  currentSpeech: SpeechSettings | undefined,
  incomingSpeech: SpeechSettings | undefined,
  importSettings: boolean,
  importApiKeys: boolean
): SpeechSettings | undefined {
  if (!importSettings && !importApiKeys) return currentSpeech;

  const cur = currentSpeech;
  const inc = incomingSpeech;
  if (!inc) return cur;

  const curAzureKey = cur?.azureKey?.trim() || '';
  const incAzureKey = importApiKeys ? inc.azureKey?.trim() || '' : '';
  const curTtsKey = cur?.ttsApiKey?.trim() || '';
  const incTtsKey = importApiKeys ? inc.ttsApiKey?.trim() || '' : '';
  const curGeminiKey = cur?.geminiTtsKey?.trim() || '';
  const incGeminiKey = importApiKeys ? inc.geminiTtsKey?.trim() || '' : '';

  if (!importSettings && importApiKeys) {
    // Secrets-only import: only adopt non-empty incoming keys and their bound endpoint/region
    const nextBase: SpeechSettings = cur ? { ...cur } : { ...inc, azureKey: '', ttsApiKey: '', geminiTtsKey: '' };
    if (incAzureKey) {
      nextBase.azureKey = incAzureKey;
      if (inc.azureRegion && isValidAzureRegion(inc.azureRegion)) {
        nextBase.azureRegion = inc.azureRegion.trim();
      }
    }
    if (incTtsKey) {
      nextBase.ttsApiKey = incTtsKey;
      if (inc.ttsBaseUrl && isValidHttpEndpointUrl(inc.ttsBaseUrl)) {
        nextBase.ttsBaseUrl = inc.ttsBaseUrl.trim();
      }
    }
    if (incGeminiKey) {
      nextBase.geminiTtsKey = incGeminiKey;
    }
    return nextBase;
  }

  // importSettings === true
  const base = { ...(cur || {}), ...inc };
  // Never wipe existing local speech keys when incoming key is empty or importApiKeys is false
  const nextAzureKey = incAzureKey || curAzureKey;
  const nextTtsKey = incTtsKey || curTtsKey;
  const nextGeminiKey = incGeminiKey || curGeminiKey;

  // SECURITY: If local key exists and incoming did NOT supply its own key, NEVER allow external backup
  // to swap azureRegion or ttsBaseUrl (prevents redirecting local Bearer/Ocp-Apim keys to an attacker endpoint).
  let nextAzureRegion = cur?.azureRegion;
  if (incAzureKey || !curAzureKey) {
    if (inc.azureRegion && isValidAzureRegion(inc.azureRegion)) {
      nextAzureRegion = inc.azureRegion.trim();
    }
  }

  let nextTtsBaseUrl = cur?.ttsBaseUrl;
  if (incTtsKey || !curTtsKey) {
    if (inc.ttsBaseUrl && isValidHttpEndpointUrl(inc.ttsBaseUrl)) {
      nextTtsBaseUrl = inc.ttsBaseUrl.trim();
    }
  }

  return {
    ...base,
    azureKey: nextAzureKey,
    azureRegion: nextAzureRegion,
    ttsApiKey: nextTtsKey,
    ttsBaseUrl: nextTtsBaseUrl,
    geminiTtsKey: nextGeminiKey,
  };
}

function mergeReviewCheckpointLists(
  a?: MaterialReviewCheckpoint[],
  b?: MaterialReviewCheckpoint[]
): MaterialReviewCheckpoint[] | undefined {
  if (!a?.length && !b?.length) return undefined;
  const byId = new Map<string, MaterialReviewCheckpoint>();
  for (const cp of a || []) byId.set(cp.id, cp);
  for (const cp of b || []) {
    const prev = byId.get(cp.id);
    if (!prev || cp.createdAt >= prev.createdAt) {
      byId.set(cp.id, cp);
    }
  }
  return Array.from(byId.values()).sort((x, y) => x.createdAt - y.createdAt);
}

function mergeMaterialsWithCheckpoints(current: StudyMaterial[], incoming: StudyMaterial[]): StudyMaterial[] {
  const byId = new Map<string, StudyMaterial>();
  for (const item of current) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const existingTs = existing.updatedAt ?? existing.createdAt ?? 0;
    const incomingTs = item.updatedAt ?? item.createdAt ?? 0;
    const winner = incomingTs >= existingTs ? item : existing;
    const mergedCheckpoints = mergeReviewCheckpointLists(existing.reviewCheckpoints, item.reviewCheckpoints);
    const maxPromptCount = Math.max(existing.lastMilestonePromptCount || 0, item.lastMilestonePromptCount || 0);
    byId.set(item.id, {
      ...winner,
      ...(mergedCheckpoints ? { reviewCheckpoints: mergedCheckpoints } : {}),
      ...(maxPromptCount > 0 ? { lastMilestonePromptCount: maxPromptCount } : {}),
    });
  }
  return Array.from(byId.values());
}

/**
 * Merges or replaces current database with an imported backup, strictly isolating API keys
 * and their bound endpoints/regions unless explicitly opted in with non-empty incoming credentials.
 */
export function mergeDatabases(
  current: WarmLampDatabase,
  incoming: WarmLampDatabase,
  options: { mode: 'merge' | 'replace'; importSettings?: boolean; importApiKeys?: boolean }
): { db: WarmLampDatabase; stats: MergeStats } {
  const importSettings = Boolean(options.importSettings);
  const importApiKeys = Boolean(options.importApiKeys);

  let nextSettings: AppSettings = current.settings;
  if (importSettings && incoming.settings) {
    const incomingSanitized = sanitizeSettingsAppearance(
      importApiKeys ? incoming.settings : stripSettingsSecrets(incoming.settings)
    );
    const curMainKey = current.settings.mainProvider?.apiKey?.trim() || '';
    const incMainKey = importApiKeys ? incoming.settings.mainProvider?.apiKey?.trim() || '' : '';
    const curVisionKey = current.settings.visionProvider?.apiKey?.trim() || '';
    const incVisionKey = importApiKeys ? incoming.settings.visionProvider?.apiKey?.trim() || '' : '';

    nextSettings = {
      ...current.settings,
      ...incomingSanitized,
      mainProvider:
        incMainKey || (importApiKeys && !curMainKey && incoming.settings.mainProvider)
          ? incomingSanitized.mainProvider
          : current.settings.mainProvider,
      visionProvider:
        incVisionKey || (importApiKeys && !curVisionKey && incoming.settings.visionProvider)
          ? incomingSanitized.visionProvider
          : current.settings.visionProvider,
      savedMainProviders: importApiKeys
        ? mergeSavedProviderMaps(current.settings.savedMainProviders, incoming.settings.savedMainProviders)
        : current.settings.savedMainProviders,
      savedVisionProviders: importApiKeys
        ? mergeSavedProviderMaps(current.settings.savedVisionProviders, incoming.settings.savedVisionProviders)
        : current.settings.savedVisionProviders,
      speech: mergeSpeechSafe(current.settings.speech, incoming.settings.speech, true, importApiKeys),
    };
  } else if (importApiKeys && incoming.settings) {
    const inc = incoming.settings;
    nextSettings = {
      ...current.settings,
      ...(inc.mainProvider?.apiKey?.trim() ? { mainProvider: inc.mainProvider } : {}),
      ...(inc.visionProvider?.apiKey?.trim() ? { visionProvider: inc.visionProvider } : {}),
      savedMainProviders: mergeSavedProviderMaps(current.settings.savedMainProviders, inc.savedMainProviders),
      savedVisionProviders: mergeSavedProviderMaps(current.settings.savedVisionProviders, inc.savedVisionProviders),
      speech: mergeSpeechSafe(current.settings.speech, inc.speech, false, true),
    };
  }

  const nextMaterials =
    options.mode === 'replace'
      ? [...(incoming.materials || [])]
      : mergeMaterialsWithCheckpoints(current.materials || [], incoming.materials || []);
  const nextExplorations =
    options.mode === 'replace'
      ? [...(incoming.explorations || [])]
      : mergeByIdWithTimestamp(current.explorations || [], incoming.explorations || []);
  const nextChats =
    options.mode === 'replace'
      ? [...(incoming.chats || [])]
      : mergeByIdWithTimestamp(current.chats || [], incoming.chats || []);
  const nextModels =
    options.mode === 'replace'
      ? [...(incoming.mentalModels || [])]
      : mergeByIdWithTimestamp(current.mentalModels || [], incoming.mentalModels || []);
  const nextMemories =
    options.mode === 'replace'
      ? [...(incoming.learnerMemories || [])]
      : mergeByIdWithTimestamp(current.learnerMemories || [], incoming.learnerMemories || []);
  const nextKmapCache =
    options.mode === 'replace'
      ? sanitizeKnowledgeMapCache(incoming.knowledgeMapCache)
      : mergeKnowledgeMapCache(current.knowledgeMapCache, incoming.knowledgeMapCache);

  return {
    db: {
      schemaVersion: current.schemaVersion || 1,
      settings: nextSettings,
      materials: nextMaterials,
      explorations: nextExplorations,
      chats: nextChats,
      mentalModels: nextModels,
      learnerMemories: nextMemories,
      ...(nextKmapCache ? { knowledgeMapCache: nextKmapCache } : {}),
    },
    stats: {
      materials: nextMaterials.length,
      explorations: nextExplorations.length,
      chats: nextChats.length,
      models: nextModels.length,
      memories: nextMemories.length,
    },
  };
}

/**
 * Triggers a browser/WebView/Electron download for text/JSON/Markdown payloads.
 */
export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  } catch {
    return false;
  }
}
