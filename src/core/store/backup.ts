import type { AppSettings, WarmLampDatabase } from '../types';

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
 */
export function parseDatabaseBackup(
  rawJson: string
):
  | { ok: true; data: WarmLampDatabase; exportedAt?: number; includesApiKeys?: boolean }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<BackupEnvelope> & Partial<WarmLampDatabase>;
    if (parsed && parsed.format === 'shuqian-backup-v1' && parsed.data) {
      const d = parsed.data;
      if (!Array.isArray(d.materials) || !Array.isArray(d.mentalModels)) {
        return { ok: false, error: '备份文件中缺少必要的书桌/模型数据结构。' };
      }
      return {
        ok: true,
        exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : undefined,
        includesApiKeys: Boolean(parsed.includesApiKeys),
        data: {
          schemaVersion: d.schemaVersion ?? 1,
          settings: d.settings,
          materials: d.materials,
          mentalModels: d.mentalModels,
          explorations: Array.isArray(d.explorations) ? d.explorations : [],
          chats: Array.isArray(d.chats) ? d.chats : [],
          learnerMemories: Array.isArray(d.learnerMemories) ? d.learnerMemories : [],
        },
      };
    }

    if (parsed && Array.isArray(parsed.materials) && Array.isArray(parsed.mentalModels) && parsed.settings) {
      return {
        ok: true,
        includesApiKeys: Boolean(parsed.settings?.mainProvider?.apiKey),
        data: {
          schemaVersion: parsed.schemaVersion ?? 1,
          settings: parsed.settings,
          materials: parsed.materials,
          mentalModels: parsed.mentalModels,
          explorations: Array.isArray(parsed.explorations) ? parsed.explorations : [],
          chats: Array.isArray(parsed.chats) ? parsed.chats : [],
          learnerMemories: Array.isArray(parsed.learnerMemories) ? parsed.learnerMemories : [],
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

/**
 * Merges or replaces current database with an imported backup, preserving local API keys
 * unless explicitly opted in.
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
    const incomingSanitized = importApiKeys ? incoming.settings : stripSettingsSecrets(incoming.settings);
    nextSettings = {
      ...current.settings,
      ...incomingSanitized,
      mainProvider:
        importApiKeys && incoming.settings.mainProvider?.apiKey?.trim()
          ? incoming.settings.mainProvider
          : current.settings.mainProvider,
      visionProvider:
        importApiKeys && incoming.settings.visionProvider?.apiKey?.trim()
          ? incoming.settings.visionProvider
          : current.settings.visionProvider,
      savedMainProviders: importApiKeys
        ? { ...(current.settings.savedMainProviders || {}), ...(incoming.settings.savedMainProviders || {}) }
        : current.settings.savedMainProviders,
      savedVisionProviders: importApiKeys
        ? { ...(current.settings.savedVisionProviders || {}), ...(incoming.settings.savedVisionProviders || {}) }
        : current.settings.savedVisionProviders,
      speech:
        importApiKeys && incoming.settings.speech
          ? incoming.settings.speech
          : current.settings.speech
            ? {
                ...(incomingSanitized.speech || current.settings.speech),
                azureKey: current.settings.speech.azureKey || '',
                ttsApiKey: current.settings.speech.ttsApiKey || '',
                geminiTtsKey: current.settings.speech.geminiTtsKey || '',
              }
            : incomingSanitized.speech,
    };
  } else if (importApiKeys && incoming.settings?.mainProvider?.apiKey?.trim()) {
    nextSettings = {
      ...current.settings,
      mainProvider: incoming.settings.mainProvider,
    };
  }

  const nextMaterials =
    options.mode === 'replace'
      ? [...(incoming.materials || [])]
      : mergeByIdWithTimestamp(current.materials || [], incoming.materials || []);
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

  return {
    db: {
      schemaVersion: current.schemaVersion || 1,
      settings: nextSettings,
      materials: nextMaterials,
      explorations: nextExplorations,
      chats: nextChats,
      mentalModels: nextModels,
      learnerMemories: nextMemories,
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
