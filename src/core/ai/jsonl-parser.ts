import { SourceCitationItem, SourceConsensusLevel, TeachingBlock } from '../types';

function coerceConsensus(raw: unknown): SourceConsensusLevel | undefined {
  if (raw === 'consensus' || raw === 'classic' || raw === 'debated' || raw === 'emerging') {
    return raw;
  }
  if (typeof raw === 'string') {
    const low = raw.toLowerCase();
    if (low.includes('共识') || low.includes('定论')) return 'consensus';
    if (low.includes('经典') || low.includes('奠基')) return 'classic';
    if (low.includes('争议') || low.includes('争论') || low.includes('debat')) return 'debated';
    if (low.includes('前沿') || low.includes('假说') || low.includes('emerg')) return 'emerging';
  }
  return undefined;
}

function coerceSourceItems(rawList: unknown[]): SourceCitationItem[] {
  const out: SourceCitationItem[] = [];
  for (const item of rawList) {
    if (typeof item === 'string') {
      const t = item.trim();
      if (t) out.push({ title: t });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const sRec = item as Record<string, unknown>;
    const rawTitle = sRec.title ?? sRec.name ?? sRec.theory ?? sRec.source ?? sRec.topic;
    const title = typeof rawTitle === 'string' ? rawTitle.trim() : String(rawTitle ?? '').trim();
    if (!title) continue;
    const authors = typeof (sRec.authors ?? sRec.author) === 'string'
      ? String(sRec.authors ?? sRec.author).trim()
      : undefined;
    const year = sRec.year !== undefined && sRec.year !== null && String(sRec.year).trim()
      ? String(sRec.year).trim()
      : undefined;
    const field = typeof (sRec.field ?? sRec.domain ?? sRec.discipline) === 'string'
      ? String(sRec.field ?? sRec.domain ?? sRec.discipline).trim()
      : undefined;
    const consensus = coerceConsensus(sRec.consensus);
    const note = typeof (sRec.note ?? sRec.summary ?? sRec.desc) === 'string'
      ? String(sRec.note ?? sRec.summary ?? sRec.desc).trim()
      : undefined;
    const query = typeof sRec.query === 'string' && sRec.query.trim() ? sRec.query.trim() : undefined;
    out.push({
      title,
      ...(authors ? { authors } : {}),
      ...(year ? { year } : {}),
      ...(field ? { field } : {}),
      ...(consensus ? { consensus } : {}),
      ...(note ? { note } : {}),
      ...(query ? { query } : {}),
    });
    if (out.length >= 4) break;
  }
  return out;
}

/**
 * Strips `<think>...</think>` reasoning sections (emitted by reasoning models like DeepSeek-R1)
 * and removes accidental top-level markdown code fences.
 */
export function stripThinkTags(raw: string): string {
  // Remove complete think tags
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // If still inside an unclosed <think> tag while streaming, hide unfinished thought
  const unclosedIdx = cleaned.indexOf('<think>');
  if (unclosedIdx !== -1) {
    cleaned = cleaned.slice(0, unclosedIdx);
  }
  return cleaned.trim();
}

function stripLeakedProtocolWrapper(s: string): string {
  let out = s.trim();
  const prefixMatch = out.match(/^\{\s*"t"\s*:\s*"text"\s*,\s*"md"\s*:\s*"([\s\S]*)$/);
  if (prefixMatch) {
    out = prefixMatch[1];
    out = out.replace(/"\s*\}\s*$/, '');
    out = out.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  } else if (!out.includes('{') && /"\s*\}\s*$/.test(out)) {
    // Strip orphaned closing `"}` leaked from a split `{"t":"text","md":"...` wrapper
    out = out.replace(/"\s*\}\s*$/, '');
  }
  return out;
}

const UNESCAPED_LATEX_AFTER_BACKSLASH_RE =
  /^(?:f[a-zA-Z]|b[a-zA-Z]|t(?:imes|heta|ext|au|an|ilde|riangle|herefore|op\b|o(?![a-zA-Z]))|n(?:eq(?![a-zA-Z])|abla\b|u\b|eg\b|otin\b|atural\b|ewline\b)|r(?:ightarrow|ight\b|ho\b|angle\b|ceil\b|floor\b|m(?:\b|\{)))/;

/**
 * Doubles single backslashes before common LaTeX commands (`\frac`, `\times`, `\beta`, `\theta`, `\neq`, `\rightarrow`, etc.)
 * inside JSON string literals BEFORE `JSON.parse` can silently convert them into control characters (`\f`, `\t`, `\b`, `\n`, `\r`).
 */
export function repairUnescapedLatexInJsonStrings(raw: string): string {
  if (!raw || !raw.includes('\\')) return raw;
  let out = '';
  let inStr = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!inStr) {
      if (ch === '"') inStr = true;
      out += ch;
      continue;
    }
    if (ch === '"') {
      inStr = false;
      out += ch;
      continue;
    }
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === '\\') {
        out += '\\\\';
        i++;
        continue;
      }
      if (UNESCAPED_LATEX_AFTER_BACKSLASH_RE.test(raw.slice(i + 1, i + 16))) {
        out += '\\\\' + next;
        i++;
        continue;
      }
      out += ch + next;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

function repairMalformedJsonEscapes(raw: string): string {
  let out = '';
  let inStr = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!inStr) {
      if (ch === '"') inStr = true;
      out += ch;
      continue;
    }
    if (ch === '"') {
      inStr = false;
      out += ch;
      continue;
    }
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === '\\') {
        out += '\\\\';
        i++;
        continue;
      }
      if (UNESCAPED_LATEX_AFTER_BACKSLASH_RE.test(raw.slice(i + 1, i + 16))) {
        out += '\\\\' + next;
        i++;
        continue;
      }
      if (next === '"' || next === '/' || next === 'n' || next === 'r') {
        out += ch + next;
        i++;
        continue;
      }
      if (next === 'u' && /^[0-9a-fA-F]{4}/.test(raw.slice(i + 2, i + 6))) {
        out += ch + next;
        i++;
        continue;
      }
      if (next === 't' || next === 'f' || next === 'b') {
        const after = raw[i + 2] || '';
        // `\times`, `\frac`, `\theta`, `\beta` are LaTeX commands, NOT tab/form-feed/backspace
        if (/[a-zA-Z]/.test(after)) {
          out += '\\\\' + next;
          i++;
          continue;
        }
        out += ch + next;
        i++;
        continue;
      }
      // Unescaped LaTeX command like `\log`, `\lg`, `\sqrt`, `\cdot`, `\;`, `\{`
      out += '\\\\' + next;
      i++;
      continue;
    }
    if (ch === '\n') {
      out += '\\n';
      continue;
    }
    if (ch === '\r') continue;
    if (ch === '\t') {
      out += '\\t';
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Repairs unescaped double quotes and missing `</svg>` inside `"svg":"<svg ...>..."` properties
 * when weaker or fast models omit JSON string escaping around SVG attributes.
 */
function repairSvgQuotesInRaw(text: string): string {
  if (!text.includes('"svg"')) return text;
  const keyRe = /"svg"\s*:\s*"(?=\s*<svg\b)/gi;
  let out = '';
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = keyRe.exec(text)) !== null) {
    const valStart = match.index + match[0].length;
    const tail = text.slice(valStart);
    // Bound search within the current JSON object/block so an unclosed <svg> never swallows subsequent blocks
    const nextProtoIdx = tail.search(/\r?\n(?=\s*\{\s*"t"\s*:)/);
    const boundedTail = nextProtoIdx !== -1 ? tail.slice(0, nextProtoIdx) : tail;

    // 1. Prefer explicit `</svg>` followed by closing quote + separator/EOL within this object
    const closeSvgRe = /<\/svg>\s*(?:\\?"|")(?=\s*(?:[,}\r\n{]|$))/i;
    const closeSvgMatch = closeSvgRe.exec(boundedTail);

    let innerEnd = -1;
    let totalConsumed = 0;
    let needsClosingSvg = false;

    if (closeSvgMatch) {
      innerEnd = closeSvgMatch.index + closeSvgMatch[0].search(/\s*(?:\\?"|")$/);
      totalConsumed = closeSvgMatch.index + closeSvgMatch[0].length;
    } else {
      // 2. Model omitted `</svg>` before `"}` or `,"title"|"alt"|"steps"|"kind"`: locate property end inside boundedTail
      const propEndRe =
        /(?:\\?"|")(?=\s*(?:\}(?=\s*(?:\r?\n|$|\{\s*"t"\s*:))|,\s*"(?:steps|title|alt|kind|t|bottom|rows|items|read|parts|tex|options|prompt|multi|summary|quote|md)"\s*:))/;
      const propEndMatch = propEndRe.exec(boundedTail);
      if (propEndMatch) {
        innerEnd = propEndMatch.index;
        totalConsumed = propEndMatch.index + propEndMatch[0].length;
        needsClosingSvg = true;
      } else if (nextProtoIdx !== -1) {
        // 3. Truncated line before next `{"t":` block
        innerEnd = nextProtoIdx;
        totalConsumed = nextProtoIdx;
        needsClosingSvg = true;
      }
    }

    if (innerEnd === -1) continue;

    let rawSvgInner = boundedTail.slice(0, innerEnd);
    const hasBareQuotes = /(?:^|[^\\])"/.test(rawSvgInner);
    let fixedSvgInner = rawSvgInner;
    if (hasBareQuotes || needsClosingSvg) {
      fixedSvgInner = rawSvgInner.replace(/\\"/g, "'").replace(/"/g, "'");
    }
    if (needsClosingSvg && !/<\/svg>/i.test(fixedSvgInner)) {
      fixedSvgInner += '</svg>';
    }

    out += text.slice(cursor, valStart) + fixedSvgInner + '"';
    cursor = valStart + totalConsumed;
    keyRe.lastIndex = cursor;
  }

  out += text.slice(cursor);
  return out;
}

function preNormalizeProtocolText(text: string): string {
  let out = repairSvgQuotesInRaw(text);
  // Fix common shorthand `{"t":"hints":["..."]}` or `{"t":"hints","hints":[...]}`
  out = out
    .replace(/(\{\s*"t"\s*:\s*"hints"\s*):\s*\[/g, '$1,"items":[')
    .replace(/(\{\s*"t"\s*:\s*"hints"\s*,\s*)"hints"\s*:\s*\[/g, '$1"items":[');
  return out;
}

function coerceParsedBlock(rawObj: unknown): unknown {
  if (!rawObj || typeof rawObj !== 'object') return rawObj;
  const rec = { ...(rawObj as Record<string, unknown>) };

  if (rec.t === 'view') {
    if (typeof rec.svg === 'string' && rec.svg.includes('<svg') && !/<\/svg>/i.test(rec.svg)) {
      rec.svg = `${rec.svg}</svg>`;
    }
    if (rec.kind === 'steps') {
      const fallbackSay =
        (typeof rec.alt === 'string' && rec.alt.trim()) ||
        (typeof rec.title === 'string' && rec.title.trim()) ||
        '逐步查看图示讲解';
      if (Array.isArray(rec.steps)) {
        const coercedSteps = rec.steps
          .map((item) => {
            if (typeof item === 'string' && item.trim()) return { say: item.trim() };
            if (item && typeof item === 'object') {
              const sRec = item as Record<string, unknown>;
              const txt = sRec.say ?? sRec.text ?? sRec.caption ?? sRec.desc ?? sRec.content;
              if (typeof txt === 'string' && txt.trim()) return { say: txt.trim() };
            }
            return null;
          })
          .filter((x): x is { say: string } => x !== null);
        rec.steps = coercedSteps.length > 0 ? coercedSteps : [{ say: fallbackSay }];
      } else {
        rec.steps = [{ say: fallbackSay }];
      }
    } else if (rec.kind === 'compare') {
      if (Array.isArray(rec.items)) {
        rec.items = rec.items.map((it) =>
          typeof it === 'string' ? { name: it } : it
        );
      }
      if (Array.isArray(rec.rows)) {
        rec.rows = rec.rows.map((r) => {
          if (!r || typeof r !== 'object') return r;
          const row = r as Record<string, unknown>;
          return {
            aspect: typeof row.aspect === 'string' ? row.aspect : String(row.aspect ?? ''),
            values: Array.isArray(row.values) ? row.values.map((v) => String(v ?? '')) : [],
          };
        });
      }
    }
  } else if (rec.t === 'hints') {
    const rawItems = Array.isArray(rec.items)
      ? rec.items
      : Array.isArray(rec.hints)
        ? rec.hints
        : Array.isArray(rec.questions)
          ? rec.questions
          : null;
    if (rawItems) {
      rec.items = rawItems.map((it) => String(it ?? '').trim()).filter(Boolean);
    }
  } else if (rec.t === 'source') {
    const rawItems = Array.isArray(rec.items)
      ? rec.items
      : Array.isArray(rec.sources)
        ? rec.sources
        : Array.isArray(rec.citations)
          ? rec.citations
          : Array.isArray(rec.refs)
            ? rec.refs
            : null;
    if (rawItems) {
      rec.items = coerceSourceItems(rawItems);
    }
  } else if (rec.t === 'check') {
    if (Array.isArray(rec.options)) {
      rec.options = rec.options
        .map((opt) => {
          if (typeof opt === 'string') return opt;
          if (opt && typeof opt === 'object') {
            const oRec = opt as Record<string, unknown>;
            const txt = oRec.label ?? oRec.text ?? oRec.title ?? oRec.value;
            return typeof txt === 'string' ? txt : '';
          }
          return '';
        })
        .filter(Boolean);
    }
  }
  return rec;
}

function tryRecoverMalformedViewBlock(candidate: string): TeachingBlock | null {
  if (!/^\{\s*"t"\s*:\s*"view"/.test(candidate)) return null;
  const extractField = (key: string): string => {
    const m = candidate.match(new RegExp(`"${key}"\\s*:\\s*"((?:\\\\[\\s\\S]|[^"\\\\])*)"`));
    if (!m) return '';
    try {
      return JSON.parse(`"${m[1]}"`) as string;
    } catch {
      return m[1].replace(/\\"/g, '"').replace(/\\n/g, '\n');
    }
  };

  const kind = extractField('kind') || (candidate.includes('"steps"') ? 'steps' : 'draw');
  const title = extractField('title') || '图解说明';
  const alt = extractField('alt') || title;
  const svgStart = candidate.indexOf('<svg');
  if (svgStart !== -1 && (kind === 'draw' || kind === 'steps')) {
    let svgTail = candidate.slice(svgStart);
    const endSvg = svgTail.search(/<\/svg>/i);
    if (endSvg !== -1) {
      svgTail = svgTail.slice(0, endSvg + 6);
    } else {
      svgTail = svgTail.replace(/"\s*,?\s*(?:"(?:steps|title|alt|kind|t)"\s*:[\s\S]*|\}\s*)$/s, '');
      if (!/<\/svg>/i.test(svgTail)) svgTail += '</svg>';
    }
    svgTail = svgTail.replace(/\\"/g, "'").replace(/"/g, "'");

    if (kind === 'steps') {
      const steps: { say: string }[] = [];
      const stepsMatch = candidate.match(/"steps"\s*:\s*\[([\s\S]*?)\]/);
      if (stepsMatch) {
        const strRe = /"((?:\\[\s\S]|[^"\\])*)"/g;
        let sm: RegExpExecArray | null;
        while ((sm = strRe.exec(stepsMatch[1])) !== null) {
          if (sm[1] === 'say' || sm[1] === 'text') continue;
          try {
            const val = JSON.parse(`"${sm[1]}"`) as string;
            if (val.trim()) steps.push({ say: val.trim() });
          } catch {
            if (sm[1].trim()) steps.push({ say: sm[1].trim() });
          }
        }
      }
      return {
        t: 'view',
        kind: 'steps',
        title,
        alt,
        steps: steps.length ? steps : [{ say: alt }],
        svg: svgTail,
      };
    }
    return { t: 'view', kind: 'draw', title, alt, svg: svgTail };
  }

  return alt && alt !== title ? { t: 'text', md: `**${title}**：${alt}` } : null;
}

function tryRecoverProtocolCandidate(candidate: string): TeachingBlock | null {
  if (/^\{\s*"t"\s*:\s*"view"/.test(candidate)) {
    return tryRecoverMalformedViewBlock(candidate);
  }
  if (/^\{\s*"t"\s*:\s*"check"/.test(candidate)) {
    return tryParsePartialStreamingLine(candidate);
  }
  if (/^\{\s*"t"\s*:\s*"hints"/.test(candidate)) {
    const arrMatch = candidate.match(/\[([\s\S]*?)\]/);
    if (arrMatch) {
      const items: string[] = [];
      const itemRe = /"((?:\\[\s\S]|[^"\\])*)"/g;
      let m: RegExpExecArray | null;
      while ((m = itemRe.exec(arrMatch[1])) !== null) {
        if (m[1].trim()) items.push(m[1].trim());
      }
      if (items.length) return { t: 'hints', items };
    }
    return null;
  }
  if (/^\{\s*"t"\s*:\s*"source"/.test(candidate)) {
    const itemsMatch = candidate.match(/"items"\s*:\s*\[([\s\S]*)$/);
    if (itemsMatch) {
      const titles: SourceCitationItem[] = [];
      const titleRe = /"title"\s*:\s*"((?:\\[\s\S]|[^"\\])*)"/g;
      let tm: RegExpExecArray | null;
      while ((tm = titleRe.exec(itemsMatch[1])) !== null) {
        const clean = tm[1].replace(/\\"/g, '"').trim();
        if (clean) titles.push({ title: clean });
        if (titles.length >= 4) break;
      }
      if (titles.length > 0) return { t: 'source', items: titles };
    }
    return null;
  }
  if (/^\{\s*"t"\s*:\s*"text"/.test(candidate)) {
    return tryParsePartialStreamingLine(candidate);
  }
  return null;
}

function isProtocolCandidate(candidate: string): boolean {
  return /^\{\s*"t"\s*:\s*"(?:focus|text|view|check|hints|mastery_ready|source)"/.test(candidate);
}

function tryParseJsonBlock(candidate: string, allowCloseTruncated = true): TeachingBlock | null {
  const tryLoad = (jsonText: string): TeachingBlock | null => {
    const parsed = coerceParsedBlock(JSON.parse(jsonText));
    return isValidBlock(parsed) ? parsed : null;
  };

  const latexSafe = repairUnescapedLatexInJsonStrings(candidate);
  try {
    const res = tryLoad(latexSafe);
    if (res) return res;
  } catch {
    // Continue to repair passes
  }

  const normalized = preNormalizeProtocolText(latexSafe);
  try {
    const repaired = repairMalformedJsonEscapes(normalized);
    const res = tryLoad(repaired);
    if (res) return res;
  } catch {
    // Continue to truncation closure
  }

  if (allowCloseTruncated) {
    const closed = closeTruncatedJson(repairMalformedJsonEscapes(normalized));
    if (closed) {
      try {
        const res = tryLoad(closed);
        if (res) return res;
      } catch {
        // Fall through to protocol-specific recovery
      }
    }
  }
  return null;
}

/**
 * Repairs malformed notebook highlight markers (`===x===`, `==x=`, `=x==`, orphan `=`/`==`)
 * while strictly leaving fenced code, inline code, inline/display LaTeX, and prose equations untouched.
 */
export function sanitizeNoteHighlightMarkers(md: string): string {
  if (!md || (!md.includes('=') && !md.includes('::'))) return md;

  const protectedSpans: string[] = [];
  const protect = (raw: string): string => {
    const idx = protectedSpans.length;
    protectedSpans.push(raw);
    return `\uE000P${idx}\uE001`;
  };

  let work = md
    .replace(/```[\s\S]*?```/g, protect)
    .replace(/`[^`\n]+`/g, protect)
    .replace(/\$\$[\s\S]*?\$\$/g, protect)
    .replace(/\\\[[\s\S]*?\\\]/g, protect)
    .replace(/\$(?!\$)(?:\\[^\n]|[^$\\\n])+\$/g, protect)
    .replace(/\\\([^\n]+?\\\)/g, protect);

  const lines = work.split('\n').map((line) => {
    // 1. Clean extra trailing `::` after `::color[...]` and close unclosed `::color[text`
    let s = line
      .replace(/::(red|yellow|green|blue)\[([^\n\]]+)\]\s*::/g, '::$1[$2]')
      .replace(/::(red|yellow|green|blue)\[([^\n\]]+)$/g, '::$1[$2]');

    // 2. Collapse excess '=' around paired highlights (e.g. `===term===` -> `==term==`)
    s = s
      .replace(/={3,}([^\n=](?:[^\n]*?[^\n=])?)={2,}/g, '==$1==')
      .replace(/={2,}([^\n=](?:[^\n]*?[^\n=])?)={3,}/g, '==$1==');

    // 3. Repair asymmetric single-'=' typos on paired highlights without touching `==F = ma==`
    // (only match `==word=` where `=` has non-space left operand and space/punct right boundary, and vice versa)
    s = s
      .replace(/==([^=\n]{0,47}?[^\s=\n])=(?!=)(?=[\s，。、；：！？）》」】,.!?;:)\]]|$)/g, '==$1==')
      .replace(/(^|[\s，。、；：！？（《「【(\[])=(?!=)([^\s=\n][^=\n]{0,47}?)==(?!=)/g, '$1==$2==');

    // 4. Protect complete valid `==...==` highlights so inner '=' inside formulas (e.g. `==F = ma==`) stays safe
    const hlSpans: string[] = [];
    s = s.replace(/==([^\n=](?:[^\n]*?[^\n=])?)==/g, (whole) => {
      const idx = hlSpans.length;
      hlSpans.push(whole);
      return `\uE002H${idx}\uE003`;
    });

    // 5. Remove standalone Setext/orphan '=' lines
    if (/^\s*=+\s*$/.test(s)) return '';

    // 6. Clean stray '=' clinging to highlight boundary placeholders
    s = s
      .replace(/=\s*(\uE002H\d+\uE003)/g, '$1')
      .replace(/(\uE002H\d+\uE003)\s*=/g, '$1');

    // 7. Strip orphan '==' / '===' unless flanked on both sides by code-like equality operands (e.g. `a == b`)
    s = s.replace(/={2,}/g, (match, offset: number, full: string) => {
      const left = full.slice(Math.max(0, offset - 2), offset);
      const right = full.slice(offset + match.length, offset + match.length + 2);
      const hasLeftOperand = /[A-Za-z0-9_)\]]\s?$/.test(left);
      const hasRightOperand = /^\s?[A-Za-z0-9_(\['"]/.test(right);
      if ((match === '==' || match === '===') && hasLeftOperand && hasRightOperand) {
        return match;
      }
      return '';
    });

    // 8. Strip stray single '=' with no operand in CJK prose (e.g. `重点=，` or `，=重点`)
    s = s
      .replace(/(?<=[\u4e00-\u9fff\u3040-\u30ff）》」】])=(?=[，。、；：！？）》」】,.!?;:]|$)/g, '')
      .replace(/(^|[，。、；：！？（《「【])\s*=(?=[\u4e00-\u9fff\u3040-\u30ff（《「【])/g, '$1');

    // 9. Restore valid highlights
    s = s.replace(/\uE002H(\d+)\uE003/g, (_m, i) => hlSpans[Number(i)] || '');
    return s;
  });

  work = lines.join('\n');
  return work.replace(/\uE000P(\d+)\uE001/g, (_m, i) => protectedSpans[Number(i)] || '');
}

function cleanLeakedBracketTags(md: string): string {
  const cleaned = stripLeakedProtocolWrapper(md)
    .replace(/\\n(?![a-zA-Z])/g, '\n')
    .replace(/\[(?:图|高亮原题|公式|互动问)\s*[:：][^\]\n]{2,180}\]/g, '')
    .replace(/^\s*先确认一下\s*[:：]\s*/u, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return sanitizeNoteHighlightMarkers(cleaned);
}

/** Strips accidental spoiler formatting (`==`, `!!`, `::color[...]`, `**bold**`) inside check prompts/options while preserving code and math. */
export function stripCheckSpoilerFormatting(s: string): string {
  if (!s) return s;
  const masks: string[] = [];
  const mask = (raw: string) => {
    const idx = masks.length;
    masks.push(raw);
    return `\uE004S${idx}\uE005`;
  };
  let work = s
    .replace(/```[\s\S]*?```/g, mask)
    .replace(/`[^`\n]+`/g, mask)
    .replace(/\$\$[\s\S]*?\$\$/g, mask)
    .replace(/(?<!\\)\$(?!\$)(?:\\[^\n]|[^$\\\n])+\$/g, mask);

  work = work
    .replace(/::(?:red|yellow|green|blue)\[([^\n\]]+)\](?:::)?/g, '$1')
    .replace(/==([^\n=](?:[^\n]*?[^\n=])?)==/g, '$1')
    .replace(/!!([^\n!](?:[^\n]*?[^\n!])?)!!/g, '$1')
    .replace(/\*\*([^\n*](?:[^\n]*?[^\n*])?)\*\*/g, '$1');

  return masks.length ? work.replace(/\uE004S(\d+)\uE005/g, (_m, i) => masks[Number(i)] || '') : work;
}

function normalizeBlock(block: TeachingBlock): TeachingBlock {
  if (block.t === 'text') {
    return { ...block, md: cleanLeakedBracketTags(block.md) };
  }
  if (block.t === 'check') {
    const cleanedPrompt = stripCheckSpoilerFormatting(
      block.prompt.replace(/^\s*先确认一下\s*[:：]\s*/u, '')
    ).trim();
    const cleanedOptions = block.options
      .map((o) => stripCheckSpoilerFormatting(o).trim())
      .filter(Boolean);
    return {
      t: 'check',
      prompt: cleanedPrompt,
      options: cleanedOptions,
      ...(block.multi ? { multi: true } : {}),
    };
  }
  if (block.t === 'hints') {
    return {
      t: 'hints',
      items: block.items
        .map((it) => it.trim())
        .filter((it) => it.length >= 2)
        .slice(0, 3)
        .map((it) => it.slice(0, 36)),
    };
  }
  if (block.t === 'source') {
    const cleaned = block.items
      .map((it) => ({
        title: sanitizeNoteHighlightMarkers(it.title).trim().slice(0, 120),
        ...(it.authors ? { authors: sanitizeNoteHighlightMarkers(it.authors).trim().slice(0, 120) } : {}),
        ...(it.year ? { year: it.year.trim().slice(0, 24) } : {}),
        ...(it.field ? { field: sanitizeNoteHighlightMarkers(it.field).trim().slice(0, 60) } : {}),
        ...(it.consensus ? { consensus: it.consensus } : {}),
        ...(it.note ? { note: sanitizeNoteHighlightMarkers(it.note).trim().slice(0, 220) } : {}),
        ...(it.query ? { query: it.query.trim().slice(0, 120) } : {}),
      }))
      .filter((it) => it.title.length > 0)
      .slice(0, 4);
    return { t: 'source', items: cleaned };
  }
  return block;
}

function isValidBlock(obj: unknown): obj is TeachingBlock {
  if (!obj || typeof obj !== 'object') return false;
  const rec = obj as Record<string, unknown>;
  const optionalText = (value: unknown) => value === undefined || typeof value === 'string';
  switch (rec.t) {
    case 'focus':
      return typeof rec.quote === 'string' && rec.quote.trim().length > 0 && optionalText(rec.note);
    case 'text':
      return typeof rec.md === 'string' && rec.md.trim().length > 0;
    case 'check':
      return (
        typeof rec.prompt === 'string' &&
        (rec.multi === undefined || typeof rec.multi === 'boolean') &&
        Array.isArray(rec.options) &&
        rec.options.every((o) => typeof o === 'string')
      );
    case 'hints':
      return Array.isArray(rec.items) && rec.items.some((it) => typeof it === 'string' && it.trim().length > 0);
    case 'mastery_ready':
      return typeof rec.summary === 'string';
    case 'source':
      return (
        Array.isArray(rec.items) &&
        rec.items.some(
          (it) => it && typeof it === 'object' && typeof (it as Record<string, unknown>).title === 'string' &&
            String((it as Record<string, unknown>).title).trim().length > 0
        )
      );
    case 'view': {
      if (!optionalText(rec.title) || !optionalText(rec.alt)) return false;
      if (rec.kind === 'draw') {
        return typeof rec.svg === 'string' && rec.svg.includes('<svg');
      }
      if (rec.kind === 'steps') {
        return typeof rec.svg === 'string' && rec.svg.includes('<svg') && Array.isArray(rec.steps)
          && rec.steps.every((s) => typeof s?.say === 'string');
      }
      if (rec.kind === 'formula') {
        return typeof rec.tex === 'string' && optionalText(rec.read) && Array.isArray(rec.parts)
          && rec.parts.every((p) => typeof p?.sym === 'string' && typeof p?.means === 'string');
      }
      if (rec.kind === 'compare') {
        return optionalText(rec.bottom) && Array.isArray(rec.items) && rec.items.every((i) => typeof i?.name === 'string')
          && Array.isArray(rec.rows) && rec.rows.every((r) => typeof r?.aspect === 'string'
            && Array.isArray(r.values) && r.values.every((v: unknown) => typeof v === 'string'));
      }
      return false;
    }
    default:
      return false;
  }
}

function decodePartialJsonString(rawInner: string): string {
  let partial = rawInner;
  const stripTrailingUnescapedQuote = (s: string): string => {
    const m = s.match(/^(.*?)"\s*\}?\s*$/s);
    if (!m) return s;
    const before = m[1];
    let backslashes = 0;
    for (let i = before.length - 1; i >= 0 && before[i] === '\\'; i--) {
      backslashes++;
    }
    return backslashes % 2 === 1 ? s : before;
  };
  partial = stripTrailingUnescapedQuote(partial);
  let trailingSlashes = 0;
  for (let i = partial.length - 1; i >= 0 && partial[i] === '\\'; i--) {
    trailingSlashes++;
  }
  if (trailingSlashes % 2 === 1) {
    partial = partial.slice(0, -1);
  }
  try {
    return JSON.parse(`"${partial}"`) as string;
  } catch {
    try {
      const repairedInner = repairMalformedJsonEscapes(`"${partial}"`);
      return JSON.parse(repairedInner) as string;
    } catch {
      return partial.replace(/\\n/g, '\n').replace(/\\"/g, '"');
    }
  }
}

/**
 * Best-effort extraction of an incomplete streaming `{"t":"text","md":"...` or
 * `{"t":"check","prompt":"...",...` line so learners see smooth live typing & check drafts
 * before the closing brace arrives.
 */
function tryParsePartialStreamingLine(line: string): TeachingBlock | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{')) return null;

  // Partial text block
  const textMatch = trimmed.match(/^\{\s*"t"\s*:\s*"text"\s*,\s*"md"\s*:\s*"([\s\S]*)$/);
  if (textMatch) {
    const decoded = sanitizeNoteHighlightMarkers(decodePartialJsonString(textMatch[1]));
    if (decoded.trim()) {
      return { t: 'text', md: decoded };
    }
    return null;
  }

  // Partial check block draft preview (D6)
  if (/^\{\s*"t"\s*:\s*"check"\s*,/.test(trimmed)) {
    const promptMatch = trimmed.match(/"prompt"\s*:\s*"((?:\\[\s\S]|[^"\\])*)(?:"|$)/);
    if (promptMatch) {
      let prompt = promptMatch[1];
      let slashes = 0;
      for (let i = prompt.length - 1; i >= 0 && prompt[i] === '\\'; i--) slashes++;
      if (slashes % 2 === 1) prompt = prompt.slice(0, -1);
      try {
        prompt = JSON.parse(`"${prompt}"`) as string;
      } catch {
        prompt = prompt.replace(/\\n/g, '\n').replace(/\\"/g, '"');
      }
      if (prompt.trim().length >= 2) {
        const multi = /"multi"\s*:\s*true\b/.test(trimmed);
        const options: string[] = [];
        const optIdx = trimmed.search(/"options"\s*:\s*\[/);
        if (optIdx !== -1) {
          const arrTail = trimmed.slice(optIdx);
          const itemRe = /"((?:\\[\s\S]|[^"\\])*)"/g;
          // Skip the `"options"` key match itself by slicing after `[`
          const bracketIdx = arrTail.indexOf('[');
          const afterBracket = bracketIdx >= 0 ? arrTail.slice(bracketIdx + 1) : '';
          let m: RegExpExecArray | null;
          while ((m = itemRe.exec(afterBracket)) !== null) {
            try {
              const val = JSON.parse(`"${m[1]}"`) as string;
              if (val.trim()) options.push(val);
            } catch {
              const val = m[1].replace(/\\"/g, '"').trim();
              if (val) options.push(val);
            }
          }
        }
        return {
          t: 'check',
          prompt: prompt.trim(),
          options,
          ...(multi ? { multi: true } : {}),
        };
      }
    }
  }
  return null;
}

/**
 * Parses streamed or completed AI teaching output into structured TeachingBlock[].
 * Handles:
 * 1. Clean JSON Lines (one JSON object per line)
 * 2. Multi-line pretty-printed JSON objects
 * 3. Accidental ```json / ```jsonl fences
 * 4. Partial streaming lines (smooth live typing)
 * 5. Pure Markdown fallback if a weaker free model ignores the JSONL schema
 */
export function parseTeachingOutput(raw: string, isStreaming = false): TeachingBlock[] {
  const withoutThink = stripThinkTags(raw);
  if (!withoutThink) return [];

  // Strip ONLY a wrapping outer ```jsonl / ```json / ``` fence when its body starts with `{` protocol JSON,
  // never touching internal Markdown code fences inside pure Markdown replies.
  let core = withoutThink.trim();
  const outerFenceMatch = core.match(/^```(?:jsonl?|ndjson)?[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/i);
  if (outerFenceMatch && /^\s*\{/.test(outerFenceMatch[1])) {
    core = outerFenceMatch[1].trim();
  }
  const unfenced = preNormalizeProtocolText(core);

  if (!unfenced) return [];

  const blocks: TeachingBlock[] = [];
  const plainLines: string[] = [];

  const lines = unfenced.split(/\r?\n/);
  let jsonBuffer = '';
  let braceDepth = 0;
  let inString = false;
  let escapeNext = false;
  let inMarkdownFence = false;

  const flushPlain = () => {
    const joined = plainLines.join('\n').trim();
    plainLines.length = 0;
    if (joined && !/^```(?:jsonl?|ndjson)?\s*$/i.test(joined)) {
      blocks.push({ t: 'text', md: joined });
    }
  };

  const emitCompletedCandidate = (candidateRaw: string) => {
    const candidate = candidateRaw.trim();
    if (!candidate) return;
    const parsedBlock = tryParseJsonBlock(candidate, !isStreaming);
    if (parsedBlock) {
      flushPlain();
      blocks.push(parsedBlock);
      return;
    }
    if (isProtocolCandidate(candidate)) {
      const recovered = tryRecoverProtocolCandidate(candidate);
      if (recovered) {
        flushPlain();
        blocks.push(recovered);
      }
      // Never dump malformed raw `{"t":"view|hints|check"...}` protocol JSON into plain prose
      return;
    }
    plainLines.push(stripLeakedProtocolWrapper(candidate));
  };

  const resetJsonState = () => {
    jsonBuffer = '';
    braceDepth = 0;
    inString = false;
    escapeNext = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      if (jsonBuffer) jsonBuffer += '\n';
      else if (plainLines.length) plainLines.push('');
      continue;
    }

    // If previous multi-line JSON buffer got stuck open and a brand-new protocol line starts,
    // recover/flush the old buffer first so one malformed line cannot poison following blocks.
    if (jsonBuffer && isProtocolCandidate(trimmed)) {
      emitCompletedCandidate(jsonBuffer);
      resetJsonState();
    }

    if (!jsonBuffer) {
      if (/^\s*```/.test(trimmed)) {
        // Skip bare ```jsonl / ``` wrapper markers around JSONL protocol lines when not inside a code block
        if (!inMarkdownFence && /^```(?:jsonl?|ndjson)?\s*$/i.test(trimmed)) {
          const nextNonEmpty = lines.slice(i + 1).find((l) => l.trim().length > 0)?.trim() || '';
          if (isProtocolCandidate(nextNonEmpty)) {
            continue;
          }
          if (/^```\s*$/.test(trimmed) && blocks.length > 0 && plainLines.length === 0) {
            continue;
          }
        }
        inMarkdownFence = !inMarkdownFence;
        plainLines.push(line);
        continue;
      }
      if (inMarkdownFence) {
        plainLines.push(line);
        continue;
      }
    }

    // Fast path: standalone single-line complete JSON object with nothing trailing on the line
    if (!jsonBuffer && /^\{\s*"/.test(trimmed) && !/\}\s*\{/.test(trimmed)) {
      const parsedBlock = tryParseJsonBlock(trimmed, !isStreaming);
      if (parsedBlock) {
        flushPlain();
        blocks.push(parsedBlock);
        continue;
      }
    }

    // Character-by-character scanner: supports multiple JSON objects on one line (e.g. `{...} {...}`)
    // as well as inline prose mixed before/after protocol JSON objects, without splitting non-JSON `{...}` like $\frac{1}{2}$.
    let pos = 0;
    let linePlain = '';
    const flushLinePlain = () => {
      if (linePlain.trim()) {
        plainLines.push(stripLeakedProtocolWrapper(linePlain.trim()));
      }
      linePlain = '';
    };
    if (jsonBuffer) {
      jsonBuffer += '\n';
    }
    while (pos < line.length) {
      if (!jsonBuffer) {
        const nextBrace = line.indexOf('{', pos);
        if (nextBrace === -1) {
          linePlain += line.slice(pos);
          flushLinePlain();
          break;
        }
        const sliceFromBrace = line.slice(nextBrace);
        // Only start JSON capture on actual protocol objects or standalone pretty-printed `{`
        const looksLikeJsonStart =
          isProtocolCandidate(sliceFromBrace) ||
          (trimmed === '{' && /^\{\s*$/.test(sliceFromBrace)) ||
          (/^\{\s*"t"\s*:\s*$/.test(sliceFromBrace));
        if (!looksLikeJsonStart) {
          linePlain += line.slice(pos, nextBrace + 1);
          pos = nextBrace + 1;
          if (pos >= line.length) flushLinePlain();
          continue;
        }
        linePlain += line.slice(pos, nextBrace);
        flushLinePlain();
        pos = nextBrace;
        braceDepth = 0;
        inString = false;
        escapeNext = false;
      }

      // Advance inside active JSON object until braceDepth returns to 0
      let closedAt = -1;
      for (let c = pos; c < line.length; c++) {
        const ch = line[c];
        jsonBuffer += ch;
        if (escapeNext) {
          escapeNext = false;
          continue;
        }
        if (ch === '\\' && inString) {
          escapeNext = true;
          continue;
        }
        if (ch === '"') {
          inString = !inString;
          continue;
        }
        if (!inString) {
          if (ch === '{') braceDepth++;
          else if (ch === '}') {
            braceDepth--;
            if (braceDepth <= 0) {
              closedAt = c;
              break;
            }
          }
        }
      }

      if (closedAt !== -1) {
        const candidate = jsonBuffer.trim();
        resetJsonState();
        emitCompletedCandidate(candidate);
        pos = closedAt + 1;
      } else {
        break;
      }
    }
  }

  // Handle incomplete trailing JSON buffer while streaming or truncated
  if (jsonBuffer.trim()) {
    const candidate = jsonBuffer.trim();
    if (isStreaming) {
      const partial = tryParsePartialStreamingLine(candidate);
      if (partial) {
        flushPlain();
        blocks.push(partial);
      }
    } else {
      emitCompletedCandidate(candidate);
    }
  }

  flushPlain();
  if (!isStreaming && !blocks.some((b) => b.t === 'check')) {
    const lastIdx = blocks.length - 1;
    const lastBlock = blocks[lastIdx];
    if (lastIdx >= 0 && lastBlock?.t === 'text') {
      const recovered = extractTrailingPlainTextCheck(lastBlock.md);
      if (recovered) {
        blocks.splice(lastIdx, 1, ...recovered);
      }
    }
  }
  return blocks
    .map(normalizeBlock)
    .filter((b) => (b.t === 'text' ? b.md.length > 0 : true));
}

/**
 * Recovers plain-text trailing A./B./C./D. multiple-choice questions emitted when a
 * lightweight model (e.g., GLM-4-Flash) drifts out of JSONL format, turning them
 * into interactive `check` cards.
 */
export function extractTrailingPlainTextCheck(md: string): TeachingBlock[] | null {
  if (!md || md.length < 18) return null;
  // Never rewrite content inside fenced code blocks
  const lastFenceEnd = md.lastIndexOf('```');
  const searchFloor = Math.max(0, lastFenceEnd !== -1 ? lastFenceEnd + 3 : 0, md.length - 1100);
  const tail = md.slice(searchFloor);

  // Locate start of Option A (supports line start or inline whitespace before A.)
  const aRegex = /(?:^|[\r\n]\s*|\s{1,4})(?:\*\*)?A\s*[.、．)]\s+/g;
  let lastAMatch: RegExpExecArray | null = null;
  let am: RegExpExecArray | null;
  while ((am = aRegex.exec(tail)) !== null) {
    lastAMatch = am;
  }
  if (!lastAMatch) return null;

  const prefixPad = lastAMatch[0].match(/^\s*/)?.[0].length ?? 0;
  const aAbsIdx = searchFloor + lastAMatch.index + prefixPad;
  const optionsZone = md.slice(aAbsIdx);

  // Sequentially extract A, B, [C, D, E] markers inside optionsZone
  const letters = ['A', 'B', 'C', 'D', 'E'] as const;
  const markers: Array<{ letter: string; matchStart: number; textStart: number }> = [];
  let cursor = 0;
  for (const letter of letters) {
    const re = new RegExp(
      letter === 'A'
        ? `^(?:\\*\\*)?A\\s*[.、．)]\\s+`
        : `(?:^|[\\r\\n]\\s*|\\s+)(?:\\*\\*)?${letter}\\s*[.、．)]\\s+`
    );
    const slice = optionsZone.slice(cursor);
    const m = re.exec(slice);
    if (!m) break;
    const matchStart = cursor + m.index;
    const textStart = matchStart + m[0].length;
    markers.push({ letter, matchStart, textStart });
    cursor = textStart;
  }

  if (markers.length < 2) return null;

  const trailingBoilerplateRe =
    /[\r\n\s]*(?:请选择(?:最符合[^。！？\n]*的)?(?:一个)?选项[。！!]?|请点击或回复[选项字母A-E。！]*|你会选哪[一]?[个项][？?]?|你选哪[一]?[个项][？?]?)\s*$/u;

  const options: string[] = [];
  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].textStart;
    const end = i + 1 < markers.length ? markers[i + 1].matchStart : optionsZone.length;
    let body = optionsZone.slice(start, end).trim();
    if (i === markers.length - 1) {
      // Split off any newline paragraph following option list if present
      const dblNl = body.search(/\n{2,}/);
      if (dblNl !== -1) body = body.slice(0, dblNl).trim();
      body = body.replace(trailingBoilerplateRe, '').trim();
    }
    body = body.replace(/\*\*$/, '').trim();
    if (!body || body.length > 150) return null;
    options.push(`${markers[i].letter}. ${body}`);
  }

  // Extract question prompt from the tail of prose right before Option A
  const beforeA = md.slice(0, aAbsIdx).trimEnd();
  const paragraphs = beforeA.split(/\n{2,}/);
  let leadPara = (paragraphs.pop() || '').trim();
  let prompt = '请选择最符合的一项：';
  let remainingLead = '';

  const leadLines = leadPara.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (leadLines.length > 0) {
    let lastLine = leadLines.pop()!;
    lastLine = lastLine
      .replace(/以下(?:是)?(?:几个)?选项[，,:：]?\s*(?:请选择(?:最符合[^：:。\n]*的)?(?:一个)?[：:]?)?\s*$/u, '')
      .replace(/请选择(?:最符合[^：:。\n]*的)?(?:一个)?(?:选项)?[：:]?\s*$/u, '')
      .trim();
    if (lastLine.length >= 4 && lastLine.length <= 160) {
      prompt = lastLine;
      remainingLead = leadLines.join('\n').trim();
    } else if (lastLine.length > 160) {
      // Pull just the final sentence if leadPara combined narrative + question on one line
      const sentMatch = lastLine.match(/^(.*[。！!])([^。！!]{6,140})$/);
      if (sentMatch) {
        remainingLead = [...leadLines, sentMatch[1]].join('\n').trim();
        prompt = sentMatch[2].trim();
      } else {
        remainingLead = [...leadLines, lastLine].join('\n').trim();
      }
    } else {
      remainingLead = leadLines.join('\n').trim();
    }
  }

  const bodyParts = [...paragraphs, ...(remainingLead ? [remainingLead] : [])]
    .map((p) => p.trim())
    .filter(Boolean);
  const leadingMd = bodyParts.join('\n\n').trim();

  const recovered: TeachingBlock[] = [];
  if (leadingMd) recovered.push({ t: 'text', md: leadingMd });
  recovered.push({ t: 'check', prompt, options });
  return recovered;
}

function escapeRawControlCharsInStrings(input: string): string {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (esc) {
      out += ch;
      esc = false;
      continue;
    }
    if (ch === '\\' && inStr) {
      out += ch;
      esc = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      out += ch;
      continue;
    }
    if (inStr) {
      if (ch === '\n') {
        out += '\\n';
        continue;
      }
      if (ch === '\r') continue;
      if (ch === '\t') {
        out += '\\t';
        continue;
      }
    }
    out += ch;
  }
  return out;
}

function closeTruncatedJson(candidate: string): string | null {
  let s = escapeRawControlCharsInStrings(candidate).replace(/,\s*([}\]])/g, '$1').trim();
  if (!s.startsWith('{')) return null;

  const tryClose = (raw: string): string | null => {
    let inStr = false;
    let esc = false;
    const stack: string[] = [];
    let trimmed = raw;

    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === '\\' && inStr) {
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === '{') stack.push('}');
        else if (ch === '[') stack.push(']');
        else if ((ch === '}' || ch === ']') && stack.length > 0 && stack[stack.length - 1] === ch) {
          stack.pop();
        }
      }
    }

    if (esc) trimmed = trimmed.slice(0, -1);
    if (inStr) trimmed += '"';

    // Remove dangling trailing comma, colon, or lonely key without value
    trimmed = trimmed
      .replace(/,\s*$/, '')
      .replace(/:\s*$/, ': null')
      .replace(/,\s*"[^"]*"\s*$/, '');

    // Recompute stack cleanly after cleanup
    inStr = false;
    esc = false;
    const finalStack: string[] = [];
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === '\\' && inStr) {
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === '{') finalStack.push('}');
        else if (ch === '[') finalStack.push(']');
        else if ((ch === '}' || ch === ']') && finalStack.length > 0 && finalStack[finalStack.length - 1] === ch) {
          finalStack.pop();
        }
      }
    }

    const closed = (trimmed + finalStack.reverse().join('')).replace(/,\s*([}\]])/g, '$1');
    try {
      JSON.parse(closed);
      return closed;
    } catch {
      return null;
    }
  };

  // First try closing directly at current end
  const direct = tryClose(s);
  if (direct) return direct;

  // Otherwise backtrack to earlier complete '}' object boundaries to salvage complete items
  let cutPos = s.lastIndexOf('}');
  let attempts = 0;
  while (cutPos > 0 && attempts < 24) {
    const salvaged = tryClose(s.slice(0, cutPos + 1));
    if (salvaged) return salvaged;
    cutPos = s.lastIndexOf('}', cutPos - 1);
    attempts++;
  }
  return null;
}

/**
 * Extracts a single JSON object from an LLM response (tolerating markdown fences, `<think>` tags,
 * trailing commas, unescaped control chars, and truncated outputs hitting max_tokens).
 */
export function extractJsonObject<T>(raw: string): T {
  const cleaned = stripThinkTags(raw)
    .replace(/^```(?:json)?\s*\r?\n/i, '')
    .replace(/\r?\n```\s*$/i, '')
    .trim();

  // 1. Direct parse first
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Continue to recovery strategies
  }

  const start = cleaned.indexOf('{');
  if (start === -1) {
    throw new Error('模型返回的不是有效的 JSON 格式，请重试或更换更稳定的模型。');
  }

  // 2. Outermost {...} slice
  const end = cleaned.lastIndexOf('}');
  if (end > start) {
    const slice = cleaned.slice(start, end + 1);
    try {
      return JSON.parse(slice) as T;
    } catch {
      // 3. Syntax normalization (trailing commas & raw newlines in strings)
      const normalized = escapeRawControlCharsInStrings(slice).replace(/,\s*([}\]])/g, '$1');
      try {
        return JSON.parse(normalized) as T;
      } catch {
        // Fall through to truncation recovery
      }
    }
  }

  // 4. Truncated JSON recovery (e.g., max_tokens cut off mid-array)
  const repaired = closeTruncatedJson(cleaned.slice(start));
  if (repaired) {
    return JSON.parse(repaired) as T;
  }

  throw new Error('模型返回的 JSON 结构不完整，请重试或适当拆分资料后重新上传。');
}
