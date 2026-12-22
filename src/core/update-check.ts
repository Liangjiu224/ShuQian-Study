import { appFetch } from './platform';

/**
 * Gentle GitHub Releases update checker for ShuQian.
 * - Strictly non-intrusive: checks silently with a 12-hour cache, never shows startup popups.
 * - Fails completely silently when offline, rate-limited, or blocked.
 */

export const SHUQIAN_GITHUB_REPO = 'Liangjiu224/ShuQian-Study';
export const SHUQIAN_RELEASES_API_URL = `https://api.github.com/repos/${SHUQIAN_GITHUB_REPO}/releases/latest`;
export const SHUQIAN_RELEASES_PAGE_URL = `https://github.com/${SHUQIAN_GITHUB_REPO}/releases/latest`;

export const UPDATE_CHECK_CACHE_KEY = 'shuqian_release_check_v1';
export const UPDATE_CHECK_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

declare const __APP_VERSION__: string | undefined;

export function getAppVersion(): string {
  try {
    if (typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()) {
      return __APP_VERSION__.trim();
    }
  } catch {
    // Running outside Vite define (e.g. Node tests)
  }
  return '3.3.2';
}

export interface ReleaseUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  checkedAt: number;
  fromCache?: boolean;
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || '',
  };
}

/**
 * Compares `latest` against `current`.
 * Returns `1` if `latest` is newer than `current`, `0` if equal, `-1` if older or unparseable.
 */
export function compareSemver(current: string, latest: string): number {
  const a = parseSemver(current);
  const b = parseSemver(latest);
  if (!a || !b) return 0;

  if (b.major !== a.major) return b.major > a.major ? 1 : -1;
  if (b.minor !== a.minor) return b.minor > a.minor ? 1 : -1;
  if (b.patch !== a.patch) return b.patch > a.patch ? 1 : -1;

  // Release version beats prerelease of the same tuple (e.g. 3.2.0 > 3.2.0-beta.1)
  if (!b.prerelease && a.prerelease) return 1;
  if (b.prerelease && !a.prerelease) return -1;
  if (b.prerelease !== a.prerelease) {
    return b.prerelease > a.prerelease ? 1 : -1;
  }
  return 0;
}

export function getCachedReleaseUpdate(currentVersion = getAppVersion()): ReleaseUpdateInfo | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(UPDATE_CHECK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReleaseUpdateInfo>;
    if (!parsed || typeof parsed.latestVersion !== 'string' || typeof parsed.checkedAt !== 'number') {
      return null;
    }
    const latestVersion = parsed.latestVersion.replace(/^v/i, '').trim();
    const hasUpdate = compareSemver(currentVersion, latestVersion) > 0;
    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl:
        typeof parsed.releaseUrl === 'string' && parsed.releaseUrl.startsWith('https://')
          ? parsed.releaseUrl
          : SHUQIAN_RELEASES_PAGE_URL,
      releaseName: typeof parsed.releaseName === 'string' ? parsed.releaseName : undefined,
      releaseNotes: typeof parsed.releaseNotes === 'string' ? parsed.releaseNotes : undefined,
      publishedAt: typeof parsed.publishedAt === 'string' ? parsed.publishedAt : undefined,
      checkedAt: parsed.checkedAt,
      fromCache: true,
    };
  } catch {
    return null;
  }
}

export function saveCachedReleaseUpdate(info: ReleaseUpdateInfo): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(UPDATE_CHECK_CACHE_KEY, JSON.stringify(info));
  } catch {
    // Ignore quota/private mode errors
  }
}

function summarizeReleaseNotes(body: string): string {
  const lines = String(body || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('![') && !l.startsWith('---'))
    .slice(0, 4);
  return lines.join(' · ').slice(0, 220);
}

export async function checkGithubReleaseUpdate(options?: {
  currentVersion?: string;
  force?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; info: ReleaseUpdateInfo } | { ok: false; error: string }> {
  const currentVersion = options?.currentVersion || getAppVersion();
  const force = Boolean(options?.force);

  if (!force) {
    const cached = getCachedReleaseUpdate(currentVersion);
    if (cached && Date.now() - cached.checkedAt < UPDATE_CHECK_TTL_MS) {
      return { ok: true, info: cached };
    }
  }

  const fetchFn = options?.fetchImpl ?? (typeof appFetch === 'function' ? appFetch : undefined);
  if (!fetchFn) {
    return { ok: false, error: '当前运行环境不支持联网检查更新。' };
  }

  const timeoutMs = options?.timeoutMs ?? 6500;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;

  try {
    const res = await fetchFn(SHUQIAN_RELEASES_API_URL, {
      method: 'GET',
      signal: ctrl?.signal,
      headers: {
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) {
      return { ok: false, error: `GitHub Releases 暂时不可用（HTTP ${res.status}）` };
    }
    const json = (await res.json()) as {
      tag_name?: string;
      name?: string;
      html_url?: string;
      body?: string;
      published_at?: string;
    };
    const tag = String(json?.tag_name || '').trim();
    const latestVersion = tag.replace(/^v/i, '');
    if (!parseSemver(latestVersion)) {
      return { ok: false, error: '未解析到有效的发布版本号。' };
    }

    const releaseUrl =
      typeof json?.html_url === 'string' && json.html_url.startsWith('https://')
        ? json.html_url
        : SHUQIAN_RELEASES_PAGE_URL;

    const info: ReleaseUpdateInfo = {
      currentVersion,
      latestVersion,
      hasUpdate: compareSemver(currentVersion, latestVersion) > 0,
      releaseUrl,
      releaseName: typeof json?.name === 'string' ? json.name.trim() : `v${latestVersion}`,
      releaseNotes: typeof json?.body === 'string' ? summarizeReleaseNotes(json.body) : undefined,
      publishedAt: typeof json?.published_at === 'string' ? json.published_at : undefined,
      checkedAt: Date.now(),
      fromCache: false,
    };
    saveCachedReleaseUpdate(info);
    return { ok: true, info };
  } catch (err) {
    const isAbort = (err as Error)?.name === 'AbortError';
    return {
      ok: false,
      error: isAbort ? '连接 GitHub 超时，请稍后再试。' : '无法连接到 GitHub，请确认网络通畅。',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
