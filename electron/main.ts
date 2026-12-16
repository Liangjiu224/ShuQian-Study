import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, session, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { LocalTtsManager, LocalTtsPackId } from './local-tts';
import { LanSyncServer } from './lan-sync-server';

const STORE_FILENAME = 'warmlamp-data.json';
const DATA_DIR_CONFIG = 'data-dir.json';

let cachedDataDir: string | null = null;

function isDirWritable(dirPath: string): boolean {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const probe = path.join(dirPath, `.wl-probe-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

function getDefaultNonCDataDir(): string {
  // Keep automated isolated E2E runs strictly inside their temp --user-data-dir
  if (process.argv.some((a) => a.startsWith('--user-data-dir'))) {
    return app.getPath('userData');
  }

  if (process.platform === 'win32') {
    const sysDrive = (process.env.SystemDrive || 'C:').slice(0, 2).toUpperCase();
    const candidates: string[] = [];

    // 1. Prefer the drive where the app executable is installed if it is not the system drive
    const exeDrive = path.parse(process.execPath).root.slice(0, 2).toUpperCase();
    if (/^[A-Z]:$/.test(exeDrive) && exeDrive !== sysDrive) {
      candidates.push(exeDrive);
    }

    // 2. Check D: first, then E:..Z:
    for (const letter of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
      const drv = `${letter}:`;
      if (drv !== sysDrive && !candidates.includes(drv)) {
        candidates.push(drv);
      }
    }

    for (const drv of candidates) {
      const root = `${drv}\\`;
      try {
        if (!fs.existsSync(root)) continue;
        const target = path.join(root, 'ShuQianData');
        if (isDirWritable(target)) return target;
      } catch {
        // Skip optical / unmounted / restricted drives
      }
    }
  }

  return app.getPath('userData');
}

function migrateLegacyStoreIfNeeded(targetDir: string): void {
  const targetFile = path.join(targetDir, STORE_FILENAME);
  if (fs.existsSync(targetFile)) return;
  if (process.argv.some((a) => a.startsWith('--user-data-dir'))) return;

  const appData = app.getPath('appData');
  const legacyCandidates = [
    path.join(appData, '舒芊', STORE_FILENAME),
    path.join(appData, 'warmlamp-study', STORE_FILENAME),
    path.join(app.getPath('userData'), STORE_FILENAME),
  ].filter((p) => path.resolve(p) !== path.resolve(targetFile));

  let newestFile: string | null = null;
  let newestMtime = -1;
  for (const fp of legacyCandidates) {
    try {
      const st = fs.statSync(fp);
      if (st.isFile() && st.size > 2 && st.mtimeMs > newestMtime) {
        newestMtime = st.mtimeMs;
        newestFile = fp;
      }
    } catch {
      // Ignore missing legacy locations
    }
  }

  if (newestFile) {
    try {
      fs.mkdirSync(targetDir, { recursive: true });
      fs.copyFileSync(newestFile, targetFile);
    } catch {
      // Non-fatal: will start fresh or retry
    }
  }
}

function getDataDir(): string {
  if (cachedDataDir) return cachedDataDir;

  const cfgPath = path.join(app.getPath('userData'), DATA_DIR_CONFIG);
  if (!process.argv.some((a) => a.startsWith('--user-data-dir'))) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { dataDir?: string };
        if (parsed.dataDir && isDirWritable(parsed.dataDir)) {
          cachedDataDir = parsed.dataDir;
          migrateLegacyStoreIfNeeded(cachedDataDir);
          return cachedDataDir;
        }
      }
    } catch {
      // Fallback to default non-C directory
    }
  }

  cachedDataDir = getDefaultNonCDataDir();
  fs.mkdirSync(cachedDataDir, { recursive: true });
  migrateLegacyStoreIfNeeded(cachedDataDir);
  return cachedDataDir;
}

function setCustomDataDir(newDir: string): { ok: boolean; path?: string; error?: string } {
  try {
    const resolved = path.resolve(newDir);
    if (!isDirWritable(resolved)) {
      return { ok: false, error: '所选目录无法写入，请换一个本地文件夹。' };
    }
    const prevDir = getDataDir();
    const prevFile = path.join(prevDir, STORE_FILENAME);
    const nextFile = path.join(resolved, STORE_FILENAME);
    if (path.resolve(prevDir) !== resolved && fs.existsSync(prevFile)) {
      fs.copyFileSync(prevFile, nextFile);
    }
    const cfgDir = app.getPath('userData');
    fs.mkdirSync(cfgDir, { recursive: true });
    fs.writeFileSync(path.join(cfgDir, DATA_DIR_CONFIG), JSON.stringify({ dataDir: resolved }, null, 2), 'utf-8');
    cachedDataDir = resolved;
    return { ok: true, path: resolved };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

function getStoreFilePath(): string {
  const dir = getDataDir();
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, STORE_FILENAME);
}

function writeStore(json: string) {
  let tmpPath: string | undefined;
  try {
    const filePath = getStoreFilePath();
    tmpPath = filePath + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmpPath, json, { encoding: 'utf8', mode: 0o600, flush: true });
    fs.renameSync(tmpPath, filePath);
    return { ok: true };
  } catch (err) {
    // Keep the original error even when permissions also prevent temporary-file cleanup.
    try { if (tmpPath) fs.rmSync(tmpPath, { force: true }); } catch { /* Retry on the next save. */ }
    return { ok: false, error: (err as Error).message };
  }
}

let mainWindow: BrowserWindow | null = null;

const SAFE_EXTERNAL_HOST_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/i;

function isSafeExternalHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return SAFE_EXTERNAL_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

function createMainWindow(): void {
  const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
  const devOrigin = isDev && process.env.VITE_DEV_SERVER_URL ? new URL(process.env.VITE_DEV_SERVER_URL).origin : null;
  const distIndexPath = path.join(__dirname, '../dist/index.html');
  const isAllowedAppUrl = (url: string): boolean => {
    if (!url) return false;
    if (devOrigin && url.startsWith(devOrigin)) return true;
    return url.startsWith('file://') && url.toLowerCase().includes('dist/index.html');
  };
  const loadAppEntry = (win: BrowserWindow | null) => {
    if (!win || win.isDestroyed()) return;
    if (isDev && process.env.VITE_DEV_SERVER_URL) {
      void win.loadURL(process.env.VITE_DEV_SERVER_URL);
    } else {
      void win.loadFile(distIndexPath);
    }
  };

  const icoPath = path.join(__dirname, '../build-assets/icon.ico');
  const pngPath = path.join(__dirname, '../build-assets/icon.png');
  const windowIcon = fs.existsSync(icoPath)
    ? nativeImage.createFromPath(icoPath)
    : fs.existsSync(pngPath)
      ? nativeImage.createFromPath(pngPath)
      : undefined;
  mainWindow = new BrowserWindow({
    width: 1340,
    height: 860,
    minWidth: 920,
    minHeight: 620,
    frame: false,
    backgroundColor: '#F6EFE4',
    title: '舒芊 · ShuQian',
    icon: windowIcon && !windowIcon.isEmpty() ? windowIcon : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // Allow calling user-configured third-party/public AI API endpoints without browser CORS rejection
      webSecurity: false,
    },
  });

  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximize-changed', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximize-changed', false);
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isAllowedAppUrl(url)) return;
    event.preventDefault();
    if (isSafeExternalHttpUrl(url)) shell.openExternal(url).catch(() => {});
  });

  mainWindow.webContents.on('did-navigate', (_event, url) => {
    if (!isAllowedAppUrl(url)) {
      loadAppEntry(mainWindow);
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && errorCode !== -3 && !isAllowedAppUrl(validatedURL)) {
      loadAppEntry(mainWindow);
    }
  });

  mainWindow.webContents.on('render-process-gone', () => {
    loadAppEntry(mainWindow);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalHttpUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  loadAppEntry(mainWindow);
}

if (process.platform === 'win32') {
  // Fresh AppUserModelId ensures Windows Taskbar binds cleanly to the new Golden Ginkgo Leaf icon
  app.setAppUserModelId('com.shuqian.study');
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.whenReady().then(onReady);
}

let activeOAuthCancel: (() => void) | null = null;

function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function startOpenRouterPkceAuth(): Promise<{ ok: boolean; apiKey?: string; error?: string; canceled?: boolean }> {
  // Cancel any prior pending auth flow cleanly
  if (activeOAuthCancel) {
    activeOAuthCancel();
    activeOAuthCancel = null;
  }

  const codeVerifier = toBase64Url(crypto.randomBytes(32));
  const codeChallenge = toBase64Url(crypto.createHash('sha256').update(codeVerifier).digest());

  return new Promise((resolve) => {
    let settled = false;
    let timeoutHandle: NodeJS.Timeout | null = null;

    const finish = (result: { ok: boolean; apiKey?: string; error?: string; canceled?: boolean }) => {
      if (settled) return;
      settled = true;
      if (timeoutHandle) clearTimeout(timeoutHandle);
      activeOAuthCancel = null;
      try { server.close(); } catch { /* ignore */ }
      resolve(result);
    };

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const code = reqUrl.searchParams.get('code') || '';
        if (!code) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<meta charset="utf-8"><body style="font-family:sans-serif;padding:40px;background:#F6EFE4;color:#2D241D;"><h2>未收到授权码</h2><p>请回到「舒芊」重试。</p></body>');
          finish({ ok: false, error: '未收到 OpenRouter 授权码，请重试。' });
          return;
        }

        const exchangeRes = await fetch('https://openrouter.ai/api/v1/auth/keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            code_verifier: codeVerifier,
            code_challenge_method: 'S256',
          }),
        });

        const payload = (await exchangeRes.json().catch(() => ({}))) as { key?: string; error?: { message?: string } };
        if (!exchangeRes.ok || !payload.key) {
          const msg = payload?.error?.message || `密钥交换失败 (HTTP ${exchangeRes.status})`;
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<meta charset="utf-8"><body style="font-family:sans-serif;padding:40px;background:#F6EFE4;color:#2D241D;"><h2>获取密钥失败</h2><p>${msg}</p></body>`);
          finish({ ok: false, error: msg });
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<!doctype html><meta charset="utf-8"><title>舒芊 · 授权成功</title>' +
          '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F6EFE4;color:#2D241D;font-family:\'Microsoft YaHei UI\',sans-serif;">' +
          '<div style="max-width:440px;padding:30px 34px;border-radius:18px;background:#FFFCF6;border:2px solid #886A4A;border-left:5px solid #B4603E;box-shadow:4px 5px 0 rgba(162,136,102,0.28);text-align:center;">' +
          '<div style="font-size:32px;margin-bottom:8px;">🍂</div>' +
          '<h2 style="margin:0 0 10px;font-size:20px;">授权成功！密钥已自动填回「舒芊」</h2>' +
          '<p style="margin:0;font-size:14px;color:#665749;line-height:1.7;">现在可以安全关闭此页面，回到舒芊直接开始免费伴学。</p>' +
          '</div></body>',
        );

        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.focus();
        }
        finish({ ok: true, apiKey: payload.key });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        try {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Exchange failed: ' + msg);
        } catch { /* ignore */ }
        finish({ ok: false, error: `连接 OpenRouter 交换密钥失败：${msg}` });
      }
    });

    server.on('error', (err) => {
      finish({ ok: false, error: `启动本机回调服务失败：${err.message}` });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        finish({ ok: false, error: '无法获取本机回调端口' });
        return;
      }
      const callbackUrl = `http://127.0.0.1:${addr.port}/callback`;
      const authUrl =
        `https://openrouter.ai/auth?callback_url=${encodeURIComponent(callbackUrl)}` +
        `&code_challenge=${encodeURIComponent(codeChallenge)}` +
        `&code_challenge_method=S256`;

      activeOAuthCancel = () => finish({ ok: false, canceled: true });
      timeoutHandle = setTimeout(() => {
        finish({ ok: false, error: '等待浏览器授权超时（3 分钟），可随时重新点击获取。' });
      }, 180_000);

      shell.openExternal(authUrl).catch((err) => {
        finish({ ok: false, error: `无法打开系统浏览器：${err?.message || err}` });
      });
    });
  });
}

