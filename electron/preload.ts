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
});
