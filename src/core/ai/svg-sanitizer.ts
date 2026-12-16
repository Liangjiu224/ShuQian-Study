import DOMPurify from 'dompurify';

let svgCounter = 0;

const SVG_CSS_VAR_ALIASES: Record<string, string> = {
  '--bg': '--paper',
  '--bg-page': '--paper',
  '--background': '--paper',
  '--bg-soft': '--paper-2',
  '--bg-subtle': '--paper-2',
  '--bg-muted': '--paper-2',
  '--paper-soft': '--paper-2',
  '--surface': '--sheet',
  '--surface-2': '--paper-2',
  '--card': '--sheet',
  '--card-bg': '--sheet',
  '--card-surface': '--sheet',
  '--box': '--sheet',
  '--box-bg': '--sheet',
  '--panel': '--sheet',
  '--panel-bg': '--sheet',
  '--fill': '--sheet',
  '--border': '--rule',
  '--border-soft': '--rule-soft',
  '--line': '--rule',
  '--stroke': '--rule',
  '--divider': '--rule-soft',
  '--text': '--ink',
  '--text-primary': '--ink',
  '--fg': '--ink',
  '--foreground': '--ink',
  '--color': '--ink',
  '--ink-1': '--ink',
  '--text-muted': '--ink-2',
  '--text-secondary': '--ink-2',
  '--ink-muted': '--ink-2',
  '--muted': '--ink-2',
  '--secondary': '--ink-2',
  '--primary': '--accent',
  '--brand': '--accent',
  '--highlight': '--accent',
  '--primary-soft': '--accent-soft',
  '--accent-bg': '--accent-soft',
  '--highlight-soft': '--marker',
  '--success': '--ok',
  '--green': '--ok',
  '--success-soft': '--ok-soft',
  '--green-soft': '--ok-soft',
  '--danger': '--err',
  '--error': '--err',
  '--red': '--err',
  '--danger-soft': '--err-soft',
  '--error-soft': '--err-soft',
  '--red-soft': '--err-soft',
  '--warn': '--accent',
  '--warning': '--accent',
  '--yellow': '--marker',
};

const KNOWN_SVG_CSS_VARS = new Set([
  '--ink',
  '--ink-2',
  '--ink-3',
  '--rule',
  '--rule-soft',
  '--rule-crisp',
  '--sheet',
  '--paper',
  '--paper-2',
  '--accent',
  '--accent-hover',
  '--accent-soft',
  '--accent-on',
  '--marker',
  '--ok',
  '--ok-soft',
  '--ok-border',
  '--err',
  '--err-soft',
  '--card-bg',
  '--card-bg-sub',
  '--card-bg-control',
]);

function normalizeSvgVarName(varName: string, fallback: string): string {
  const mapped = SVG_CSS_VAR_ALIASES[varName] || varName;
  return KNOWN_SVG_CSS_VARS.has(mapped) ? mapped : fallback;
}

