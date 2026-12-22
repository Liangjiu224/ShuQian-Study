import dns from 'node:dns';
import net from 'node:net';

export interface SafeArticleFetchResult {
  ok: boolean;
  html?: string;
  finalUrl?: string;
  contentType?: string;
  error?: string;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, link-local (AWS/GCP metadata 169.254.169.254),
 * private LAN, CGNAT, multicast, or unspecified address ranges.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = String(rawIp || '')
    .trim()
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
    .toLowerCase();
  if (!cleaned) return true;

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (cleaned.startsWith('::ffff:')) {
    const tail = cleaned.slice(7);
    if (net.isIPv4(tail)) {
      return isPrivateOrReservedIp(tail);
    }
    const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIp(v4);
    }
  }

  if (net.isIPv4(cleaned)) {
    const n = ipv4ToInt(cleaned);
    if (n === null) return true;
    const first = (n >>> 24) & 0xff;
    const second = (n >>> 16) & 0xff;

    if (first === 0) return true; // 0.0.0.0/8 "this network"
    if (first === 10) return true; // 10.0.0.0/8 RFC1918
    if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
    if (first === 127) return true; // 127.0.0.0/8 loopback
    if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 RFC1918
    if (first === 192 && second === 0) return true; // 192.0.0.0/24
    if (first === 192 && second === 168) return true; // 192.168.0.0/16 RFC1918
    if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15 benchmark
    if (first >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
    return false;
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1' || cleaned === '0:0:0:0:0:0:0:0' || cleaned === '0:0:0:0:0:0:0:1') {
      return true;
    }
    const firstWordHex = cleaned.split(':')[0] || '0';
    const firstWord = Number.parseInt(firstWordHex, 16);
    if (!Number.isFinite(firstWord)) return true;
    if ((firstWord & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local IPv6
    if ((firstWord & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local IPv6
    if ((firstWord & 0xff00) === 0xff00) return true; // ff00::/8 Multicast IPv6
    return false;
  }

  return true;
}

export async function assertPublicExternalHttpTarget(
  rawUrl: string,
  lookupFn: (hostname: string) => Promise<Array<{ address: string }>> = (hostname) =>
    dns.promises.lookup(hostname, { all: true })
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('仅支持合法的 http:// 或 https:// 网页链接。');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http:// 或 https:// 网页链接。');
  }
  if (parsed.username || parsed.password) {
    throw new Error('网页链接不能包含内嵌账号密码。');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('安全保护：不允许通过网页抓取访问本机或内网地址。');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('安全保护：不允许访问私网、回环或保留 IP 地址。');
    }
    return parsed;
  }

  let addrs: Array<{ address: string }>;
  try {
    addrs = await lookupFn(host);
  } catch {
    throw new Error('无法解析目标网页域名，请检查网络连接或链接拼写。');
  }
  if (!addrs || addrs.length === 0) {
    throw new Error('目标域名未返回有效 IP 地址。');
  }
  for (const a of addrs) {
    if (isPrivateOrReservedIp(a.address)) {
      throw new Error('安全保护：目标域名解析到内网或保留地址，已拦截请求。');
    }
  }
  return parsed;
}

export async function readResponseTextWithByteLimit(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const fallback = await res.text();
    const buf = Buffer.from(fallback, 'utf8');
    return buf.subarray(0, maxBytes).toString('utf8');
  }

  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const remaining = maxBytes - total;
      if (remaining <= 0) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (value.byteLength >= remaining) {
        chunks.push(Buffer.from(value.buffer, value.byteOffset, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total).toString('utf8');
}

/**
 * Fetches a public web article with:
 * - Manual redirect handling (validating every hop against SSRF)
 * - Private/loopback/link-local/DNS-rebinding IP blocking
 * - Streaming byte cap (defaults to 1.8 MB) without buffering unbounded payloads into memory
 */
export async function safeFetchExternalArticle(
  rawUrl: string,
  opts?: {
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
    lookupFn?: (hostname: string) => Promise<Array<{ address: string }>>;
    fetchFn?: typeof fetch;
  }
): Promise<SafeArticleFetchResult> {
  const maxBytes = opts?.maxBytes ?? 1_800_000;
  const timeoutMs = opts?.timeoutMs ?? 14_000;
  const maxRedirects = opts?.maxRedirects ?? 5;
  const fetchFn = opts?.fetchFn ?? fetch;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    let currentUrl = (await assertPublicExternalHttpTarget(rawUrl, opts?.lookupFn)).toString();

    for (let hop = 0; hop <= maxRedirects; hop++) {
      const res = await fetchFn(currentUrl, {
        signal: ctrl.signal,
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        const loc = res.headers.get('location');
        if (!loc) {
          return { ok: false, error: `目标网页重定向无效（HTTP ${res.status}）` };
        }
        if (hop === maxRedirects) {
          return { ok: false, error: '目标网页重定向次数过多，已停止抓取。' };
        }
        const resolved = new URL(loc, currentUrl).toString();
        currentUrl = (await assertPublicExternalHttpTarget(resolved, opts?.lookupFn)).toString();
        continue;
      }

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return { ok: false, error: `目标网页返回状态码 HTTP ${res.status}` };
      }

      const contentType = res.headers.get('content-type') || '';
      const text = await readResponseTextWithByteLimit(res, maxBytes);
      return {
        ok: true,
        html: text,
        finalUrl: currentUrl,
        contentType,
      };
    }

    return { ok: false, error: '目标网页重定向次数过多。' };
  } catch (err) {
    const msg =
      (err as Error)?.name === 'AbortError'
        ? '抓取网页超时（超过 14 秒）'
        : (err as Error)?.message || '抓取网页失败';
    return { ok: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

export interface NetStreamStartParams {
  requestId: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

/**
 * Registers IPC streaming HTTP proxy handlers (`net:stream-start`, `net:stream-abort`) so the Electron renderer
 * can run with `webSecurity: true` + CSP while seamlessly streaming SSE responses from third-party AI & TTS APIs.
 */
export function registerNetProxyIpc(
  ipcMainLike: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    handle: (channel: string, listener: (event: any, ...args: any[]) => any) => void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    on: (channel: string, listener: (event: any, ...args: any[]) => void) => void;
  },
  getTargetWebContents: () => { isDestroyed?: () => boolean; send: (channel: string, payload: unknown) => void } | null | undefined
): () => void {
  const inflight = new Map<string, AbortController>();

  const emitEvent = (payload: {
    requestId: string;
    type: 'response' | 'chunk' | 'end' | 'error';
    status?: number;
    statusText?: string;
    headers?: Record<string, string>;
    chunkBase64?: string;
    error?: string;
  }) => {
    try {
      const wc = getTargetWebContents();
      if (wc && !wc.isDestroyed?.()) {
        wc.send('net:stream-event', payload);
      }
    } catch {
      // ignore if window already destroyed
    }
  };

  ipcMainLike.handle('net:stream-start', async (_event, params: NetStreamStartParams) => {
    const requestId = String(params?.requestId || '').trim();
    const rawUrl = String(params?.url || '').trim();
    if (!requestId || !rawUrl) {
      return { ok: false, error: '无效网络请求参数' };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      return { ok: false, error: '请求地址格式无效' };
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return { ok: false, error: '仅允许 http:// 与 https:// 网络请求' };
    }

    const method = (params.method || 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    if (params.headers && typeof params.headers === 'object') {
      for (const [k, v] of Object.entries(params.headers)) {
        if (typeof v === 'string') headers[k] = v;
      }
    }

    const ctrl = new AbortController();
    inflight.set(requestId, ctrl);

    // Run fetch asynchronously so `net:stream-start` returns immediately and chunks flow over `net:stream-event`
    void (async () => {
      try {
        const res = await fetch(parsedUrl.toString(), {
          method,
          headers,
          body: method === 'GET' || method === 'HEAD' ? undefined : params.body,
          signal: ctrl.signal,
        });

        const respHeaders: Record<string, string> = {};
        res.headers.forEach((v, k) => {
          respHeaders[k] = v;
        });

        emitEvent({
          requestId,
          type: 'response',
          status: res.status,
          statusText: res.statusText,
          headers: respHeaders,
        });

        if (res.body) {
          const reader = res.body.getReader();
          try {
            while (true) {
              if (ctrl.signal.aborted) break;
              const { done, value } = await reader.read();
              if (done) break;
              if (value && value.byteLength > 0) {
                emitEvent({
                  requestId,
                  type: 'chunk',
                  chunkBase64: Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64'),
                });
              }
            }
          } finally {
            reader.releaseLock();
          }
        }

        if (!ctrl.signal.aborted) {
          emitEvent({ requestId, type: 'end' });
        }
      } catch (err) {
        const isAbort = (err as Error)?.name === 'AbortError' || ctrl.signal.aborted;
        emitEvent({
          requestId,
          type: 'error',
          error: isAbort ? 'AbortError' : err instanceof Error ? err.message : String(err),
        });
      } finally {
        inflight.delete(requestId);
      }
    })();

    return { ok: true };
  });

  ipcMainLike.on('net:stream-abort', (_event, requestId: string) => {
    const ctrl = inflight.get(String(requestId || ''));
    if (ctrl) {
      ctrl.abort();
      inflight.delete(String(requestId || ''));
    }
  });

  return () => {
    for (const ctrl of inflight.values()) {
      ctrl.abort();
    }
    inflight.clear();
  };
}
