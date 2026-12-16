/**
 * Cross-platform runtime bridge.
 * Automatically routes persistence, window controls, and external links
 * to Electron IPC on desktop, or Capacitor/IndexedDB-localStorage on mobile/web.
 */

export interface ElectronBridge {
  isElectron: true;
  platform: string;
  getAppVersion: () => Promise<string>;
  getDataPath: () => Promise<string>;
  chooseDataDir?: () => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  readStore: () => Promise<string | null>;
  writeStore: (json: string) => Promise<{ ok: boolean; error?: string }>;
  flushStore: (json: string) => { ok: boolean; error?: string };
  pickFiles: () => Promise<{ name: string; mime: string; base64: string }[]>;
  windowMinimize: () => void;
  windowToggleMaximize: () => void;
  windowClose: () => void;
  isMaximized: () => Promise<boolean>;
  onMaximizeChange: (cb: (maximized: boolean) => void) => () => void;
  openExternal: (url: string) => void;
  openDataFolder: () => void;
  readClipboardText?: () => Promise<string>;
  fetchWebPage?: (url: string) => Promise<{
    ok: boolean;
    html?: string;
    finalUrl?: string;
    contentType?: string;
    error?: string;
  }>;
  startOpenRouterPkce?: () => Promise<{ ok: boolean; apiKey?: string; error?: string; canceled?: boolean }>;
  cancelOpenRouterPkce?: () => void;
  localTtsRuntime?: () => Promise<{ ok: boolean; error?: string }>;
  localTtsListPacks?: () => Promise<
    Array<{
      id: 'kokoro-zh-en' | 'supertonic-3';
      name: string;
      shortName: string;
      engine: 'kokoro' | 'supertonic';
      folderName: string;
      sizeMB: number;
      languages: string[];
      langSummary: string;
      license: string;
      downloadUrl: string;
      defaultSid: number;
      speakers: Array<{ sid: number; label: string }>;
      installed: boolean;
      installing: boolean;
      progress: number;
      statusText: string;
      diskSizeMB?: number;
      modelDir: string;
    }>
  >;
  localTtsDownloadPack?: (packId: string) => Promise<{ ok: boolean; error?: string }>;
  localTtsCancelDownload?: (packId: string) => void;
  localTtsImportPack?: (packId: string) => Promise<{ ok: boolean; canceled?: boolean; error?: string }>;
  localTtsDeletePack?: (packId: string) => Promise<{ ok: boolean; error?: string }>;
  localTtsSynthesize?: (params: {
    packId: string;
    text: string;
    lang?: string;
    speed?: number;
    sid?: number;
  }) => Promise<{ ok: boolean; wavBase64?: string; sampleRate?: number; durationSec?: number; error?: string }>;
  onLocalTtsProgress?: (
    cb: (payload: { packId: string; progress: number; statusText: string; installing: boolean }) => void
  ) => () => void;
  ttsCacheRead?: (key: string) => Promise<{ base64: string; mime: string } | null>;
  ttsCacheWrite?: (key: string, base64: string, mime: string) => Promise<{ ok: boolean }>;
  ttsCacheStats?: () => Promise<{ count: number; sizeMB: number }>;
  ttsCacheClear?: () => Promise<{ ok: boolean }>;
  lanSyncStart?: (params: { backupJson: string; ttlMs?: number }) => Promise<{
    ok: boolean;
    status?: {
      running: boolean;
      port: number;
      token: string;
      urls: string[];
      primaryUrl: string;
      expiresAt: number;
      lastSyncedAt?: number;
      syncCount: number;
    };
    error?: string;
  }>;
  lanSyncUpdate?: (backupJson: string) => Promise<{ ok: boolean }>;
  lanSyncStop?: () => Promise<{ ok: boolean }>;
  lanSyncStatus?: () => Promise<{
    running: boolean;
    port: number;
    token: string;
    urls: string[];
    primaryUrl: string;
    expiresAt: number;
    lastSyncedAt?: number;
    syncCount: number;
  }>;
  onLanSyncPeerMerged?: (
    cb: (payload: { backupJson: string; receivedAt: number }) => void
  ) => () => void;
}

declare global {
  interface Window {
    warmlamp?: ElectronBridge;
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }
}

const DB_NAME = 'warmlamp_study_db';
const STORE_NAME = 'kv';
const DB_KEY = 'database_v1';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<string | null> {
  try {
    const fallback = localStorage.getItem(key);
    if (fallback !== null) return fallback;
  } catch { /* IndexedDB may still be available. */ }
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
      tx.onabort = () => { db.close(); reject(tx.error); };
    });
  } catch (err) {
    if (typeof indexedDB === 'undefined' || (err instanceof DOMException && err.name === 'SecurityError')) {
      return localStorage.getItem(key);
    }
    throw err;
  }
}

async function idbSet(key: string, val: string): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    });
  } catch {
    localStorage.setItem(key, val);
    return;
  }
  try { localStorage.removeItem(key); } catch { /* Storage can be disabled. */ }
}

export function isDesktopElectron(): boolean {
  return typeof window !== 'undefined' && Boolean(window.warmlamp?.isElectron);
}

export function isMobileNative(): boolean {
  return typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
}

export async function loadRawDatabase(): Promise<string | null> {
  if (isDesktopElectron() && window.warmlamp) {
    return window.warmlamp.readStore();
  }
  return idbGet(DB_KEY);
}

export async function saveRawDatabase(json: string): Promise<void> {
  if (isDesktopElectron() && window.warmlamp) {
    const res = await window.warmlamp.writeStore(json);
    if (!res.ok) {
      throw new Error(res.error || '写入学习记录失败');
    }
    return;
  }
  await idbSet(DB_KEY, json);
}

export async function getDataLocationLabel(): Promise<string> {
  if (isDesktopElectron() && window.warmlamp) {
    return window.warmlamp.getDataPath();
  }
  return isMobileNative() ? '设备本地安全存储 (App Sandbox)' : '本地离线数据库 (IndexedDB)';
}
