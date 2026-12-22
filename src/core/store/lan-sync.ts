import QRCode from 'qrcode';
import { isMobileNative } from '../platform';
import { appFetch } from '../platform';
import type { WarmLampDatabase } from '../types';
import {
  createDatabaseBackupJson,
  mergeDatabases,
  MergeStats,
  parseDatabaseBackup,
} from './backup';

export interface ParsedLanSyncTarget {
  syncUrl: string;
  hostLabel: string;
  token: string;
}

export interface LanSyncDeltaStats {
  materials: number;
  explorations: number;
  chats: number;
  models: number;
  memories: number;
}

export interface LanSyncTransportResponse {
  status: number;
  data: unknown;
}

export interface LanSyncTransport {
  getJson: (url: string, headers: Record<string, string>) => Promise<LanSyncTransportResponse>;
  postJson: (
    url: string,
    headers: Record<string, string>,
    body: Record<string, unknown>
  ) => Promise<LanSyncTransportResponse>;
}

export interface LanTwoWaySyncResult {
  ok: true;
  mergedDb: WarmLampDatabase;
  stats: MergeStats;
  delta: LanSyncDeltaStats;
  pushedBack: boolean;
  hostLabel: string;
}

export function isPrivateLanHost(hostname: string): boolean {
  const h = String(hostname || '').trim().toLowerCase();
  if (!h) return false;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
  if (h.endsWith('.local')) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  const m172 = h.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172) {
    const second = Number(m172[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

/**
 * Parses a QR payload or manually typed LAN sync address.
 * Restricts targets strictly to private LAN hosts so personal backups never leave local Wi-Fi.
 */
export function parseLanSyncPayload(
  rawInput: string
): { ok: true; target: ParsedLanSyncTarget } | { ok: false; error: string } {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: '请先扫码或粘贴电脑端显示的局域网同步地址。' };
  }

  let candidateUrl = trimmed;
  let extraToken = '';

  // Support JSON payload {"url":"...","token":"..."}
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed) as { url?: string; token?: string };
      if (typeof obj.url === 'string' && obj.url.trim()) {
        candidateUrl = obj.url.trim();
        if (typeof obj.token === 'string') extraToken = obj.token.trim();
      }
    } catch {
      return { ok: false, error: '无法解析配对二维码数据，请重新扫码。' };
    }
  }

  // Support shuqian-sync://ip:port?t=token
  if (/^shuqian-sync:\/\//i.test(candidateUrl)) {
    candidateUrl = candidateUrl.replace(/^shuqian-sync:\/\//i, 'http://');
  }

  // Support shorthand: "192.168.1.5:54321#token" or "192.168.1.5:54321 token"
  if (!/^https?:\/\//i.test(candidateUrl)) {
    const hashParts = candidateUrl.split(/[#\s]+/).filter(Boolean);
    if (hashParts.length >= 2 && /^[\w.-]+:\d{2,5}$/.test(hashParts[0])) {
      candidateUrl = `http://${hashParts[0]}/sync?t=${encodeURIComponent(hashParts[1])}`;
    } else if (/^[\w.-]+:\d{2,5}(\/|$)/.test(candidateUrl)) {
      candidateUrl = `http://${candidateUrl}`;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return { ok: false, error: '同步地址格式不正确，应形如 http://192.168.x.x:端口/sync?t=口令' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: '仅支持局域网 http:// 同步地址。' };
  }

  if (!isPrivateLanHost(parsed.hostname)) {
    return {
      ok: false,
      error: '安全保护：局域网同步仅允许连接本地私有地址（192.168.x.x / 10.x.x.x / 172.16-31.x.x）。',
    };
  }

  const token = (parsed.searchParams.get('t') || parsed.searchParams.get('token') || extraToken).trim();
  if (!token || token.length < 6) {
    return { ok: false, error: '同步地址缺少有效的配对口令（t=...），请确认完整粘贴或重新扫码。' };
  }

  const normalizedPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '/sync';
  const portPart = parsed.port ? `:${parsed.port}` : '';
  const syncUrl = `${parsed.protocol}//${parsed.hostname}${portPart}${normalizedPath}?t=${encodeURIComponent(token)}`;
  return {
    ok: true,
    target: {
      syncUrl,
      hostLabel: `${parsed.hostname}${portPart}`,
      token,
    },
  };
}

/**
 * Renders a crisp high-contrast SVG QR code (light background pad so dark themes remain effortlessly scannable).
 */
export async function generateLanSyncQrSvg(syncUrl: string): Promise<string> {
  const svg = await QRCode.toString(syncUrl, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1f1a15',
      light: '#ffffff',
    },
  });
  return svg;
}

async function createDefaultTransport(): Promise<LanSyncTransport> {
  if (isMobileNative()) {
    try {
      const { CapacitorHttp } = await import('@capacitor/core');
      if (CapacitorHttp && typeof CapacitorHttp.get === 'function') {
        return {
          async getJson(url, headers) {
            const res = await CapacitorHttp.get({
              url,
              headers,
              connectTimeout: 8000,
              readTimeout: 20000,
            });
            return { status: res.status, data: res.data };
          },
          async postJson(url, headers, body) {
            const res = await CapacitorHttp.post({
              url,
              headers: { 'Content-Type': 'application/json', ...headers },
              data: body,
              connectTimeout: 8000,
              readTimeout: 25000,
            });
            return { status: res.status, data: res.data };
          },
        };
      }
    } catch {
      // Fallback to fetch
    }
  }

  return {
    async getJson(url, headers) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
      try {
        const res = await appFetch(url, {
          method: 'GET',
          headers,
          signal: ctrl?.signal,
        });
        const text = await res.text();
        let data: unknown = text;
        try {
          data = JSON.parse(text);
        } catch {
          // keep text
        }
        return { status: res.status, data };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
    async postJson(url, headers, body) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 20000) : null;
      try {
        const res = await appFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(body),
          signal: ctrl?.signal,
        });
        const text = await res.text();
        let data: unknown = text;
        try {
          data = JSON.parse(text);
        } catch {
          // keep text
        }
        return { status: res.status, data };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}

function asRecord(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object') return val as Record<string, unknown>;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    } catch {
      // ignore
    }
  }
  return {};
}