export function normalizeBareCssVarsAndTags(svg: string): string {
  let out = svg;
  if (!/<\/svg>/i.test(out)) {
    out = `${out}</svg>`;
  }

  // Close unclosed `<text ...>label` tags when the model starts the next element without `</text>`
  out = out.replace(
    /(<text\b[^>]*>)((?:(?!<\/text\b)[^<])+)(?=<(?:rect|text|path|line|circle|ellipse|polygon|polyline|g|\/svg)\b)/gi,
    '$1$2</text>'
  );

  // Repair bare `--var` values written without `var(...)`, e.g. `fill="--accent-soft"` -> `fill="var(--accent-soft)"`
  out = out
    .replace(
      /(fill|stroke)(\s*=\s*["'])\s*(--[a-zA-Z0-9_-]+)\s*(["'])/gi,
      (_m, prop: string, q1: string, cssVar: string, q2: string) => `${prop}${q1}var(${cssVar})${q2}`
    )
    .replace(
      /(fill|stroke)(\s*:\s*)(--[a-zA-Z0-9_-]+)(?=\s*[;"']|$)/gi,
      (_m, prop: string, sep: string, cssVar: string) => `${prop}${sep}var(${cssVar})`
    );

  // Hydrate common hallucinated classes (`box` / `text` / `arrow`) when explicit colors were omitted
  out = out
    .replace(/<rect\b([^>]*\bclass\s*=\s*["'][^"']*\bbox\b[^"']*["'][^>]*?)(\/?)>/gi, (_m, attrs: string, selfClose: string) => {
      let next = attrs;
      if (!/\bfill\s*=|\bfill\s*:/i.test(next)) next += ' fill="var(--sheet)"';
      if (!/\bstroke\s*=|\bstroke\s*:/i.test(next)) next += ' stroke="var(--rule)"';
      if (!/\brx\s*=/i.test(next)) next += ' rx="8"';
      return `<rect${next}${selfClose}>`;
    })
    .replace(/<text\b([^>]*\bclass\s*=\s*["'][^"']*\btext\b[^"']*["'][^>]*)>/gi, (_m, attrs: string) => {
      let next = attrs;
      if (!/\bfill\s*=|\bfill\s*:/i.test(next)) next += ' fill="var(--ink)"';
      return `<text${next}>`;
    })
    .replace(/<(path|line)\b([^>]*\bclass\s*=\s*["'][^"']*\barrow\b[^"']*["'][^>]*?)(\/?)>/gi, (_m, tag: string, attrs: string, selfClose: string) => {
      let next = attrs;
      if (!/\bfill\s*=|\bfill\s*:/i.test(next)) next += ' fill="none"';
      if (!/\bstroke\s*=|\bstroke\s*:/i.test(next)) next += ' stroke="var(--accent)"';
      if (!/\bstroke-width\s*=/i.test(next)) next += ' stroke-width="2"';
      return `<${tag}${next}${selfClose}>`;
    });

  return out;
}

/**
 * Prevents solid-black SVG cards caused by:
 * 1. LLM hallucinated/undefined CSS variables (e.g. fill: var(--surface) -> falls back to SVG default #000000)
 * 2. Omitted `fill` attribute on `<rect>` containers (SVG default fill is #000000!)
 * 3. Explicit pure black `#000`/`black` fills on card `<rect>` boxes
 */
export function repairSvgColorsAndRects(svg: string): string {
  // 1. Normalize CSS variables inside fill:/stroke: declarations in style="..." and fill/stroke attributes
  let out = svg.replace(
    /(fill|stroke)(\s*:\s*|\s*=\s*["'])\s*var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/gi,
    (_m, prop: string, sep: string, rawVar: string, explicitFallback?: string) => {
      const lowProp = prop.toLowerCase();
      const defaultFallback = lowProp === 'stroke' ? '--rule' : '--sheet';
      const resolvedVar = normalizeSvgVarName(rawVar.toLowerCase(), defaultFallback);
      const fb = explicitFallback ? `, ${explicitFallback.trim()}` : '';
      return `${prop}${sep}var(${resolvedVar}${fb})`;
    }
  );

  // 2. Fix `<text>`/`<tspan>` whose fill accidentally mapped to `--sheet` or is undefined
  out = out.replace(/<(text|tspan)\b([^>]*)>/gi, (_m, tag: string, attrs: string) => {
    const fixed = attrs.replace(/fill(\s*:\s*|\s*=\s*["'])var\(--sheet\)/gi, 'fill$1var(--ink)');
    return `<${tag}${fixed}>`;
  });

  // 3. Guard `<rect>` elements: never leave fill omitted (defaults to pure black #000 in SVG)
  //    and rewrite explicit pure-black fills (#000 / #000000 / black / rgb(0,0,0)) on cards to var(--sheet)
  out = out.replace(/<rect\b([^>]*?)(\/?)>/gi, (_m, rawAttrs: string, selfClose: string) => {
    let attrs = rawAttrs;
    const hasFillAttr = /\bfill\s*=\s*["'][^"']*["']/i.test(attrs);
    const hasStyleFill = /\bstyle\s*=\s*["'][^"']*\bfill\s*:/i.test(attrs);

    // Replace explicit solid-black fill on rect containers (unless tiny decorative dot/bar < 14px)
    const wMatch = attrs.match(/\bwidth\s*=\s*["']?(\d+(?:\.\d+)?)/i);
    const hMatch = attrs.match(/\bheight\s*=\s*["']?(\d+(?:\.\d+)?)/i);
    const w = wMatch ? Number(wMatch[1]) : 100;
    const h = hMatch ? Number(hMatch[1]) : 40;
    const isCardBox = w >= 40 && h >= 22;

    if (isCardBox) {
      attrs = attrs.replace(
        /\bfill\s*=\s*["']\s*(?:#000(?:000)?|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))\s*["']/gi,
        'fill="var(--sheet)"'
      );
      attrs = attrs.replace(
        /(\bstyle\s*=\s*["'][^"']*?\bfill\s*:\s*)(?:#000(?:000)?|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))/gi,
        '$1var(--sheet)'
      );
    }

    if (!hasFillAttr && !hasStyleFill) {
      attrs = `${attrs} fill="var(--sheet)"`;
    }
    return `<rect${attrs}${selfClose}>`;
  });

  return out;
}

/**
 * Sanitizes AI-generated SVG diagrams and scopes internal IDs (e.g., marker / gradient IDs)
 * so multiple diagrams on the same page never collide.
 * Strictly strips scripts, foreignObject, external images, links, and inline event handlers.
 */
export function sanitizeTeachingSvg(rawSvg: string, scopePrefix?: string): string {
  if (!rawSvg || !rawSvg.includes('<svg')) return '';

  const prefix = scopePrefix || `wl_svg_${++svgCounter}_`;

  // Strip dangerous tags and repair unclosed `<text>` / bare `--var` / missing `</svg>` before DOMPurify
  const preCleaned = normalizeBareCssVarsAndTags(
    rawSvg
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/<image\b[^>]*\/?>/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
  );

  const purified = DOMPurify.sanitize(preCleaned, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_ATTR: [
      'style',
      'data-step',
      'data-say',
      'viewBox',
      'preserveAspectRatio',
      'marker-end',
      'marker-start',
      'marker-mid',
      'refX',
      'refY',
      'markerWidth',
      'markerHeight',
      'orient',
      'dominant-baseline',
      'text-anchor',
      'stroke-dasharray',
      'stroke-linecap',
      'stroke-linejoin',
      'textLength',
      'lengthAdjust',
      'rx',
      'ry',
    ],
    FORBID_TAGS: ['script', 'style', 'foreignObject', 'image', 'a', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['href', 'xlink:href', 'onload', 'onerror', 'onclick', 'onmouseover'],
  });

  if (!purified || !purified.includes('<svg')) return '';

  // Scope IDs so arrows/markers/gradients from different AI diagrams never conflict
  const ids = new Set<string>();
  purified.replace(/\bid=["']([^"']+)["']/g, (_, id: string) => {
    ids.add(id);
    return _;
  });

  let scoped = purified;
  for (const id of ids) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const newId = `${prefix}${id}`;
    scoped = scoped
      .replace(new RegExp(`\\bid=(["'])${escaped}\\1`, 'g'), `id="${newId}"`)
      .replace(new RegExp(`url\\(#${escaped}\\)`, 'g'), `url(#${newId})`);
  }

  // Repair hallucinated CSS vars, missing rect fills, and accidental solid-black card boxes
  scoped = repairSvgColorsAndRects(scoped);

  // Ensure responsive viewBox sizing without hardcoded width/height breaking mobile layout
  scoped = scoped.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    const cleanedAttrs = attrs
      .replace(/\bwidth=["'][^"']*["']/gi, '')
      .replace(/\bheight=["'][^"']*["']/gi, '');
    return `<svg${cleanedAttrs} class="wl-diagram-svg">`;
  });

  return scoped;
}

/**
 * Evaluates whether a data-step spec (e.g. "2", "2-3", "1,4") is visible at currentStep (1-based).
 */
export function isStepVisible(spec: string | null, currentStep: number): boolean {
  if (!spec || !spec.trim()) return true;
  const parts = spec.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Number(startStr);
      const end = endStr && endStr.trim() ? Number(endStr) : Infinity;
      if (!Number.isNaN(start) && !Number.isNaN(end)) {
        if (currentStep >= start && currentStep <= end) return true;
      }
    } else {
      const start = Number(part);
      if (!Number.isNaN(start) && currentStep >= start) return true;
    }
  }
  return false;
}
