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

const SVG_DOMPURIFY_CONFIG = {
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
};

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
    (_m, openTag: string, body: string) => `${openTag}${body}</text>`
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
    .replace(
      /<rect\b([^>]*\bclass\s*=\s*["'][^"']*\bbox\b[^"']*["'][^>]*?)(\/?)>/gi,
      (_m, attrs: string, selfClose: string) => {
        let next = attrs;
        if (!/\bfill\s*=|\bfill\s*:/i.test(next)) next += ' fill="var(--sheet)"';
        if (!/\bstroke\s*=|\bstroke\s*:/i.test(next)) next += ' stroke="var(--rule)"';
        if (!/\brx\s*=/i.test(next)) next += ' rx="8"';
        return `<rect${next}${selfClose}>`;
      }
    )
    .replace(/<text\b([^>]*\bclass\s*=\s*["'][^"']*\btext\b[^"']*["'][^>]*)>/gi, (_m, attrs: string) => {
      let next = attrs;
      if (!/\bfill\s*=|\bfill\s*:/i.test(next)) next += ' fill="var(--ink)"';
      return `<text${next}>`;
    })
    .replace(
      /<(path|line)\b([^>]*\bclass\s*=\s*["'][^"']*\barrow\b[^"']*["'][^>]*?)(\/?)>/gi,
      (_m, tag: string, attrs: string, selfClose: string) => {
        let next = attrs;
        if (!/\bfill\s*=|\bfill\s*:/i.test(next)) next += ' fill="none"';
        if (!/\bstroke\s*=|\bstroke\s*:/i.test(next)) next += ' stroke="var(--accent)"';
        if (!/\bstroke-width\s*=/i.test(next)) next += ' stroke-width="2"';
        return `<${tag}${next}${selfClose}>`;
      }
    );

  return out;
}

function normalizeCssVarExpr(expr: string, prop: 'fill' | 'stroke'): string {
  const defaultFallback = prop === 'stroke' ? '--rule' : '--sheet';
  return expr.replace(
    /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/gi,
    (_m, rawVar: string, explicitFallback?: string) => {
      const resolvedVar = normalizeSvgVarName(rawVar.toLowerCase(), defaultFallback);
      const fb = explicitFallback ? `, ${explicitFallback.trim()}` : '';
      return `var(${resolvedVar}${fb})`;
    }
  );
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
    const fixed = attrs.replace(
      /fill(\s*:\s*|\s*=\s*["'])var\(--sheet\)/gi,
      (_m2, sep: string) => `fill${sep}var(--ink)`
    );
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
        () => 'fill="var(--sheet)"'
      );
      attrs = attrs.replace(
        /(\bstyle\s*=\s*["'][^"']*?\bfill\s*:\s*)(?:#000(?:000)?|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))/gi,
        (_m2, stylePrefix: string) => `${stylePrefix}var(--sheet)`
      );
    }

    if (!hasFillAttr && !hasStyleFill) {
      attrs = `${attrs} fill="var(--sheet)"`;
    }
    return `<rect${attrs}${selfClose}>`;
  });

  return out;
}

const URL_REF_ATTRS = ['fill', 'stroke', 'filter', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end', 'style'];
const SOLID_BLACK_RE = /^(?:#000(?:000)?|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))$/i;

function repairSvgDomTree(rootSvg: SVGElement, prefix: string): void {
  rootSvg.removeAttribute('width');
  rootSvg.removeAttribute('height');
  rootSvg.classList.add('wl-diagram-svg');

  const elements: Element[] = [rootSvg, ...Array.from(rootSvg.querySelectorAll('*'))];
  const idMap = new Map<string, string>();

  // 1. Scope element IDs safely via DOM attributes
  for (const el of elements) {
    const rawId = el.getAttribute('id');
    if (rawId && !rawId.startsWith(prefix)) {
      const nextId = `${prefix}${rawId}`;
      idMap.set(rawId, nextId);
      el.setAttribute('id', nextId);
    }
  }

  // 2. Update url(#...) references + validate data-step + normalize colors/rects safely via DOM APIs
  for (const el of elements) {
    if (el.hasAttribute('data-step')) {
      const stepVal = (el.getAttribute('data-step') || '').trim();
      if (!/^[\d,\-\s]+$/.test(stepVal)) {
        el.removeAttribute('data-step');
      }
    }

    if (idMap.size > 0) {
      for (const attrName of URL_REF_ATTRS) {
        const val = el.getAttribute(attrName);
        if (!val || !val.includes('url(#')) continue;
        const updated = val.replace(/url\(#([^)]+)\)/g, (full, refId: string) => {
          const mapped = idMap.get(refId.trim());
          return mapped ? `url(#${mapped})` : full;
        });
        if (updated !== val) el.setAttribute(attrName, updated);
      }
    }

    const fillVal = el.getAttribute('fill');
    if (fillVal) {
      let nextFill = normalizeCssVarExpr(fillVal, 'fill');
      if (el.tagName.toLowerCase() === 'text' || el.tagName.toLowerCase() === 'tspan') {
        nextFill = nextFill.replace(/var\(--sheet\)/gi, () => 'var(--ink)');
      }
      if (nextFill !== fillVal) el.setAttribute('fill', nextFill);
    }

    const strokeVal = el.getAttribute('stroke');
    if (strokeVal) {
      const nextStroke = normalizeCssVarExpr(strokeVal, 'stroke');
      if (nextStroke !== strokeVal) el.setAttribute('stroke', nextStroke);
    }

    const styleVal = el.getAttribute('style');
    if (styleVal) {
      let nextStyle = styleVal
        .replace(/(fill\s*:\s*)([^;]+)/gi, (_m, p: string, v: string) => `${p}${normalizeCssVarExpr(v, 'fill')}`)
        .replace(/(stroke\s*:\s*)([^;]+)/gi, (_m, p: string, v: string) => `${p}${normalizeCssVarExpr(v, 'stroke')}`);
      if (el.tagName.toLowerCase() === 'text' || el.tagName.toLowerCase() === 'tspan') {
        nextStyle = nextStyle.replace(/(fill\s*:\s*)var\(--sheet\)/gi, (_m, p: string) => `${p}var(--ink)`);
      }
      if (nextStyle !== styleVal) el.setAttribute('style', nextStyle);
    }

    if (el.tagName.toLowerCase() === 'rect') {
      const attrFill = (el.getAttribute('fill') || '').trim();
      const st = el.getAttribute('style') || '';
      const hasStyleFill = /\bfill\s*:/i.test(st);
      const w = Number(el.getAttribute('width') || 100);
      const h = Number(el.getAttribute('height') || 40);
      const isCardBox = (!Number.isFinite(w) || w >= 40) && (!Number.isFinite(h) || h >= 22);

      if (isCardBox && attrFill && SOLID_BLACK_RE.test(attrFill)) {
        el.setAttribute('fill', 'var(--sheet)');
      } else if (isCardBox && hasStyleFill) {
        const replacedStyle = st.replace(
          /(\bfill\s*:\s*)(?:#000(?:000)?|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))/gi,
          (_m, p: string) => `${p}var(--sheet)`
        );
        if (replacedStyle !== st) el.setAttribute('style', replacedStyle);
      }

      if (!attrFill && !hasStyleFill) {
        el.setAttribute('fill', 'var(--sheet)');
      }
    }
  }
}

/**
 * Sanitizes AI-generated SVG diagrams and scopes internal IDs (e.g., marker / gradient IDs)
 * so multiple diagrams on the same page never collide.
 * Strictly strips scripts, foreignObject, external images, links, and inline event handlers.
 * All attribute/class/ID mutations happen via DOM APIs BEFORE a final DOMPurify defense-in-depth pass
 * (never via post-DOMPurify regex string surgery).
 */
export function sanitizeTeachingSvg(rawSvg: string, scopePrefix?: string): string {
  if (!rawSvg || !rawSvg.includes('<svg')) return '';

  const prefix = scopePrefix || `wl_svg_${++svgCounter}_`;

  // Strip dangerous tags and repair unclosed `<text>` / bare `--var` / missing `</svg>` BEFORE DOMPurify
  const preCleaned = repairSvgColorsAndRects(
    normalizeBareCssVarsAndTags(
      rawSvg
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
        .replace(/<image\b[^>]*\/?>/gi, '')
        .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    )
  );

  // If DOM is available (browser / Electron renderer / happy-dom), mutate ONLY the sanitized DOM Fragment
  // and run a final DOMPurify string pass so zero post-purification regex manipulation ever occurs.
  if (typeof document !== 'undefined' && typeof DOMPurify.sanitize === 'function') {
    const purifiedFrag = DOMPurify.sanitize(`<div>${preCleaned}</div>`, {
      ...SVG_DOMPURIFY_CONFIG,
      RETURN_DOM_FRAGMENT: true,
    }) as unknown as DocumentFragment;

    if (!purifiedFrag) return '';
    const wrapper = document.createElement('div');
    wrapper.appendChild(purifiedFrag);
    const rootSvg = wrapper.querySelector('svg');
    if (!rootSvg) return '';

    repairSvgDomTree(rootSvg, prefix);

    // Defense-in-depth final DOMPurify pass after DOM mutations; never alter the returned string afterward
    const finalSafe = String(DOMPurify.sanitize(`<div>${rootSvg.outerHTML}</div>`, SVG_DOMPURIFY_CONFIG));
    return finalSafe.includes('<svg') ? finalSafe : '';
  }

  // Fallback for DOM-less Node environments: do any attribute/ID prep BEFORE DOMPurify
  const ids = new Set<string>();
  preCleaned.replace(/\bid=["']([^"']+)["']/g, (_m, id: string) => {
    ids.add(id);
    return _m;
  });

  let preScoped = preCleaned;
  for (const id of ids) {
    if (id.startsWith(prefix)) continue;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const newId = `${prefix}${id}`;
    preScoped = preScoped
      .replace(new RegExp(`\\bid=(["'])${escaped}\\1`, 'g'), () => `id="${newId}"`)
      .replace(new RegExp(`url\\(#${escaped}\\)`, 'g'), () => `url(#${newId})`);
  }

  preScoped = preScoped.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    const withoutSize = attrs
      .replace(/\bwidth=["'][^"']*["']/gi, '')
      .replace(/\bheight=["'][^"']*["']/gi, '');
    if (/\bclass\s*=\s*["']([^"']*)["']/i.test(withoutSize)) {
      const merged = withoutSize.replace(
        /\bclass\s*=\s*["']([^"']*)["']/i,
        (_m2, cls: string) => {
          const parts = cls.split(/\s+/).filter(Boolean);
          if (!parts.includes('wl-diagram-svg')) parts.push('wl-diagram-svg');
          return `class="${parts.join(' ')}"`;
        }
      );
      return `<svg${merged}>`;
    }
    return `<svg${withoutSize} class="wl-diagram-svg">`;
  });

  const purified = String(DOMPurify.sanitize(preScoped, SVG_DOMPURIFY_CONFIG));
  return purified && purified.includes('<svg') ? purified : '';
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
