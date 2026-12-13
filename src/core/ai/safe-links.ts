import { Marked, type TokenizerAndRendererExtension } from 'marked';

const SAFE_HOSTNAME_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/i;

/**
 * Validates that an external link target is a clean http(s) URL with a valid ASCII domain.
 * Rejects accidental prose matches (e.g. `http://www.xxx.com」这串名字...`), javascript:/data:/file: URIs,
 * or malformed hostnames so Electron/Android WebView can never navigate into a broken page.
 */
export function sanitizeExternalHref(rawHref: string): string | null {
  const trimmed = (rawHref || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!SAFE_HOSTNAME_RE.test(parsed.hostname)) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Opens a validated http(s) URL externally in system browser (Electron) or new tab/window (Web/Android).
 * Returns false and does nothing if the URL fails validation.
 */
export function openSafeExternalUrl(rawHref: string): boolean {
  const safe = sanitizeExternalHref(rawHref);
  if (!safe || typeof window === 'undefined') return false;
  try {
    if (window.warmlamp?.openExternal) {
      window.warmlamp.openExternal(safe);
    } else {
      window.open(safe, '_blank', 'noopener,noreferrer');
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a Marked parser configured to keep GFM tables and explicit `[title](https://...)`
 * links working, while disabling bare-domain / bare-URL auto-linking (`www.xxx.com` in prose).
 */
export function createSafeMarkdown(extensions: TokenizerAndRendererExtension[] = []): Marked {
  return new Marked({
    tokenizer: {
      url() {
        return undefined;
      },
      autolink() {
        return undefined;
      },
    },
    extensions,
  });
}

const sharedSafeMarkdown = createSafeMarkdown();

/**
 * Parses markdown without bare-URL autolinking and strips any unsafe `<a href>` tags
 * down to plain text (used both for safety guarantees and Node unit verification).
 */
export function renderSafeMarkdownHtml(content: string): string {
  const rawHtml = sharedSafeMarkdown.parse(content || '', { async: false }) as string;
  return rawHtml.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_full, attrs: string, inner: string) => {
    const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const rawHref = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"');
    const safe = sanitizeExternalHref(rawHref);
    if (!safe) return inner;
    return `<a href="${safe.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer" class="wl-safe-ext-link">${inner}</a>`;
  });
}