function onReady() {
  // Ensure clean UTF-8 responses and smooth streaming
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(permission === 'clipboard-read' || permission === 'clipboard-sanitized-write');
  });

  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('store:path', () => getDataDir());
  ipcMain.handle('store:choose-dir', async () => {
    if (!mainWindow) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择学习记录保存目录',
      defaultPath: getDataDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return setCustomDataDir(result.filePaths[0]);
  });

  ipcMain.handle('store:read', () => {
    const filePath = getStoreFilePath();
    try {
      return fs.readFileSync(filePath, 'utf-8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  });

  ipcMain.handle('store:write', (_event, json: string) => writeStore(json));
  ipcMain.on('store:flush', (event, json: string) => {
    event.returnValue = writeStore(json);
  });

  ipcMain.handle('files:pick', async () => {
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择试卷图片或学习文档',
      properties: ['openFile'],
      filters: [
        { name: '学习资料 (图片/PDF/Word/文本)', extensions: ['png', 'jpg', 'jpeg', 'webp', 'pdf', 'docx', 'txt', 'md'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    return Promise.all(result.filePaths.map(async (fp) => ({
      name: path.basename(fp),
      mime: '',
      base64: (await fs.promises.readFile(fp)).toString('base64'),
    })));
  });

  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  ipcMain.handle('window:is-maximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.on('shell:open-external', (_e, url: string) => {
    if (isSafeExternalHttpUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
  });
  ipcMain.on('shell:open-data-folder', () => {
    shell.openPath(getDataDir()).catch(() => {});
  });
  ipcMain.handle('clipboard:read-text', () => {
    try {
      return clipboard.readText() || '';
    } catch {
      return '';
    }
  });
  ipcMain.handle('web:fetch-article', async (_event, rawUrl: string) => {
    try {
      const target = String(rawUrl || '').trim();
      if (!isSafeExternalHttpUrl(target)) {
        return { ok: false, error: '仅支持 http:// 或 https:// 网页链接。' };
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 14000);
      try {
        const res = await fetch(target, {
          signal: ctrl.signal,
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          },
        });
        if (!res.ok) {
          return { ok: false, error: `目标网页返回状态码 HTTP ${res.status}` };
        }
        const contentType = res.headers.get('content-type') || '';
        const text = await res.text();
        return {
          ok: true,
          html: text.slice(0, 1_800_000),
          finalUrl: res.url || target,
          contentType,
        };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      const msg = (err as Error)?.name === 'AbortError' ? '抓取网页超时（超过 14 秒）' : (err as Error)?.message || '抓取网页失败';
      return { ok: false, error: msg };
    }
  });
  ipcMain.handle('auth:openrouter-pkce', () => startOpenRouterPkceAuth());
  ipcMain.on('auth:openrouter-pkce-cancel', () => {
    if (activeOAuthCancel) {
      activeOAuthCancel();
      activeOAuthCancel = null;
    }
  });

  // Plan A Local Sherpa-ONNX Neural TTS + Plan B Persistent Audio Cache IPC
  const ttsManager = new LocalTtsManager(getDataDir, (payload) => {
    mainWindow?.webContents.send('tts:download-progress', payload);
  });

  ipcMain.handle('tts:local-runtime', () => ttsManager.isRuntimeAvailable());
  ipcMain.handle('tts:local-list', () => ttsManager.listPacks());
  ipcMain.handle('tts:local-download', (_e, packId: LocalTtsPackId) => ttsManager.downloadPack(packId));
  ipcMain.on('tts:local-cancel', (_e, packId: LocalTtsPackId) => ttsManager.cancelDownload(packId));
  ipcMain.handle('tts:local-import', async (_e, packId: LocalTtsPackId) => {
    if (!mainWindow) return { ok: false, canceled: true };
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '选择本地 Sherpa-ONNX 语音包 (.tar.bz2)',
      properties: ['openFile'],
      filters: [{ name: 'Sherpa-ONNX 语音包 (.tar.bz2)', extensions: ['bz2', 'tar'] }],
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
    return ttsManager.importPackArchive(packId, picked.filePaths[0]);
  });
  ipcMain.handle('tts:local-delete', (_e, packId: LocalTtsPackId) => ttsManager.deletePack(packId));
  ipcMain.handle(
    'tts:local-synthesize',
    (_e, params: { packId: LocalTtsPackId; text: string; lang?: string; speed?: number; sid?: number }) =>
      ttsManager.synthesize(params)
  );
  ipcMain.handle('tts:cache-read', (_e, key: string) => ttsManager.readCache(key));
  ipcMain.handle('tts:cache-write', (_e, key: string, base64: string, mime: string) => {
    ttsManager.writeCache(key, base64, mime);
    return { ok: true };
  });
  ipcMain.handle('tts:cache-stats', () => ttsManager.getCacheStats());
  ipcMain.handle('tts:cache-clear', () => ttsManager.clearCache());

  // 100% Local LAN Wi-Fi QR Dual-Device Sync IPC
  const lanSyncServer = new LanSyncServer();

  ipcMain.handle(
    'lan-sync:start',
    async (_e, params: { backupJson: string; ttlMs?: number }) => {
      try {
        const status = await lanSyncServer.start({
          backupJson: String(params?.backupJson || ''),
          appVersion: app.getVersion(),
          ttlMs: typeof params?.ttlMs === 'number' ? params.ttlMs : undefined,
          onPeerMerged: (mergedBackupJson) => {
            mainWindow?.webContents.send('lan-sync:peer-merged', {
              backupJson: mergedBackupJson,
              receivedAt: Date.now(),
            });
          },
        });
        return { ok: true, status };
      } catch (err) {
        return { ok: false, error: (err as Error)?.message || '启动局域网同步口失败' };
      }
    }
  );
  ipcMain.handle('lan-sync:update', (_e, backupJson: string) => {
    lanSyncServer.updateSnapshot(String(backupJson || ''));
    return { ok: true, status: lanSyncServer.getStatus() };
  });
  ipcMain.handle('lan-sync:stop', async () => {
    await lanSyncServer.stop();
    return { ok: true, status: lanSyncServer.getStatus() };
  });
  ipcMain.handle('lan-sync:status', () => lanSyncServer.getStatus());

  app.on('before-quit', () => {
    ttsManager.unloadAll();
    void lanSyncServer.stop();
  });

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
