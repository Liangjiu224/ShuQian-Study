import { appFetch } from '../platform';
import { SourceCitationItem } from '../types';

export interface ExternalVerifyLinks {
  baiduScholar: string;
  wikipediaZh: string;
  googleScholar: string;
}

export interface VerifiedPaper {
  title: string;
  year?: number;
  authors: string[];
  citedByCount?: number;
  url: string;
  venue?: string;
  source: 'openalex' | 'wikipedia';
  extract?: string;
}

export interface AcademicVerifyResult {
  status: 'ok' | 'empty' | 'error';
  papers: VerifiedPaper[];
  wikiSummary?: {
    title: string;
    extract: string;
    url: string;
  };
  fetchedAt: number;
}

const verifyCache = new Map<string, AcademicVerifyResult>();

export function buildVerifyQuery(item: SourceCitationItem): string {
  const explicit = (item.query || item.verifyQuery || '').trim();
  if (explicit) return explicit;
  return [item.title, item.authors || item.author, item.field || item.work]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' ');
}

export function buildExternalVerifyLinks(query: string): ExternalVerifyLinks {
  const q = encodeURIComponent(query.trim());
  return {
    baiduScholar: `https://xueshu.baidu.com/s?wd=${q}`,
    wikipediaZh: `https://zh.wikipedia.org/w/index.php?search=${q}`,
    googleScholar: `https://scholar.google.com/scholar?q=${q}`,
  };
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await appFetch(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface OpenAlexWork {
  id?: string;
  title?: string;
  publication_year?: number;
  doi?: string | null;
  cited_by_count?: number;
  authorships?: Array<{ author?: { display_name?: string } }>;
  primary_location?: {
    landing_page_url?: string | null;
    source?: { display_name?: string | null } | null;
  } | null;
}

interface WikipediaSearchResp {
  query?: {
    search?: Array<{
      title?: string;
      snippet?: string;
    }>;
  };
}

/**
 * Live-verifies an AI-cited theory / author / work against OpenAlex open academic catalog
 * and Chinese Wikipedia API with short non-blocking timeouts and in-memory caching.
 */
export async function verifyAcademicSource(item: SourceCitationItem): Promise<AcademicVerifyResult> {
  const query = buildVerifyQuery(item);
  if (!query) {
    return { status: 'empty', papers: [], fetchedAt: Date.now() };
  }
  const MAX_VERIFY_CACHE_ENTRIES = 100;
  const EMPTY_RESULT_TTL_MS = 10 * 60 * 1000;
  const cacheKey = query.toLowerCase();
  const cached = verifyCache.get(cacheKey);
  if (cached) {
    if (cached.status !== 'empty' || Date.now() - cached.fetchedAt < EMPTY_RESULT_TTL_MS) {
      verifyCache.delete(cacheKey);
      verifyCache.set(cacheKey, cached);
      return cached;
    }
    verifyCache.delete(cacheKey);
  }

  const encoded = encodeURIComponent(query);
  const openAlexUrl = `https://api.openalex.org/works?search=${encoded}&per-page=2&select=id,title,publication_year,doi,authorships,primary_location,cited_by_count`;
  const wikiUrl = `https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&format=json&origin=*&srlimit=1`;

  const [oaData, wikiData] = await Promise.all([
    fetchJsonWithTimeout<{ results?: OpenAlexWork[] }>(openAlexUrl, 4500),
    fetchJsonWithTimeout<WikipediaSearchResp>(wikiUrl, 3200),
  ]);

  const papers: VerifiedPaper[] = [];
  if (oaData && Array.isArray(oaData.results)) {
    for (const w of oaData.results) {
      if (!w.title) continue;
      const doiUrl = w.doi
        ? w.doi.startsWith('http')
          ? w.doi
          : `https://doi.org/${w.doi}`
        : '';
      const url = doiUrl || w.primary_location?.landing_page_url || w.id || '';
      if (!url) continue;
      const authors = (w.authorships || [])
        .map((a) => a.author?.display_name || '')
        .filter(Boolean)
        .slice(0, 3);
      papers.push({
        title: w.title,
        year: typeof w.publication_year === 'number' ? w.publication_year : undefined,
        authors,
        citedByCount: typeof w.cited_by_count === 'number' ? w.cited_by_count : undefined,
        url,
        venue: w.primary_location?.source?.display_name || undefined,
        source: 'openalex',
      });
    }
  }

  let wikiSummary: AcademicVerifyResult['wikiSummary'];
  const firstWiki = wikiData?.query?.search?.[0];
  if (firstWiki?.title) {
    wikiSummary = {
      title: firstWiki.title,
      extract: stripHtmlTags(firstWiki.snippet || ''),
      url: `https://zh.wikipedia.org/wiki/${encodeURIComponent(firstWiki.title.replace(/\s+/g, '_'))}`,
    };
  }

  const hasAnyFailure = oaData === null || wikiData === null;
  const result: AcademicVerifyResult = {
    status: papers.length > 0 || wikiSummary ? 'ok' : oaData === null && wikiData === null ? 'error' : 'empty',
    papers,
    wikiSummary,
    fetchedAt: Date.now(),
  };

  if (result.status === 'ok' || (result.status === 'empty' && !hasAnyFailure)) {
    if (verifyCache.size >= MAX_VERIFY_CACHE_ENTRIES) {
      const oldestKey = verifyCache.keys().next().value;
      if (oldestKey) verifyCache.delete(oldestKey);
    }
    verifyCache.set(cacheKey, result);
  }
  return result;
}
