import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('warmlamp', {
  isElectron: true,
  platform: process.platform,
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  getDataPath: () => ipcRenderer.invoke('store:path'),
  chooseDataDir: () => ipcRenderer.invoke('store:choose-dir'),
  readStore: () => ipcRenderer.invoke('store:read'),
  writeStore: (json: string) => ipcRenderer.invoke('store:write', json),
  flushStore: (json: string) => ipcRenderer.sendSync('store:flush', json),
  readMedia: (id: string) => ipcRenderer.invoke('media:read', id),
  writeMedia: (id: string, dataUrl: string) => ipcRenderer.invoke('media:write', id, dataUrl),
  writeMediaSync: (id: string, dataUrl: string) => ipcRenderer.sendSync('media:write-sync', id, dataUrl),
  pruneMedia: (keepIds: string[]) => ipcRenderer.invoke('media:prune', keepIds),
  pickFiles: () => ipcRenderer.invoke('files:pick'),
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  windowClose: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onMaximizeChange: (cb: (maximized: boolean) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, val: boolean) => cb(val);
    ipcRenderer.on('window:maximize-changed', listener);
    return () => ipcRenderer.removeListener('window:maximize-changed', listener);
  },
  openExternal: (url: string) => ipcRenderer.send('shell:open-external', url),
  openDataFolder: () => ipcRenderer.send('shell:open-data-folder'),
  readClipboardText: () => ipcRenderer.invoke('clipboard:read-text'),
  fetchWebPage: (url: string) => ipcRenderer.invoke('web:fetch-article', url),
  startOpenRouterPkce: () => ipcRenderer.invoke('auth:openrouter-pkce'),
  cancelOpenRouterPkce: () => ipcRenderer.send('auth:openrouter-pkce-cancel'),
  localTtsRuntime: () => ipcRenderer.invoke('tts:local-runtime'),
  localTtsListPacks: () => ipcRenderer.invoke('tts:local-list'),
  localTtsDownloadPack: (packId: string) => ipcRenderer.invoke('tts:local-download', packId),
  localTtsCancelDownload: (packId: string) => ipcRenderer.send('tts:local-cancel', packId),
  localTtsImportPack: (packId: string) => ipcRenderer.invoke('tts:local-import', packId),
  localTtsDeletePack: (packId: string) => ipcRenderer.invoke('tts:local-delete', packId),
  localTtsSynthesize: (params: { packId: string; text: string; lang?: string; speed?: number; sid?: number }) =>
    ipcRenderer.invoke('tts:local-synthesize', params),
  onLocalTtsProgress: (
    cb: (payload: { packId: string; progress: number; statusText: string; installing: boolean }) => void
  ) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: { packId: string; progress: number; statusText: string; installing: boolean }
    ) => cb(payload);
    ipcRenderer.on('tts:download-progress', listener);
    return () => ipcRenderer.removeListener('tts:download-progress', listener);
  },
  ttsCacheRead: (key: string) => ipcRenderer.invoke('tts:cache-read', key),
  ttsCacheWrite: (key: string, base64: string, mime: string) =>
    ipcRenderer.invoke('tts:cache-write', key, base64, mime),
  ttsCacheStats: () => ipcRenderer.invoke('tts:cache-stats'),
  ttsCacheClear: () => ipcRenderer.invoke('tts:cache-clear'),
  isKeyEncryptionAvailable: () => ipcRenderer.invoke('security:key-encryption-available'),
  netStreamStart: (params: {
    requestId: string;
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: string;
  }) => ipcRenderer.invoke('net:stream-start', params),
  netStreamAbort: (requestId: string) => ipcRenderer.send('net:stream-abort', requestId),
  onNetStreamEvent: (
    cb: (payload: {
      requestId: string;
      type: 'response' | 'chunk' | 'end' | 'error';
      status?: number;
      statusText?: string;
      headers?: Record<string, string>;
      chunkBase64?: string;
      error?: string;
    }) => void
  ) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: {
        requestId: string;
        type: 'response' | 'chunk' | 'end' | 'error';
        status?: number;
        statusText?: string;
        headers?: Record<string, string>;
        chunkBase64?: string;
        error?: string;
      }
    ) => cb(payload);
    ipcRenderer.on('net:stream-event', listener);
    return () => ipcRenderer.removeListener('net:stream-event', listener);
  },
  lanSyncStart: (params: { backupJson: string; ttlMs?: number }) =>
    ipcRenderer.invoke('lan-sync:start', params),
  lanSyncUpdate: (backupJson: string) => ipcRenderer.invoke('lan-sync:update', backupJson),
  lanSyncStop: () => ipcRenderer.invoke('lan-sync:stop'),
  lanSyncStatus: () => ipcRenderer.invoke('lan-sync:status'),
  onLanSyncPeerMerged: (cb: (payload: { backupJson: string; receivedAt: number }) => void) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      payload: { backupJson: string; receivedAt: number }
    ) => cb(payload);
    ipcRenderer.on('lan-sync:peer-merged', listener);
    return () => ipcRenderer.removeListener('lan-sync:peer-merged', listener);
  },
});