/**
 * Performs a symmetrical two-way smart merge over local LAN Wi-Fi:
 * 1) Pulls peer's backup JSON via GET /sync
 * 2) Smart-merges with local database via `mergeDatabases`
 * 3) Pushes the merged snapshot back via POST /sync so both devices converge identically
 */
export async function performLanTwoWaySync(params: {
  rawTarget: string;
  currentDb: WarmLampDatabase;
  includeApiKeys?: boolean;
  importSettings?: boolean;
  transport?: LanSyncTransport;
}): Promise<LanTwoWaySyncResult | { ok: false; error: string }> {
  const parsedTarget = parseLanSyncPayload(params.rawTarget);
  if (!parsedTarget.ok) {
    return { ok: false, error: parsedTarget.error };
  }

  const { syncUrl, hostLabel, token } = parsedTarget.target;
  const transport = params.transport || (await createDefaultTransport());
  const headers = { 'X-ShuQian-Token': token };

  try {
    // 1. Pull peer database snapshot
    const pullRes = await transport.getJson(syncUrl, headers);
    const pullBody = asRecord(pullRes.data);
    if (pullRes.status === 403) {
      return { ok: false, error: String(pullBody.error || '配对口令无效或已过期，请在电脑端重新开启同步。') };
    }
    if (pullRes.status < 200 || pullRes.status >= 300 || !pullBody.ok) {
      return { ok: false, error: String(pullBody.error || `连接电脑同步服务失败（HTTP ${pullRes.status}）`) };
    }

    const peerBackupJson = typeof pullBody.backupJson === 'string' ? pullBody.backupJson : '';
    const parsedPeer = parseDatabaseBackup(peerBackupJson);
    if (!parsedPeer.ok) {
      return { ok: false, error: `电脑端数据解析失败：${parsedPeer.error}` };
    }

    // 2. Smart merge locally using existing backup.ts mergeDatabases
    const includeApiKeys = Boolean(params.includeApiKeys);
    const importSettings = Boolean(params.importSettings);
    const merged = mergeDatabases(params.currentDb, parsedPeer.data, {
      mode: 'merge',
      importSettings,
      importApiKeys: includeApiKeys && Boolean(parsedPeer.includesApiKeys),
    });

    const delta: LanSyncDeltaStats = {
      materials: Math.max(0, merged.stats.materials - (params.currentDb.materials || []).length),
      explorations: Math.max(0, merged.stats.explorations - (params.currentDb.explorations || []).length),
      chats: Math.max(0, merged.stats.chats - (params.currentDb.chats || []).length),
      models: Math.max(0, merged.stats.models - (params.currentDb.mentalModels || []).length),
      memories: Math.max(0, merged.stats.memories - (params.currentDb.learnerMemories || []).length),
    };

    // 3. Push merged snapshot back to desktop so desktop also merges mobile-only records.
    // SECURITY: Never push plaintext API keys back unless BOTH peer opted in AND local user opted in.
    const effectivePushKeys = Boolean(includeApiKeys) && Boolean(parsedPeer.includesApiKeys);
    const mergedBackupJson = createDatabaseBackupJson(merged.db, { includeApiKeys: effectivePushKeys });
    let pushedBack = false;
    try {
      const pushRes = await transport.postJson(syncUrl, headers, { backupJson: mergedBackupJson });
      const pushBody = asRecord(pushRes.data);
      pushedBack = pushRes.status >= 200 && pushRes.status < 300 && Boolean(pushBody.ok);
    } catch {
      pushedBack = false;
    }

    return {
      ok: true,
      mergedDb: merged.db,
      stats: merged.stats,
      delta,
      pushedBack,
      hostLabel,
    };
  } catch (err) {
    const isAbort = (err as Error)?.name === 'AbortError';
    return {
      ok: false,
      error: isAbort
        ? '连接电脑超时，请确认手机与电脑连接在同一个 Wi-Fi，且防火墙未拦截局域网连接。'
        : '无法连接电脑同步口，请确认双方处于同一局域网 Wi-Fi，且电脑端同步口仍处于开启状态。',
    };
  }
}

/**
 * Decodes a QR code from raw RGBA ImageData using jsQR.
 */
export async function decodeQrFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Promise<string | null> {
  const mod = await import('jsqr');
  const jsQR = mod.default || (mod as unknown as (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null);
  const res = jsQR(data, width, height);
  return res?.data ? res.data.trim() : null;
}

/**
 * Decodes a QR code from a photographed or gallery image file.
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片读取失败'));
      el.src = objectUrl;
    });

    const maxSide = 1400;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    return await decodeQrFromImageData(imgData.data, width, height);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
