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
  readMedia?: (id: string) => Promise<string | null>;
  writeMedia?: (id: string, dataUrl: string) => Promise<{ ok: boolean; error?: string }>;
  writeMediaSync?: (id: string, dataUrl: string) => { ok: boolean; error?: string };
  pruneMedia?: (keepIds: string[]) => Promise<{ removed?: number }>;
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
  isKeyEncryptionAvailable?: () => Promise<boolean>;
  netStreamStart?: (params: {
    requestId: string;
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  netStreamAbort?: (requestId: string) => void;
  onNetStreamEvent?: (
    cb: (payload: {
      requestId: string;
      type: 'response' | 'chunk' | 'end' | 'error';
      status?: number;
      statusText?: string;
      headers?: Record<string, string>;
      chunkBase64?: string;
      error?: string;
    }) => void
  ) => () => void;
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
const DB_VERSION = 2;
const STORE_NAME = 'kv';
const MEDIA_STORE_NAME = 'media';
const DB_KEY = 'database_v1';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
      if (!req.result.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        req.result.createObjectStore(MEDIA_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<string | null> {
  try {
    const db = await openIdb();
    const idbVal = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
      tx.onabort = () => { db.close(); reject(tx.error); };
    });
    if (idbVal !== null) return idbVal;
    // Migrate legacy localStorage fallback only when IndexedDB is empty, then clear localStorage
    try {
      const fallback = localStorage.getItem(key);
      if (fallback !== null) {
        void idbSet(key, fallback).catch(() => {});
        return fallback;
      }
    } catch { /* Storage can be disabled. */ }
    return null;
  } catch (err) {
    if (typeof indexedDB === 'undefined' || (err instanceof DOMException && err.name === 'SecurityError')) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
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

export function createDefaultMediaBackend(): {
  read: (id: string) => Promise<string | null>;
  write: (id: string, dataUrl: string) => Promise<{ ok: boolean; error?: string }>;
  writeSync: (id: string, dataUrl: string) => { ok: boolean; error?: string };
  prune: (keepIds: string[]) => Promise<{ removed?: number } | void>;
} {
  return {
    read: async (id: string) => {
      if (isDesktopElectron() && window.warmlamp?.readMedia) {
        return window.warmlamp.readMedia(id);
      }
      if (typeof indexedDB === 'undefined') return null;
      try {
        const db = await openIdb();
        return await new Promise<string | null>((resolve, reject) => {
          const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
          const req = tx.objectStore(MEDIA_STORE_NAME).get(id);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => reject(req.error);
          tx.oncomplete = () => db.close();
          tx.onabort = () => { db.close(); reject(tx.error); };
        });
      } catch {
        return null;
      }
    },
    write: async (id: string, dataUrl: string) => {
      if (isDesktopElectron() && window.warmlamp?.writeMedia) {
        return window.warmlamp.writeMedia(id, dataUrl);
      }
      if (typeof indexedDB === 'undefined') return { ok: false, error: 'IndexedDB unavailable' };
      try {
        const db = await openIdb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
          tx.objectStore(MEDIA_STORE_NAME).put(dataUrl, id);
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || 'IndexedDB media write failed' };
      }
    },
    writeSync: (id: string, dataUrl: string) => {
      if (isDesktopElectron() && window.warmlamp?.writeMediaSync) {
        return window.warmlamp.writeMediaSync(id, dataUrl);
      }
      return { ok: false, error: 'Sync media write unavailable' };
    },
    prune: async (keepIds: string[]) => {
      if (isDesktopElectron() && window.warmlamp?.pruneMedia) {
        return window.warmlamp.pruneMedia(keepIds);
      }
      if (typeof indexedDB === 'undefined') return;
      try {
        const keep = new Set(keepIds);
        const db = await openIdb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
          const store = tx.objectStore(MEDIA_STORE_NAME);
          const keysReq = store.getAllKeys();
          keysReq.onsuccess = () => {
            for (const key of keysReq.result || []) {
              if (typeof key === 'string' && !keep.has(key)) {
                store.delete(key);
              }
            }
          };
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        });
      } catch {
        // Non-fatal orphan prune
      }
    },
  };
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

function decodeBase64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Unified HTTP/HTTPS fetch that routes via Electron main-process IPC streaming proxy on Desktop
 * (allowing `webSecurity: true` + CSP while supporting third-party AI/TTS endpoints without CORS issues),
 * and falls back to `globalThis.fetch` on Web / Capacitor / Node tests.
 */
export async function appFetch(input: string, init?: RequestInit): Promise<Response> {
  const url = String(input || '').trim();
  const bridge = typeof window !== 'undefined' ? window.warmlamp : undefined;
  if (!bridge?.isElectron || !bridge.netStreamStart || !bridge.onNetStreamEvent) {
    return globalThis.fetch(url, init);
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new TypeError(`Invalid URL: ${url}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return globalThis.fetch(url, init);
  }

  const signal = init?.signal;
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const reqHeaders: Record<string, string> = {};
  if (init?.headers) {
    if (init.headers instanceof Headers) {
      init.headers.forEach((v, k) => {
        reqHeaders[k] = v;
      });
    } else if (Array.isArray(init.headers)) {
      for (const [k, v] of init.headers) {
        reqHeaders[k] = String(v);
      }
    } else {
      for (const [k, v] of Object.entries(init.headers)) {
        if (v !== undefined) reqHeaders[k] = String(v);
      }
    }
  }

  const bodyStr = typeof init?.body === 'string' ? init.body : undefined;
  const method = (init?.method || 'GET').toUpperCase();
  const requestId = `net_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
    let unsub: (() => void) | null = null;

    const cleanup = () => {
      if (unsub) {
        unsub();
        unsub = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const onAbort = () => {
      bridge.netStreamAbort?.(requestId);
      const abortErr = new DOMException('Aborted', 'AbortError');
      if (!settled) {
        settled = true;
        cleanup();
        reject(abortErr);
      } else {
        try {
          streamController?.error(abortErr);
        } catch {
          // ignore
        }
        cleanup();
      }
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    unsub = bridge.onNetStreamEvent!((evt) => {
      if (evt.requestId !== requestId) return;
      if (evt.type === 'response') {
        if (settled) return;
        settled = true;
        const readable = new ReadableStream<Uint8Array>({
          start(c) {
            streamController = c;
          },
          cancel() {
            bridge.netStreamAbort?.(requestId);
            cleanup();
          },
        });
        const resp = new Response(readable, {
          status: evt.status || 200,
          statusText: evt.statusText || '',
          headers: evt.headers || {},
        });
        resolve(resp);
      } else if (evt.type === 'chunk') {
        if (evt.chunkBase64 && streamController) {
          try {
            streamController.enqueue(decodeBase64ToUint8Array(evt.chunkBase64));
          } catch {
            // ignore
          }
        }
      } else if (evt.type === 'end') {
        try {
          streamController?.close();
        } catch {
          // ignore
        }
        cleanup();
      } else if (evt.type === 'error') {
        const errObj =
          evt.error === 'AbortError'
            ? new DOMException('Aborted', 'AbortError')
            : new Error(evt.error || 'Network request failed');
        if (!settled) {
          settled = true;
          cleanup();
          reject(errObj);
        } else {
          try {
            streamController?.error(errObj);
          } catch {
            // ignore
          }
          cleanup();
        }
      }
    });

    bridge
      .netStreamStart!({
        requestId,
        url,
        method,
        headers: reqHeaders,
        body: bodyStr,
      })
      .then((res) => {
        if (!res.ok && !settled) {
          settled = true;
          cleanup();
          reject(new Error(res.error || 'Network stream start failed'));
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err);
        }
      });
  });
}
