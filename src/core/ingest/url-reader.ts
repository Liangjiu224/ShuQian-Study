import { isDesktopElectron, isMobileNative } from '../platform';

export interface ExtractedWebArticle {
  title: string;
  url: string;
  host: string;
  excerpt: string;
  text: string;
  charCount: number;
}

const MAX_ARTICLE_CHARS = 24000;

export function isBlockedLocalHostname(rawHost: string): boolean {
  const h = String(rawHost || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^0\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d{1,3})\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (h === '::1' || h === '::' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('::ffff:127.') || h.startsWith('::ffff:10.') || h.startsWith('::ffff:192.168.') || h.startsWith('::ffff:169.254.')) {
    return true;
  }
  return false;
}

export function normalizeWebUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    if (parsed.username || parsed.password) return null;
    if (isBlockedLocalHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function stripTagsToReadableText(htmlChunk: string): string {
  return decodeHtmlEntities(
    htmlChunk
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|noscript|svg|iframe|object|embed|form|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
      .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, (m) => (m.length < 1800 ? '\n' : m))
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|blockquote|pre|tr|li|h[1-6])>/gi, '\n')
      .replace(/<(h[1-6])\b[^>]*>/gi, '\n## ')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\r]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Pure local HTML-to-article extractor (works identically in Node tests, Electron, Android & Web).
 */
export function extractArticleFromHtml(html: string, sourceUrl: string): ExtractedWebArticle {
  let host = '';
  try {
    host = new URL(sourceUrl).hostname.replace(/^www\./i, '');
  } catch {
    host = 'web';
  }

  const raw = html || '';
  const looksLikeHtml = /<(?:html|head|body|article|main|p|div|h1)\b/i.test(raw);

  if (!looksLikeHtml) {
    const plain = raw.trim().slice(0, MAX_ARTICLE_CHARS);
    const firstLine = plain.split('\n').find((l) => l.trim().length > 0)?.trim().slice(0, 60) || host;
    return {
      title: firstLine,
      url: sourceUrl,
      host,
      excerpt: plain.slice(0, 140).replace(/\s+/g, ' '),
      text: plain,
      charCount: plain.length,
    };
  }

  const ogTitle =
    raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    raw.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1];
  const h1Title = raw.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, ' ');
  const docTitle = raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];

  const title =
    decodeHtmlEntities((ogTitle || h1Title || docTitle || host).replace(/\s+/g, ' ').trim()).slice(0, 110) ||
    host;

  // Prefer <article> or <main> container when substantial; otherwise clean <body>
  const articleMatch = raw.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1];
  const mainMatch = raw.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  const bodyMatch = raw.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || raw;

  const candidates = [articleMatch, mainMatch, bodyMatch].filter((c): c is string => Boolean(c));
  let bestText = '';
  for (const chunk of candidates) {
    const cleaned = stripTagsToReadableText(chunk);
    if (cleaned.length >= 260) {
      bestText = cleaned;
      break;
    }
    if (cleaned.length > bestText.length) bestText = cleaned;
  }

  const trimmed = bestText.slice(0, MAX_ARTICLE_CHARS);
  const excerpt = trimmed.replace(/^#+\s*/gm, '').replace(/\s+/g, ' ').slice(0, 150);

  return {
    title,
    url: sourceUrl,
    host,
    excerpt,
    text: trimmed,
    charCount: trimmed.length,
  };
}

/**
 * Fetches and cleans a remote web article across Electron IPC, Capacitor native HTTP, or browser fetch.
 */
export async function fetchWebArticle(rawUrl: string): Promise<ExtractedWebArticle> {
  const url = normalizeWebUrl(rawUrl);
  if (!url) {
    throw new Error('请输入有效的 http:// 或 https:// 网页链接。');
  }

  let html = '';
  let finalUrl = url;

  if (isDesktopElectron() && window.warmlamp?.fetchWebPage) {
    const res = await window.warmlamp.fetchWebPage(url);
    if (!res.ok || !res.html) {
      throw new Error(res.error || '未能抓到网页正文，请确认链接可公开访问。');
    }
    html = res.html;
    finalUrl = res.finalUrl || url;
  } else if (isMobileNative()) {
    const { CapacitorHttp } = await import('@capacitor/core');
    const res = await CapacitorHttp.get({
      url,
      responseType: 'text',
      connectTimeout: 10000,
      readTimeout: 14000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
      },
    });
    if (res.url && !normalizeWebUrl(res.url)) {
      throw new Error('安全保护：目标网页跳转到受限内网地址，已拦截。');
    }
    if (res.status < 200 || res.status >= 400) {
      throw new Error(`目标网页返回状态码 HTTP ${res.status}`);
    }
    const rawStr = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || '');
    html = rawStr.slice(0, 1_800_000);
    finalUrl = res.url || url;
  } else {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 14000) : null;
    try {
      const res = await fetch(url, { signal: ctrl?.signal });
      if (res.url && !normalizeWebUrl(res.url)) {
        throw new Error('安全保护：目标网页跳转到受限内网地址，已拦截。');
      }
      if (!res.ok) {
        throw new Error(`抓取网页失败（HTTP ${res.status}），若受跨域限制请在桌面版或手机 App 中使用。`);
      }
      html = (await res.text()).slice(0, 1_800_000);
      finalUrl = res.url || url;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new Error('抓取网页超时（超过 14 秒）');
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const article = extractArticleFromHtml(html, finalUrl);
  if (article.charCount < 30) {
    throw new Error('该网页正文过短或需要登录后才能查看，建议直接复制正文文本粘贴。');
  }
  return article;
}
