import crypto from 'node:crypto';
import http from 'node:http';
import os from 'node:os';

export interface LanSyncServerStatus {
  running: boolean;
  port: number;
  token: string;
  urls: string[];
  primaryUrl: string;
  expiresAt: number;
  lastSyncedAt?: number;
  syncCount: number;
}

export interface StartLanSyncOptions {
  backupJson: string;
  appVersion?: string;
  ttlMs?: number;
  maxBodyBytes?: number;
  onPeerMerged?: (backupJson: string) => void;
}

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_MAX_BODY_BYTES = 48 * 1024 * 1024; // 48 MB

function isPrivateIpv4(addr: string): boolean {
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(addr)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(addr)) return true;
  const m172 = addr.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172) {
    const second = Number(m172[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

function scoreInterface(name: string, address: string): number {
  let score = 0;
  const lower = name.toLowerCase();
  // Prefer typical home/campus Wi-Fi and Ethernet adapters over virtual adapters
  if (/wi-?fi|wlan|wireless|无线|en0|eth|以太网/.test(lower)) score += 30;
  if (/vethernet|wsl|hyper-v|vmware|virtualbox|vbox|docker|tailscale|zerotier|utun|tun|tap|loopback|clash|mihomo|sing-box/.test(lower)) {
    score -= 40;
  }
  if (address.startsWith('192.168.')) score += 20;
  else if (address.startsWith('10.')) score += 12;
  else if (address.startsWith('172.')) score += 6;
  return score;
}

export function discoverLanIpv4Addresses(): string[] {
  const ifaces = os.networkInterfaces();
  const candidates: Array<{ address: string; score: number }> = [];
  const seen = new Set<string>();

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      const family = String(entry.family);
      if (family !== 'IPv4' || entry.internal) continue;
      if (!isPrivateIpv4(entry.address)) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);
      candidates.push({
        address: entry.address,
        score: scoreInterface(name, entry.address),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.address.localeCompare(b.address));
  return candidates.map((c) => c.address);
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const ALLOWED_LAN_SYNC_ORIGIN_RE = /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?|capacitor:\/\/localhost)$/i;

function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin && ALLOWED_LAN_SYNC_ORIGIN_RE.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-ShuQian-Token');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  statusCode: number,
  body: Record<string, unknown>
): void {
  setCorsHeaders(req, res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

export class LanSyncServer {
  private server: http.Server | null = null;
  private token = '';
  private port = 0;
  private backupJson = '';
  private appVersion = '3.2.0';
  private expiresAt = 0;
  private expireTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSyncedAt: number | undefined;
  private syncCount = 0;
  private urls: string[] = [];
  private onPeerMerged?: (backupJson: string) => void;

  async start(options: StartLanSyncOptions): Promise<LanSyncServerStatus> {
    await this.stop();

    const ttlMs = Math.max(30_000, Math.min(options.ttlMs ?? DEFAULT_TTL_MS, 30 * 60 * 1000));
    const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
    this.token = crypto.randomBytes(12).toString('base64url');
    this.backupJson = options.backupJson;
    this.appVersion = options.appVersion || '3.2.0';
    this.onPeerMerged = options.onPeerMerged;
    this.syncCount = 0;
    this.lastSyncedAt = undefined;

    const srv = http.createServer((req, res) => {
      this.handleRequest(req, res, maxBodyBytes);
    });

    await new Promise<void>((resolve, reject) => {
      srv.once('error', reject);
      srv.listen(0, '0.0.0.0', () => {
        srv.off('error', reject);
        resolve();
      });
    });

    const addr = srv.address();
    if (!addr || typeof addr === 'string') {
      srv.close();
      throw new Error('无法分配局域网监听端口');
    }

    this.server = srv;
    this.port = addr.port;
    this.expiresAt = Date.now() + ttlMs;

    const ips = discoverLanIpv4Addresses();
    const hosts = ips.length > 0 ? ips : ['127.0.0.1'];
    this.urls = hosts.map((ip) => `http://${ip}:${this.port}/sync?t=${encodeURIComponent(this.token)}`);

    this.expireTimer = setTimeout(() => {
      void this.stop();
    }, ttlMs);

    return this.getStatus();
  }

  updateSnapshot(backupJson: string): void {
    this.backupJson = backupJson;
  }

  getStatus(): LanSyncServerStatus {
    const running = Boolean(this.server);
    return {
      running,
      port: running ? this.port : 0,
      token: running ? this.token : '',
      urls: running ? [...this.urls] : [],
      primaryUrl: running ? this.urls[0] || '' : '',
      expiresAt: running ? this.expiresAt : 0,
      lastSyncedAt: this.lastSyncedAt,
      syncCount: this.syncCount,
    };
  }

  async stop(): Promise<void> {
    if (this.expireTimer) {
      clearTimeout(this.expireTimer);
      this.expireTimer = null;
    }
    const srv = this.server;
    this.server = null;
    this.port = 0;
    this.token = '';
    this.urls = [];
    this.expiresAt = 0;
    if (!srv) return;
    await new Promise<void>((resolve) => {
      srv.close(() => resolve());
      // Force-close idle keep-alive sockets so server restarts or quits never stall
      (srv as http.Server & { closeAllConnections?: () => void }).closeAllConnections?.();
    });
  }

  private isAuthorized(req: http.IncomingMessage, urlObj: URL): boolean {
    const queryToken = urlObj.searchParams.get('t') || urlObj.searchParams.get('token') || '';
    const headerRaw = req.headers['x-shuqian-token'];
    const headerToken = Array.isArray(headerRaw) ? headerRaw[0] || '' : headerRaw || '';
    const provided = (queryToken || headerToken).trim();
    if (!provided || !this.token) return false;
    return timingSafeEquals(provided, this.token);
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse, maxBodyBytes: number): void {
    if (req.method === 'OPTIONS') {
      setCorsHeaders(req, res);
      res.writeHead(204);
      res.end();
      return;
    }

    let urlObj: URL;
    try {
      urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      sendJson(req, res, 400, { ok: false, error: '无效请求地址' });
      return;
    }

    if (urlObj.pathname === '/ping' && req.method === 'GET') {
      sendJson(req, res, 200, { ok: true, app: 'shuqian', version: this.appVersion });
      return;
    }

    if (urlObj.pathname !== '/sync') {
      sendJson(req, res, 404, { ok: false, error: 'Not Found' });
      return;
    }

    if (!this.isAuthorized(req, urlObj)) {
      sendJson(req, res, 403, { ok: false, error: '配对口令无效或已过期，请重新扫码。' });
      return;
    }

    if (req.method === 'GET') {
      sendJson(req, res, 200, {
        ok: true,
        version: this.appVersion,
        backupJson: this.backupJson,
      });
      return;
    }

    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      let total = 0;
      let aborted = false;

      req.on('data', (chunk: Buffer) => {
        if (aborted) return;
        total += chunk.length;
        if (total > maxBodyBytes) {
          aborted = true;
          sendJson(req, res, 413, { ok: false, error: '同步数据超过上限（48MB）' });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (aborted) return;
        try {
          const rawBody = Buffer.concat(chunks).toString('utf8');
          const parsed = JSON.parse(rawBody) as { backupJson?: string };
          const incomingBackupJson =
            typeof parsed?.backupJson === 'string' && parsed.backupJson.trim()
              ? parsed.backupJson
              : rawBody;
          // Validate JSON syntax before accepting
          JSON.parse(incomingBackupJson);
          this.backupJson = incomingBackupJson;
          this.lastSyncedAt = Date.now();
          this.syncCount += 1;
          this.onPeerMerged?.(incomingBackupJson);
          sendJson(req, res, 200, {
            ok: true,
            receivedAt: this.lastSyncedAt,
            syncCount: this.syncCount,
          });
        } catch {
          sendJson(req, res, 400, { ok: false, error: '上传的同步数据格式损坏' });
        }
      });

      req.on('error', () => {
        if (!aborted) {
          sendJson(req, res, 500, { ok: false, error: '读取同步数据失败' });
        }
      });
      return;
    }

    sendJson(req, res, 405, { ok: false, error: 'Method Not Allowed' });
  }
}
