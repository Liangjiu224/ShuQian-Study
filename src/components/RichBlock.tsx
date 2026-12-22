import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  INLINE_SPEAKER_SVG,
  Maximize2,
  RotateCcw,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from './ShuQianIcons';
import { SmoothCollapse } from './SmoothCollapse';
import { createSafeMarkdown, openSafeExternalUrl, sanitizeExternalHref } from '../core/ai/safe-links';
import { useBackLayer } from '../core/navigation/back-stack';
export { openSafeExternalUrl, sanitizeExternalHref };
import type {
  AppLanguage,
  DrawViewBlock,
  ForeignTargetLang,
  FuriganaPosition,
  SourceBlock,
  SourceCitationItem,
  SourceConsensusLevel,
  StepsViewBlock,
  TeachingBlock,
} from '../core/types';
import {
  AcademicVerifyResult,
  buildExternalVerifyLinks,
  buildVerifyQuery,
  verifyAcademicSource,
} from '../core/pedagogy/academic-verify';
import { getDict } from '../core/i18n/translations';
import { parseTeachingOutput, sanitizeNoteHighlightMarkers } from '../core/ai/jsonl-parser';
import { isStepVisible, sanitizeTeachingSvg } from '../core/ai/svg-sanitizer';
import {
  ConcreteSpeechLang,
  isForeignLanguageStudy,
  normalizeSpeechSettings,
  speechController,
  splitTextForForeignInline,
  useSpeechState,
} from '../core/speech/tts';
import { useStore } from '../core/store/store';

export interface RichBlockProps {
  block: TeachingBlock;
  compact?: boolean;
  onSelectOption?: (optionText: string) => void;
  selectedOption?: string;
  onSaveModel?: (payload: {
    title: string;
    summary: string;
    kind: 'draw' | 'steps' | 'formula';
    svg?: string;
    steps?: { say: string }[];
    formulaTex?: string;
    formulaParts?: { sym: string; means: string }[];
    formulaRead?: string;
  }) => void;
  onOpenVerify?: () => void;
  onPracticeSimilar?: () => void;
  onNextStep?: () => void;
  nextStepLabel?: string;
  onViewPlan?: () => void;
  viewPlanLabel?: string;
  masteryHeading?: string;
  savedTitles?: string[];
  disabled?: boolean;
  contextLang?: ConcreteSpeechLang;
}

function renderTex(tex: unknown, displayMode: boolean) {
  const safe = typeof tex === 'string' ? tex : tex == null ? '' : String(tex);
  if (!safe.trim()) return '';
  return katex.renderToString(safe, { displayMode, throwOnError: false, trust: false });
}

function transformOutsideCodeAndMath(
  src: string,
  opts: { maskMath?: boolean },
  fn: (safeText: string) => string
): string {
  if (!src) return src;
  const masks: string[] = [];
  const maskToken = (match: string) => {
    const idx = masks.length;
    masks.push(match);
    return `\uE000WLRB${idx}\uE001`;
  };
  let work = src
    .replace(/```[\s\S]*?```/g, maskToken)
    .replace(/`[^`\n]+`/g, maskToken);
  if (opts.maskMath) {
    work = work
      .replace(/\$\$[\s\S]+?\$\$/g, maskToken)
      .replace(/(?<!\\)\$(?!\$)(?:\\[^\n]|[^$\\\n])+\$/g, maskToken);
  }
  const transformed = fn(work);
  return masks.length ? transformed.replace(/\uE000WLRB(\d+)\uE001/g, (_m, i: string) => masks[Number(i)] ?? '') : transformed;
}

// Normalize \(...\) and \[...\] delimiters to $...$ and $$...$$ outside code blocks/spans
function normalizeMathDelimiters(src: string): string {
  if (!src || (!src.includes('\\(') && !src.includes('\\['))) return src;
  return transformOutsideCodeAndMath(src, { maskMath: false }, (work) =>
    work
      .replace(/\\\[([\s\S]+?)\\\]/g, (_m, inner: string) => `$$${inner}$$`)
      .replace(/\\\(([^\n]+?)\\\)/g, (_m, inner: string) => `$${inner}$`)
  );
}

// Protect raw `|` inside inline KaTeX math ($|\alpha|^2$, $P(A|B)$) on Markdown table rows so GFM does not split table cells
export function escapePipesInTableMath(src: string): string {
  if (!src || !src.includes('|') || !src.includes('$')) return src;
  return src
    .split('\n')
    .map((line) => {
      if (!/^\s*\|/.test(line)) return line;
      return line.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, (m, inner: string) =>
        inner.includes('|') ? `$${inner.replace(/(?<!\\)\|/g, '\\vert ')}$` : m
      );
    })
    .join('\n');
}

// Normalize CJK fullwidth / ASCII punctuation adjacent to `**bold**` delimiters so CommonMark
// never leaves literal `**` around phrases like `有没有**「xxx」**这条` or `看**（核心）**点`.
const CJK_OR_PUNCT_EDGE_RE =
  /^[「」『』【】《》〈〉（）()[\]“”‘’"'，。！？：；、…—～·]|.*[「」『』【】《》〈〉（）()[\]“”‘’"'，。！？：；、…—～·]$/;

export function normalizeCjkBoldDelimiters(src: string): string {
  if (!src || !src.includes('**')) return src;
  const masks: string[] = [];
  const maskToken = (match: string) => {
    const idx = masks.length;
    masks.push(match);
    return `\uE000WLMSK${idx}\uE001`;
  };

  // Mask fenced code blocks, inline code spans, and KaTeX math so we never touch code or math operators.
  let work = src
    .replace(/```[\s\S]*?```/g, maskToken)
    .replace(/`[^`\n]+`/g, maskToken)
    .replace(/\$\$[\s\S]+?\$\$/g, maskToken)
    .replace(/(?<!\\)\$(?!\$)(?:\\[^\n]|[^$\\\n])+\$/g, maskToken);

  work = work.replace(
    /(?<!\*)\*\*(?!\s|\*)((?:(?!\*\*)[^\n])+?)(?<!\s|\*)\*\*(?!\*)/g,
    (full, inner: string, offset: number, fullStr: string) => {
      const prevChar = offset > 0 ? fullStr[offset - 1] : '';
      const nextChar = fullStr[offset + full.length] || '';
      const hasTightNeighbor =
        (prevChar !== '' && !/\s/.test(prevChar)) || (nextChar !== '' && !/\s/.test(nextChar));
      if (hasTightNeighbor && CJK_OR_PUNCT_EDGE_RE.test(inner)) {
        return `<strong>${inner}</strong>`;
      }
      return full;
    }
  );

  if (masks.length === 0) return work;
  return work.replace(/\uE000WLMSK(\d+)\uE001/g, (_m, i: string) => masks[Number(i)] ?? '');
}

// Escape raw HTML/SVG tags leaked in Markdown prose or user quotes outside code/math so DOMPurify never mounts an unstyled black <rect>
function escapeRawSvgHtmlTags(src: string): string {
  if (!src || !src.includes('<')) return src;
  return transformOutsideCodeAndMath(src, { maskMath: true }, (work) =>
    work.replace(
      /<(\/?(?:svg|rect|circle|ellipse|line|polyline|polygon|path|text|tspan|g)\b[^>]*>)/gi,
      '&lt;$1'
    )
  );
}

// Consume math & multi-color student notebook highlights as atomic Markdown tokens
const displayMath = /^\$\$((?:\\[\s\S]|(?!\$\$)[^\\])+?)\$\$/;
const inlineMath = /^\$(?!\$)((?:\\[^\n]|[^$\\\n])+)\$/;
const noteYellowRe = /^={2,}([^\n=](?:[^\n]*?[^\n=])?)={2,}/;
const noteRedRe = /^!!([^\n!](?:[^\n]*?[^\n!])?)!!/;
const noteColorRe = /^::(red|yellow|green|blue)\[([^\n\]]+)\](?:::)?/;
const markdown = createSafeMarkdown([
    {
      name: 'wlBlockMath',
      level: 'block',
      start: (src) => src.indexOf('\n$$'),
      tokenizer(src) {
        const match = displayMath.exec(src);
        if (match) return { type: 'wlBlockMath', raw: match[0], html: renderTex(match[1], true) };
      },
      renderer: (token) => token.html,
    },
    {
      name: 'wlInlineMath',
      level: 'inline',
      start: (src) => src.indexOf('$'),
      tokenizer(src) {
        const display = src.startsWith('$$');
        const match = (display ? displayMath : inlineMath).exec(src);
        if (match) return { type: 'wlInlineMath', raw: match[0], html: renderTex(match[1], display) };
      },
      renderer: (token) => token.html,
    },
    {
      name: 'wlNoteMark',
      level: 'inline',
      start(src) {
        let searchFrom = 0;
        let i1 = -1;
        while (searchFrom < src.length) {
          const found = src.indexOf('==', searchFrom);
          if (found < 0) break;
          // Do not start a highlight token at bare spaced equality comparisons like `a == b`
          if (src[found - 1] === ' ' && src[found + 2] === ' ') {
            searchFrom = found + 2;
            continue;
          }
          i1 = found;
          break;
        }
        const i2 = src.indexOf('!!');
        const i3 = src.indexOf('::');
        const candidates = [i1, i2, i3].filter((i) => i >= 0);
        return candidates.length ? Math.min(...candidates) : -1;
      },
      tokenizer(src) {
        let m = noteColorRe.exec(src);
        if (m) {
          return {
            type: 'wlNoteMark',
            raw: m[0],
            color: m[1],
            tokens: this.lexer.inlineTokens(m[2]),
          };
        }
        m = noteYellowRe.exec(src);
        if (m) {
          return {
            type: 'wlNoteMark',
            raw: m[0],
            color: 'yellow',
            tokens: this.lexer.inlineTokens(m[1]),
          };
        }
        m = noteRedRe.exec(src);
        if (m) {
          return {
            type: 'wlNoteMark',
            raw: m[0],
            color: 'red',
            tokens: this.lexer.inlineTokens(m[1]),
          };
        }
      },
      renderer(token) {
        const inner = this.parser.parseInline(token.tokens || []);
        return `<mark class="wl-note wl-note-${token.color}">${inner}</mark>`;
      },
    },
  ]);

const mathSanitizer = {
  USE_PROFILES: { html: true, mathMl: true, svg: true },
  ADD_TAGS: ['annotation', 'ruby', 'rt', 'rp', 'mark'],
  ADD_ATTR: ['encoding', 'class'],
  FORBID_TAGS: ['style', 'foreignObject', 'form', 'input', 'button'],
};

const NOTE_RED_CUE = /^(?:注意|易错|切忌|陷阱|不要|关键|核心考点|结论|记住|提醒|避坑|千万)/;
const NOTE_GREEN_CUE = /^(?:口诀|技巧|思路|切入|例句|例子|解法|规律|方法|秘诀|正确|答案|小结)/;
const NOTE_BLUE_CUE = /^(?:条件|已知|目标|区别|对比|辨析|主题|主语|宾语|助词|第[一二三四五1-5]步|概念|定义|本质)/;

/**
 * Gives standard `**bold**` spans subtle multi-color student-notebook ink differentiation
 * so key warnings (vermilion), strategies/mnemonics (pine green), conditions/contrasts (slate blue),
 * and key terms (warm accent) stand out cleanly at a glance even on existing saved turns!
 */
function styleStudentNoteEmphasis(fragment: DocumentFragment) {
  for (const el of fragment.querySelectorAll('strong')) {
    if (el.closest('mark.wl-note, .katex, code, pre')) continue;
    const txt = (el.textContent || '').trim();
    if (!txt) continue;
    if (NOTE_RED_CUE.test(txt)) {
      el.classList.add('wl-em-red');
    } else if (NOTE_GREEN_CUE.test(txt)) {
      el.classList.add('wl-em-green');
    } else if (NOTE_BLUE_CUE.test(txt)) {
      el.classList.add('wl-em-blue');
    } else {
      el.classList.add('wl-em-accent');
    }
  }
}

// INLINE_SPEAKER_SVG imported from ./ShuQianIcons (bespoke hand-drawn ShuQian acoustic bell icon)

function highlightText(fragment: DocumentFragment, quotes: string[]) {
  const terms = [...new Set(quotes.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!terms.length) return;
  const pattern = new RegExp(terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest('.katex, .katex-error, math, svg, mark, code, pre, rt, button')) nodes.push(node);
  }
  for (const node of nodes) {
    const parts = document.createDocumentFragment();
    let offset = 0;
    for (const match of node.data.matchAll(pattern)) {
      parts.append(node.data.slice(offset, match.index));
      const mark = document.createElement('mark');
      mark.className = 'wl-focus-mark';
      mark.textContent = match[0];
      parts.append(mark);
      offset = match.index! + match[0].length;
    }
    if (offset) {
      parts.append(node.data.slice(offset));
      node.replaceWith(parts);
    }
  }
}

function annotateForeignInline(
  fragment: DocumentFragment,
  lang: ForeignTargetLang,
  furiganaPos: FuriganaPosition,
  includeSpeakButtons: boolean,
  idPrefix: string
) {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.data.trim()) continue;
    // Allow inline `<code>` spans (e.g. `読（よ）む`, `ます`) to get under-Kanji furigana & optional speakers,
    // while strictly skipping fenced `<pre>` code blocks, KaTeX math, SVG diagrams, and buttons!
    if (node.parentElement?.closest('.katex, .katex-error, math, svg, pre, ruby, rt, button, .wl-foreign-run')) {
      continue;
    }
    nodes.push(node);
  }

  let seq = 0;
  for (const node of nodes) {
    const chunks = splitTextForForeignInline(node.data, lang);
    if (!chunks.some((c) => c.kind === 'foreign')) continue;

    const frag = document.createDocumentFragment();
    for (const chunk of chunks) {
      if (chunk.kind === 'plain') {
        frag.append(document.createTextNode(chunk.text));
        continue;
      }

      const wrapper = document.createElement('span');
      wrapper.className = 'wl-foreign-run';

      for (const p of chunk.parts) {
        if (p.ruby) {
          if (furiganaPos === 'inline') {
            const furi = document.createElement('span');
            furi.className = 'wl-furi-inline';
            furi.dataset.kana = p.ruby;
            const base = document.createElement('span');
            base.className = 'wl-furi-base';
            base.textContent = p.base;
            const paren = document.createElement('span');
            paren.className = 'wl-furi-paren';
            paren.setAttribute('aria-hidden', 'true');
            paren.textContent = `（${p.ruby}）`;
            furi.append(base, paren);
            wrapper.append(furi);
          } else {
            const ruby = document.createElement('ruby');
            ruby.className = `wl-ruby ${furiganaPos === 'over' ? 'wl-ruby-over' : 'wl-ruby-under'}`;
            ruby.append(document.createTextNode(p.base));
            const rt = document.createElement('rt');
            rt.textContent = p.ruby;
            ruby.append(rt);
            wrapper.append(ruby);
          }
        } else {
          wrapper.append(document.createTextNode(p.base));
        }
      }

      if (includeSpeakButtons && chunk.speakText) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wl-inline-speak';
        const speakId = `${idPrefix}-${++seq}-${chunk.speakText.slice(0, 12)}`;
        btn.dataset.speakId = speakId;
        btn.dataset.speakText = chunk.speakText;
        if (chunk.speakKana) btn.dataset.speakKana = chunk.speakKana;
        btn.dataset.speakLang = chunk.lang;
        btn.title = `点击朗读：${chunk.speakText}`;
        btn.setAttribute('aria-label', `朗读 ${chunk.speakText}`);
        btn.innerHTML = INLINE_SPEAKER_SVG;
        wrapper.append(btn);
      }

      frag.append(wrapper);
    }

    node.replaceWith(frag);
  }
}

/**
 * Renders inline text with KaTeX math (`$...$`, `\(...\)`) and optional Japanese under-Kanji ruby
 * without wrapping in block `<p>` tags — safe inside buttons, pills, titles, and compact cards!
 */
export function MathInline({
  text,
  foreignLang,
  className,
}: {
  text: string;
  foreignLang?: ConcreteSpeechLang;
  className?: string;
}) {
  const { db } = useStore();
  const speechCfg = normalizeSpeechSettings(db.settings.speech);
  const furiganaPos: FuriganaPosition = speechCfg.furiganaPosition || 'inline';
  const activeForeign = isForeignLanguageStudy(foreignLang) ? foreignLang : undefined;

  const html = useMemo(() => {
    const normalized = normalizeCjkBoldDelimiters(
      escapeRawSvgHtmlTags(sanitizeNoteHighlightMarkers(normalizeMathDelimiters(text || '')))
    );
    const parsed = markdown.parseInline(normalized, { async: false });
    const fragment = DOMPurify.sanitize(parsed, {
      ...mathSanitizer,
      RETURN_DOM_FRAGMENT: true,
    });
    if (!fragment) return { __html: '' };
    sanitizeAnchorsInFragment(fragment);
    if (activeForeign === 'ja-JP') {
      // Render Kanji under-ruby cleanly inside buttons/labels (no nested button inside button!)
      annotateForeignInline(fragment, activeForeign, furiganaPos, false, 'mi');
    }
    const template = document.createElement('template');
    template.content.append(fragment);
    return { __html: template.innerHTML };
  }, [text, activeForeign, furiganaPos]);

  return <span className={['wl-math-inline', className].filter(Boolean).join(' ')} dangerouslySetInnerHTML={html} />;
}

export function MathMarkdown({
  content,
  highlightQuotes,
  className,
  foreignLang,
}: {
  content: string;
  highlightQuotes?: string[];
  className?: string;
  foreignLang?: ConcreteSpeechLang;
}) {
  const { db } = useStore();
  const speechState = useSpeechState();
  const speechCfg = normalizeSpeechSettings(db.settings.speech);
  const furiganaPos: FuriganaPosition = speechCfg.furiganaPosition || 'inline';
  const showInlineSpeak = Boolean(speechCfg.showInlineSpeakButtons);
  const activeForeign = isForeignLanguageStudy(foreignLang) ? foreignLang : undefined;
  const hostRef = useRef<HTMLDivElement>(null);
  const prefixRef = useRef(`md-${Math.random().toString(36).slice(2, 7)}`);

  const html = useMemo(() => {
    const normalized = normalizeCjkBoldDelimiters(
      escapeRawSvgHtmlTags(
        sanitizeNoteHighlightMarkers(escapePipesInTableMath(normalizeMathDelimiters(content || '')))
      )
    );
    const fragment = DOMPurify.sanitize(markdown.parse(normalized, { async: false }), {
      ...mathSanitizer,
      RETURN_DOM_FRAGMENT: true,
    });
    if (!fragment) return { __html: '' };
    sanitizeAnchorsInFragment(fragment);
    styleStudentNoteEmphasis(fragment);
    if (highlightQuotes?.length) highlightText(fragment, highlightQuotes);
    if (activeForeign) {
      annotateForeignInline(fragment, activeForeign, furiganaPos, showInlineSpeak, prefixRef.current);
    }
    const template = document.createElement('template');
    template.content.append(fragment);
    return { __html: template.innerHTML };
  }, [content, highlightQuotes, activeForeign, furiganaPos, showInlineSpeak]);

  // Sync active/loading highlight onto the clicked inline speaker button without remounting DOM
  useEffect(() => {
    const root = hostRef.current;
    if (!root || !activeForeign) return;
    const buttons = root.querySelectorAll<HTMLButtonElement>('.wl-inline-speak');
    for (const btn of buttons) {
      const sid = btn.dataset.speakId || '';
      const active = Boolean(sid) && (speechState.speakingId === sid || speechState.loadingId === sid);
      btn.classList.toggle('is-speaking', active);
    }
  }, [speechState.speakingId, speechState.loadingId, activeForeign, html]);

  const handleClick = (e: MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href]');
    if (anchor) {
      e.preventDefault();
      e.stopPropagation();
      openSafeExternalUrl(anchor.getAttribute('href') || '');
      return;
    }
    if (!activeForeign) return;
    const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('.wl-inline-speak');
    if (!target) return;
    e.stopPropagation();
    const speakId = target.dataset.speakId || `inline-${Date.now()}`;
    const speakText = target.dataset.speakText || '';
    const speakKana = target.dataset.speakKana || undefined;
    const speakLang = (target.dataset.speakLang as ForeignTargetLang) || activeForeign;
    if (!speakText || !speakLang) return;
    void speechController.speakForeignPhrase({
      id: speakId,
      text: speakText,
      kanaReading: speakKana,
      lang: speakLang,
      settings: speechCfg,
    });
  };

  return (
    <div
      ref={hostRef}
      className={['wl-block-text', className].filter(Boolean).join(' ')}
      onClick={handleClick}
      dangerouslySetInnerHTML={html}
    />
  );
}

function Formula({ tex, display = false }: { tex: string; display?: boolean }) {
  const html = useMemo(() => ({ __html: DOMPurify.sanitize(renderTex(tex, display), mathSanitizer) }), [tex, display]);
  return <span dangerouslySetInnerHTML={html} />;
}

/**
 * Sanitizes parsed anchor elements inside a DOMFragment:
 * strips unsafe/prose-polluted hrefs down to plain text, and marks valid http(s) links.
 */
function sanitizeAnchorsInFragment(fragment: DocumentFragment) {
  for (const a of Array.from(fragment.querySelectorAll('a'))) {
    const safe = sanitizeExternalHref(a.getAttribute('href') || '');
    if (!safe) {
      a.replaceWith(document.createTextNode(a.textContent || ''));
    } else {
      a.setAttribute('href', safe);
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      a.classList.add('wl-safe-ext-link');
    }
  }
}

function parseComputedRgb(color: string): [number, number, number, number] | null {
  if (!color || color === 'none' || color === 'transparent') return null;
  const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
}

function relativeLuminance(rgb: [number, number, number, number]): number {
  const [r, g, b] = rgb.slice(0, 3).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Runtime self-healer for AI-generated SVG whiteboards:
 * 1. Contrast healer: Detects pure-black / dark-on-dark `<rect>` cards containing unreadable text
 *    and automatically restores readable surface fill (`var(--sheet)`) + subtle border.
 * 2. Text-overflow auto-fitter: Measures real `<text>` bounding boxes via `getBBox()` against
 *    their enclosing card `<rect>` (and `viewBox`) and widens uncrowded boxes or smoothly scales
 *    text down so zero characters ever spill outside their card!
 */
function repairDiagramSvg(root: HTMLElement) {
  const svg = root.querySelector('svg');
  if (!svg) return;

  const vb = svg.viewBox?.baseVal;
  const vbX = vb && vb.width > 0 ? vb.x : 0;
  const vbY = vb && vb.height > 0 ? vb.y : 0;
  const vbW = vb && vb.width > 0 ? vb.width : 640;

  interface RectBox {
    el: SVGRectElement;
    x: number;
    y: number;
    width: number;
    height: number;
    area: number;
  }

  const rectBoxes: RectBox[] = [];
  for (const rect of svg.querySelectorAll<SVGRectElement>('rect')) {
    try {
      const bb = rect.getBBox();
      if (bb.width >= 48 && bb.height >= 24) {
        rectBoxes.push({ el: rect, x: bb.x, y: bb.y, width: bb.width, height: bb.height, area: bb.width * bb.height });
      }
    } catch {
      // ignore unrendered rects
    }
  }

  const textEls = Array.from(svg.querySelectorAll<SVGTextElement>('text'));
  const textBoxes: Array<{ el: SVGTextElement; bb: DOMRect }> = [];
  for (const txt of textEls) {
    if (!txt.textContent?.trim()) continue;
    try {
      const bb = txt.getBBox();
      if (bb.width > 0 && bb.height > 0) textBoxes.push({ el: txt, bb });
    } catch {
      // ignore
    }
  }

  // Pass 1: Heal pure-black or low-contrast card rects enclosing dark text
  for (const rb of rectBoxes) {
    if (rb.width > vbW * 0.96) continue;
    const cs = window.getComputedStyle(rb.el);
    const fillRgb = parseComputedRgb(cs.fill);
    if (!fillRgb || fillRgb[3] < 0.15) continue;
    const rectLum = relativeLuminance(fillRgb);
    const insideTexts = textBoxes.filter(({ bb }) => {
      const cx = bb.x + Math.min(bb.width / 2, 24);
      const cy = bb.y + bb.height / 2;
      return cx >= rb.x - 4 && cx <= rb.x + rb.width + 4 && cy >= rb.y - 2 && cy <= rb.y + rb.height + 2;
    });
    if (!insideTexts.length) continue;

    const firstTxtRgb = parseComputedRgb(window.getComputedStyle(insideTexts[0].el).fill);
    const txtLum = firstTxtRgb ? relativeLuminance(firstTxtRgb) : 0.1;
    const contrast = (Math.max(rectLum, txtLum) + 0.05) / (Math.min(rectLum, txtLum) + 0.05);
    const isSolidBlackCard = fillRgb[0] <= 12 && fillRgb[1] <= 12 && fillRgb[2] <= 12 && fillRgb[3] > 0.7;

    if (isSolidBlackCard || (rectLum < 0.1 && txtLum < 0.25 && contrast < 2.3)) {
      rb.el.style.fill = 'var(--sheet)';
      if (!cs.stroke || cs.stroke === 'none') {
        rb.el.style.stroke = 'var(--rule-crisp)';
        rb.el.style.strokeWidth = '1.2';
      }
    }
  }

  // Pass 2: Prevent any `<text>` from overflowing its card `<rect>` or SVG `viewBox`
  for (const { el } of textBoxes) {
    let bb: DOMRect;
    try {
      bb = el.getBBox();
    } catch {
      continue;
    }
    if (bb.width <= 0) continue;

    const cy = bb.y + bb.height / 2;
    const anchor = (el.getAttribute('text-anchor') || window.getComputedStyle(el).textAnchor || 'start').toLowerCase();
    const probeX = anchor === 'middle' ? bb.x + bb.width / 2 : anchor === 'end' ? bb.x + bb.width - 8 : bb.x + 8;

    // Find tightest card rect containing this text row
    let container: RectBox | null = null;
    for (const rb of rectBoxes) {
      if (rb.width > vbW * 0.94) continue;
      if (cy >= rb.y - 2 && cy <= rb.y + rb.height + 2 && probeX >= rb.x - 6 && probeX <= rb.x + rb.width + 6) {
        if (!container || rb.area < container.area) container = rb;
      }
    }

    const padX = container ? 12 : 8;
    let minX = container ? container.x + padX : vbX + padX;
    let maxX = container ? container.x + container.width - padX : vbX + vbW - padX;
    let avail = maxX - minX;
    if (avail <= 24) continue;

    let overflowRight = bb.x + bb.width - maxX;
    let overflowLeft = minX - bb.x;

    // If text overflows its card on the right, gently widen the card if there is open canvas space
    if (container && overflowRight > 2 && !el.hasAttribute('data-wl-fitted')) {
      const rightLimit = rectBoxes.reduce((limit, other) => {
        if (other === container || other.width > vbW * 0.94) return limit;
        const vertOverlap = other.y < container!.y + container!.height && other.y + other.height > container!.y;
        if (vertOverlap && other.x >= container!.x + container!.width - 2) {
          return Math.min(limit, other.x - 10);
        }
        return limit;
      }, vbX + vbW - 12);

      const maxGrow = Math.max(0, rightLimit - (container.x + container.width));
      const growBy = Math.min(maxGrow, Math.ceil(overflowRight + 8));
      if (growBy >= 6) {
        container.width += growBy;
        container.el.setAttribute('width', String(Math.round(container.width)));
        maxX = container.x + container.width - padX;
        avail = maxX - minX;
        overflowRight = bb.x + bb.width - maxX;
      }
    }

    if (overflowRight > 1.5 || overflowLeft > 1.5) {
      el.setAttribute('data-wl-fitted', '1');
      const curFs = parseFloat(window.getComputedStyle(el).fontSize) || 14;
      const ratio = Math.min(1, (avail - 2) / bb.width);

      // Shift anchor x slightly left if start-aligned text has extra padding on the left
      if (anchor === 'start' && overflowRight > 1.5 && bb.x - minX > 4) {
        const shift = Math.min(bb.x - minX, overflowRight);
        const curX = parseFloat(el.getAttribute('x') || String(bb.x));
        if (!Number.isNaN(curX)) {
          el.setAttribute('x', String(Math.round((curX - shift) * 10) / 10));
        }
      } else if (anchor === 'middle' && container) {
        el.setAttribute('x', String(Math.round((container.x + container.width / 2) * 10) / 10));
      }

      // Gently scale font-size down so the text fits cleanly without clipping
      const nextFs = Math.max(10.5, Math.floor(curFs * Math.max(0.72, ratio * 0.96) * 10) / 10);
      el.style.fontSize = `${nextFs}px`;

      // Final check: if still slightly wider than available box, apply subtle spacing fit
      try {
        const after = el.getBBox();
        if (after.width > avail) {
          el.setAttribute('textLength', String(Math.floor(avail)));
          el.setAttribute('lengthAdjust', 'spacingAndGlyphs');
        }
      } catch {
        // ignore
      }
    }
  }
}

// Keep the SVG subtree stable when the player changes its controls or caption.
const Diagram = memo(function Diagram({ html, alt }: { html: string; alt: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !html) return;
    repairDiagramSvg(el);
    // Re-check once custom webfonts finish loading (LxgwWenKai / Noto Serif CJK widths differ slightly!)
    let active = true;
    const fontsReady = document.fonts?.ready;
    if (fontsReady) {
      fontsReady.then(() => {
        if (active && stageRef.current) repairDiagramSvg(stageRef.current);
      }).catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [html]);

  return html
    ? <div ref={stageRef} className="wl-svg-stage" role="img" aria-label={alt} dangerouslySetInnerHTML={{ __html: html }} />
    : <p>{alt}</p>;
});

interface DiagramLightboxProps {
  open: boolean;
  onClose: () => void;
  title: string;
  alt: string;
  html: string;
  stepFilter?: number | 'all';
}

function clampScale(v: number): number {
  return Math.max(1, Math.min(4, Math.round(v * 100) / 100));
}

function DiagramLightbox({ open, onClose, title, alt, html, stepFilter }: DiagramLightboxProps) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [rotated, setRotated] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<
    | { mode: 'pan'; startX: number; startY: number; origX: number; origY: number; moved: boolean }
    | { mode: 'pinch'; startDist: number; startScale: number }
    | null
  >(null);
  const lastTapRef = useRef(0);
  const lightboxWheelRef = useRef<(dy: number) => void>(() => {});

  useEffect(() => {
    if (!open) return;
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setRotated(false);
    pointersRef.current.clear();
    gestureRef.current = null;
  }, [open, html]);

  useBackLayer(open, onClose, 40);

  useEffect(() => {
    const el = stageRef.current;
    if (!open || !el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      lightboxWheelRef.current(ev.deltaY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [open]);

  useEffect(() => {
    if (!open || !stageRef.current) return;
    for (const el of stageRef.current.querySelectorAll<SVGElement>('[data-say]')) {
      el.style.display = 'none';
      el.setAttribute('aria-hidden', 'true');
    }
    if (stepFilter !== undefined) {
      for (const el of stageRef.current.querySelectorAll<SVGElement>('[data-step]')) {
        const visible = stepFilter === 'all' || isStepVisible(el.getAttribute('data-step'), stepFilter);
        el.style.opacity = visible ? '1' : '0';
        el.style.pointerEvents = visible ? '' : 'none';
        if (visible) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden', 'true');
      }
    }
  }, [open, html, stepFilter]);

  if (!open || typeof document === 'undefined') return null;

  const zoomTo = (next: number) => {
    const clamped = clampScale(next);
    setScale(clamped);
    if (clamped <= 1.01) {
      setOffset({ x: 0, y: 0 });
    }
  };
  lightboxWheelRef.current = (dy: number) => zoomTo(scale + (dy < 0 ? 0.25 : -0.25));

  const resetView = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setRotated(false);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      gestureRef.current = { mode: 'pinch', startDist: dist, startScale: scale };
    } else if (pointersRef.current.size === 1) {
      gestureRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origX: offset.x,
        origY: offset.y,
        moved: false,
      };
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gestureRef.current;
    if (!g) return;
    if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      zoomTo(g.startScale * (dist / g.startDist));
    } else if (g.mode === 'pan') {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) g.moved = true;
      if (scale > 1.02 || rotated) {
        setOffset({ x: g.origX + dx, y: g.origY + dy });
      }
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2 && g?.mode === 'pinch') {
      gestureRef.current = null;
    } else if (pointersRef.current.size === 0) {
      if (g?.mode === 'pan' && !g.moved) {
        const now = Date.now();
        if (now - lastTapRef.current < 320) {
          zoomTo(scale > 1.2 ? 1 : 2);
          lastTapRef.current = 0;
        } else {
          lastTapRef.current = now;
        }
      }
      gestureRef.current = null;
    }
  };

  return createPortal(
    <div
      className="wl-diagram-lightbox-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="wl-diagram-lightbox-shell wl-card">
        <header className="wl-diagram-lightbox-topbar">
          <div className="wl-diagram-lightbox-title">
            <Maximize2 size={14} color="var(--accent)" />
            <strong><MathInline text={title} /></strong>
          </div>
          <button
            type="button"
            className="wl-win-btn wl-diagram-lightbox-close"
            aria-label="关闭大图"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>

        <div
          ref={stageRef}
          className="wl-diagram-lightbox-stage"
          title="双指捏合或滚轮缩放 · 放大或横屏时可单指拖动 · 双击切换 1× / 2×"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div
            className={`wl-diagram-lightbox-canvas ${rotated ? 'is-rotated' : ''}`}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})${rotated ? ' rotate(90deg)' : ''}`,
            }}
          >
            <Diagram html={html} alt={alt} />
          </div>

          <div
            className="wl-diagram-lightbox-dock"
            role="toolbar"
            aria-label="看图缩放与旋转控制"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              aria-label="缩小"
              disabled={scale <= 1}
              onClick={() => zoomTo(scale - 0.5)}
            >
              <ZoomOut size={14} />
            </button>
            <span className="wl-diagram-zoom-pct">{Math.round(scale * 100)}%</span>
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              aria-label="放大"
              disabled={scale >= 4}
              onClick={() => zoomTo(scale + 0.5)}
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className={`wl-btn wl-btn-sm ${rotated ? 'wl-btn-soft' : 'wl-btn-ghost'}`}
              aria-pressed={rotated}
              onClick={() => {
                setRotated((r) => !r);
                setOffset({ x: 0, y: 0 });
              }}
            >
              <RotateCcw size={13} />
              <span>{rotated ? '恢复竖屏' : '横屏 90°'}</span>
            </button>
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm"
              onClick={resetView}
            >
              重置
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function DrawCard({ block, bookmark, disabled }: { block: DrawViewBlock; bookmark: ReactNode; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const html = useMemo(() => sanitizeTeachingSvg(block.svg), [block.svg]);
  return (
    <section className="wl-view-card">
      <header className="wl-view-header">
        <strong><MathInline text={block.title} /></strong>
        <div className="wl-view-header-actions">
          {html && (
            <button
              type="button"
              className="wl-btn wl-btn-ghost wl-btn-sm wl-steps-zoom-btn"
              aria-label={`放大查看：${block.title}`}
              disabled={disabled}
              onClick={() => setOpen(true)}
            >
              <Maximize2 size={13} />
              <span>放大查看</span>
            </button>
          )}
          {bookmark}
        </div>
      </header>
      <button
        type="button"
        className="wl-diagram-zoom"
        aria-label={`放大查看：${block.title}`}
        disabled={disabled || !html}
        onClick={() => setOpen(true)}
        style={{ width: '100%', padding: 0, cursor: 'zoom-in', background: 'transparent', border: 0 }}
      >
        <Diagram html={html} alt={block.alt} />
      </button>
      <DiagramLightbox
        open={open}
        onClose={() => setOpen(false)}
        title={block.title}
        alt={block.alt}
        html={html}
      />
    </section>
  );
}

function countSvgSteps(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  let last = 1;
  for (const el of template.content.querySelectorAll('[data-step]')) {
    const numbers = (el.getAttribute('data-step') || '').split(/[,-]/);
    for (const value of numbers) {
      const page = Number(value);
      if (Number.isSafeInteger(page)) last = Math.max(last, page);
    }
  }
  return last;
}

function stripInlineSayNodes(html: string): string {
  if (!html || !html.includes('data-say')) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const el of template.content.querySelectorAll('[data-say]')) {
    el.remove();
  }
  return template.innerHTML;
}

function StepsCard({
  block,
  bookmark,
  disabled,
  contextLang,
}: {
  block: StepsViewBlock;
  bookmark: ReactNode;
  disabled?: boolean;
  contextLang?: ConcreteSpeechLang;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const html = useMemo(() => stripInlineSayNodes(sanitizeTeachingSvg(block.svg)), [block.svg]);
  const svgSteps = useMemo(() => countSvgSteps(html), [html]);
  const total = Math.max(svgSteps, block.steps.length);
  const [page, setPage] = useState(1);
  const step = Math.min(page, total);
  const [expanded, setExpanded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const prevStepRef = useRef(1);

  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    const prevStep = prevStepRef.current;
    const advancing = !expanded && step > prevStep;
    const allowDrawAnim =
      advancing &&
      typeof document !== 'undefined' &&
      document.documentElement.dataset.ambient !== '0' &&
      !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    for (const el of root.querySelectorAll<SVGElement>('[data-say]')) {
      el.style.display = 'none';
      el.setAttribute('aria-hidden', 'true');
    }

    const newlyRevealed: SVGElement[] = [];
    for (const el of root.querySelectorAll<SVGElement>('[data-step]')) {
      const attr = el.getAttribute('data-step');
      const visible = expanded || isStepVisible(attr, step);
      const wasVisible = isStepVisible(attr, prevStep);
      el.style.opacity = visible ? '1' : '0';
      el.style.pointerEvents = visible ? '' : 'none';
      if (visible) {
        el.removeAttribute('aria-hidden');
        if (allowDrawAnim && !wasVisible) newlyRevealed.push(el);
      } else {
        el.setAttribute('aria-hidden', 'true');
      }
    }

    // Live-pen SVG stroke-dashoffset animation for newly added step strokes/arrows
    if (newlyRevealed.length > 0) {
      const geoSelector = 'path, line, polyline, polygon, circle, ellipse, rect';
      const shapes: SVGGeometryElement[] = [];
      for (const node of newlyRevealed) {
        if (node.matches(geoSelector) && typeof (node as unknown as SVGGeometryElement).getTotalLength === 'function') {
          shapes.push(node as unknown as SVGGeometryElement);
        }
        for (const child of node.querySelectorAll<SVGGeometryElement>(geoSelector)) {
          if (typeof child.getTotalLength === 'function') shapes.push(child);
        }
      }
      shapes.forEach((shape, idx) => {
        try {
          const cs = window.getComputedStyle(shape);
          if (!cs.stroke || cs.stroke === 'none') return;
          const len = shape.getTotalLength();
          if (!Number.isFinite(len) || len <= 1 || len > 4000) return;
          // Preserve dashed strokes without overriding author dash patterns
          if (cs.strokeDasharray && cs.strokeDasharray !== 'none') return;
          shape.style.transition = 'none';
          shape.style.strokeDasharray = `${len}`;
          shape.style.strokeDashoffset = `${len}`;
          shape.getBoundingClientRect();
          const delayMs = Math.min(idx * 42, 220);
          shape.style.transition = `stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`;
          shape.style.strokeDashoffset = '0';
          window.setTimeout(() => {
            shape.style.strokeDasharray = '';
            shape.style.strokeDashoffset = '';
            shape.style.transition = '';
          }, 560 + delayMs);
        } catch {
          // Ignore non-rendered SVG geometry
        }
      });
    }

    prevStepRef.current = expanded ? total : step;
  }, [html, step, expanded, total]);

  // Listen to desktop StudyRoom keyboard navigation (`ArrowLeft` / `ArrowRight`)
  useEffect(() => {
    if (disabled || total <= 1) return;
    const onStepNav = (ev: Event) => {
      const ce = ev as CustomEvent<{ delta: -1 | 1; handled?: boolean }>;
      if (!ce.detail || ce.detail.handled) return;
      const root = stage.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      if (rect.height <= 0 || rect.bottom < 80 || rect.top > window.innerHeight - 60) return;
      ce.detail.handled = true;
      setExpanded(false);
      setPage((curr) => {
        const clamped = Math.min(curr, total);
        return Math.max(1, Math.min(total, clamped + ce.detail.delta));
      });
    };
    window.addEventListener('shuqian:step-nav', onStepNav);
    return () => window.removeEventListener('shuqian:step-nav', onStepNav);
  }, [disabled, total]);

  function goTo(next: number) {
    setExpanded(false);
    setPage(next);
  }
  return (
    <section className="wl-view-card">
      <header className="wl-view-header">
        <strong><MathInline text={block.title} foreignLang={contextLang} /></strong>
        {html && (
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm wl-steps-zoom-btn"
            aria-label={`放大查看：${block.title}`}
            disabled={disabled}
            onClick={() => setLightboxOpen(true)}
          >
            <Maximize2 size={13} />
            <span>放大查看</span>
          </button>
        )}
      </header>
      <div
        ref={stage}
        className="wl-steps-stage-clickable"
        style={{ cursor: html && !disabled ? 'zoom-in' : undefined }}
        onClick={() => {
          if (html && !disabled) setLightboxOpen(true);
        }}
      >
        <Diagram html={html} alt={block.alt} />
      </div>
      <DiagramLightbox
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        title={block.title}
        alt={block.alt}
        html={html}
        stepFilter={expanded ? 'all' : step}
      />
      <div className={`wl-step-caption ${expanded ? 'is-expanded' : ''}`} aria-live="polite">
        {expanded ? (
          <ol>
            {block.steps.map(({ say }, i) => (
              <li key={i}>
                <MathMarkdown content={say} foreignLang={contextLang} />
              </li>
            ))}
          </ol>
        ) : (
          block.steps[step - 1] && (
            <>
              <span className="wl-step-caption-badge">第 {step} 步</span>
              <div className="wl-step-caption-body">
                <MathMarkdown content={block.steps[step - 1].say} foreignLang={contextLang} />
              </div>
            </>
          )
        )}
      </div>
      <div className="wl-steps-controls">
        <div className="wl-step-dots" role="group" aria-label="跳到指定步骤">
          {Array.from({ length: total }, (_, i) => {
            const number = i + 1;
            const current = !expanded && number === step;
            return (
              <button
                key={number}
                type="button"
                className={`wl-step-dot ${current ? 'current' : number < step ? 'passed' : ''}`}
                aria-label={`跳到第 ${number} 步`}
                aria-current={current ? 'step' : undefined}
                disabled={disabled}
                onClick={() => goTo(number)}
              />
            );
          })}
        </div>
        <span className="wl-step-count" aria-live="polite">
          {expanded ? `全部 ${total} 步` : `第 ${step} / ${total} 步`}
        </span>
        <div className="wl-check-options">
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm"
            disabled={disabled || step === 1}
            onClick={() => goTo(step - 1)}
          >
            上一步
          </button>
          <button
            type="button"
            className="wl-btn wl-btn-soft wl-btn-sm"
            disabled={disabled}
            onClick={() => goTo(expanded || step === total ? 1 : step + 1)}
          >
            {expanded || step === total ? '重看一遍' : '下一步'}
          </button>
          <button
            type="button"
            className="wl-btn wl-btn-ghost wl-btn-sm"
            disabled={disabled}
            aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '返回分步' : '全部展开'}
          </button>
          {bookmark}
        </div>
      </div>
    </section>
  );
}

function TextCard({ md, foreignLang }: { md: string; foreignLang?: ConcreteSpeechLang }) {
  const prefix = md.match(/^(?:\s*\[(?:VERDICT:[^\]\n]*|PASS|RETRY)\]\s*)+/i)?.[0] ?? '';
  const status = prefix.match(/\[(PASS|RETRY)\]/i)?.[1].toUpperCase();
  return (
    <div>
      {status && (
        <span className={`wl-tag ${status === 'PASS' ? 'ok' : 'accent'}`}>
          {status === 'PASS' ? '已通过' : '再试一次'}
        </span>
      )}
      <MathMarkdown content={md.slice(prefix.length)} foreignLang={foreignLang} />
    </div>
  );
}

const CONSENSUS_META: Record<SourceConsensusLevel, { label: string; cls: string }> = {
  consensus: { label: '学界共识', cls: 'is-consensus' },
  classic: { label: '经典理论', cls: 'is-classic' },
  debated: { label: '仍有争议', cls: 'is-debated' },
  emerging: { label: '前沿假说', cls: 'is-emerging' },
};

function SourceCitationCard({ block }: { block: SourceBlock }) {
  const { db } = useStore();
  const allowLiveVerify = db.settings.academicVerification?.enabled !== false;
  const [open, setOpen] = useState(false);
  const [verifyMap, setVerifyMap] = useState<Record<number, AcademicVerifyResult>>({});
  const [loadingMap, setLoadingMap] = useState<Record<number, boolean>>({});

  const triggerVerify = async (idx: number, item: SourceCitationItem) => {
    setLoadingMap((prev) => ({ ...prev, [idx]: true }));
    try {
      const res = await verifyAcademicSource(item);
      setVerifyMap((prev) => ({ ...prev, [idx]: res }));
    } finally {
      setLoadingMap((prev) => ({ ...prev, [idx]: false }));
    }
  };

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next && allowLiveVerify) {
      block.items.forEach((item, idx) => {
        if (!verifyMap[idx] && !loadingMap[idx]) {
          void triggerVerify(idx, item);
        }
      });
    }
  };

  if (!block.items.length) return null;

  return (
    <aside className="wl-source-card" aria-label="来源考据与学术出处">
      <button
        type="button"
        className="wl-source-toggle"
        aria-expanded={open}
        onClick={handleToggle}
      >
        <span className="wl-source-toggle-left">
          <BookOpen size={14} color="var(--accent)" />
          <span>来源考据 · 附 {block.items.length} 项学术出处</span>
        </span>
        <span className="wl-source-toggle-right">
          <span className="wl-source-hint">{open ? '收起' : '展开核查'}</span>
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </button>

      <SmoothCollapse open={open}>
        <div className="wl-source-list">
          {block.items.map((item, idx) => {
            const consensusInfo = item.consensus ? CONSENSUS_META[item.consensus] : null;
            const query = buildVerifyQuery(item);
            const links = query ? buildExternalVerifyLinks(query) : null;
            const res = verifyMap[idx];
            const loading = Boolean(loadingMap[idx]);
            const topPaper = res?.papers[0];
            const wiki = res?.wikiSummary;

            return (
              <div key={`${item.title}-${idx}`} className="wl-source-item">
                <div className="wl-source-item-head">
                  <strong className="wl-source-title">{item.title}</strong>
                  <div className="wl-source-badges">
                    {consensusInfo && (
                      <span className={`wl-source-badge ${consensusInfo.cls}`}>{consensusInfo.label}</span>
                    )}
                    {item.field && <span className="wl-tag">{item.field}</span>}
                  </div>
                </div>

                {(item.authors || item.author || item.year || item.work) && (
                  <div className="wl-source-meta">
                    {[item.authors || item.author, item.year, item.work].filter(Boolean).join(' · ')}
                  </div>
                )}

                {item.note && <div className="wl-source-note">{item.note}</div>}

                {allowLiveVerify && (
                  <div className="wl-source-verify-box">
                    {loading ? (
                      <span className="wl-source-verify-status">正在联网交叉核验 OpenAlex 与维基百科…</span>
                    ) : res ? (
                      res.status === 'ok' ? (
                        <div className="wl-source-verify-hit">
                          <span className="wl-source-verify-ok">
                            <CheckCircle2 size={13} />
                            <span>已交叉核验</span>
                          </span>
                          {topPaper && (() => {
                            const safePaperUrl = sanitizeExternalHref(topPaper.url);
                            return safePaperUrl ? (
                              <a
                                href={safePaperUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="wl-source-verify-link"
                              >
                                OpenAlex：{topPaper.title}
                                {topPaper.year ? ` (${topPaper.year})` : ''}
                                <ExternalLink size={11} />
                              </a>
                            ) : (
                              <span className="wl-source-verify-link">
                                OpenAlex：{topPaper.title}
                                {topPaper.year ? ` (${topPaper.year})` : ''}
                              </span>
                            );
                          })()}
                          {wiki && (() => {
                            const safeWikiUrl = sanitizeExternalHref(wiki.url);
                            return safeWikiUrl ? (
                              <a
                                href={safeWikiUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="wl-source-verify-link"
                              >
                                维基百科：{wiki.title}
                                <ExternalLink size={11} />
                              </a>
                            ) : (
                              <span className="wl-source-verify-link">维基百科：{wiki.title}</span>
                            );
                          })()}
                        </div>
                      ) : (
                        <span className="wl-source-verify-status">
                          {res.status === 'error'
                            ? '当前网络受限或离线，建议点下方学术链接直接查阅'
                            : '未匹配到精确 OpenAlex/维基词条，建议下方二次查证'}
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        className="wl-btn wl-btn-ghost wl-btn-sm"
                        onClick={() => void triggerVerify(idx, item)}
                      >
                        <ShieldCheck size={13} />
                        <span>联网核验出处</span>
                      </button>
                    )}
                  </div>
                )}

                {links && (
                  <div className="wl-source-ext-links">
                    <a href={links.baiduScholar} target="_blank" rel="noopener noreferrer" className="wl-source-ext-pill">
                      <span>百度学术</span>
                      <ExternalLink size={11} />
                    </a>
                    <a href={links.wikipediaZh} target="_blank" rel="noopener noreferrer" className="wl-source-ext-pill">
                      <span>中文维基</span>
                      <ExternalLink size={11} />
                    </a>
                    <a href={links.googleScholar} target="_blank" rel="noopener noreferrer" className="wl-source-ext-pill">
                      <span>Scholar</span>
                      <ExternalLink size={11} />
                    </a>
                  </div>
                )}
              </div>
            );
          })}
          <div className="wl-source-disclaimer">
            AI 提供的理论背景仅供参考；关键结论建议结合下方学术检索链接或教材原典交叉核实。
          </div>
        </div>
      </SmoothCollapse>
    </aside>
  );
}

export function computeStableStepsKey(title: string | undefined, svg: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < svg.length; i++) {
    hash ^= svg.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${title || ''}:${svg.length}:${(hash >>> 0).toString(16)}`;
}

function BlockContent({
  block,
  onSelectOption,
  selectedOption,
  onOpenVerify,
  onPracticeSimilar,
  onNextStep,
  nextStepLabel,
  onViewPlan,
  viewPlanLabel,
  masteryHeading,
  onSaveModel,
  savedTitles,
  disabled,
  contextLang,
}: RichBlockProps) {
  function bookmark(payload: Parameters<NonNullable<RichBlockProps['onSaveModel']>>[0]) {
    if (!onSaveModel) return null;
    const saved = Boolean(savedTitles?.includes(payload.title));
    const Icon = saved ? BookmarkCheck : Bookmark;
    const lang = (typeof document !== 'undefined' ? (document.documentElement.lang as AppLanguage) : 'zh-CN') || 'zh-CN';
    const t = getDict(lang);
    return (
      <button
        type="button"
        className={`wl-btn wl-btn-sm ${saved ? 'wl-btn-soft' : 'wl-btn-ghost'}`}
        disabled={disabled}
        aria-pressed={saved}
        title={saved ? t.savedTooltip : t.saveToModel}
        onClick={() => onSaveModel(payload)}
      >
        <Icon size={14} />
        <span>{saved ? t.savedToggle : t.saveToModel}</span>
      </button>
    );
  }

  switch (block.t) {
    case 'focus':
      return (
        <aside className="wl-block-focus">
          <Crosshair size={15} aria-hidden="true" />
          <span>
            对应原题条件：『<MathInline text={block.quote} foreignLang={contextLang} />』
          </span>
        </aside>
      );
    case 'text':
      return <TextCard md={block.md} foreignLang={contextLang} />;
    case 'source':
      return <SourceCitationCard block={block} />;
    case 'mastery_ready':
      return (
        <section className="wl-mastery-card">
          <div>
            <strong>{masteryHeading || '这道题的核心要点已经掌握啦'}</strong>
            <MathMarkdown content={block.summary} foreignLang={contextLang} />
            {onViewPlan && (
              <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--ink-2)' }}>
                接下来想先查看「学习计划」里的最新进度，还是直接继续下一节？
              </p>
            )}
          </div>
          <div className="wl-mastery-actions">
            {onPracticeSimilar && (
              <button
                type="button"
                className="wl-btn wl-btn-primary wl-btn-sm"
                disabled={disabled}
                onClick={onPracticeSimilar}
              >
                再出一道同题型类似题练手
              </button>
            )}
            {onOpenVerify && (
              <button
                type="button"
                className="wl-btn wl-btn-ok wl-btn-sm"
                disabled={disabled}
                onClick={onOpenVerify}
              >
                费曼复述画模型
              </button>
            )}
            {onNextStep && (
              <button
                type="button"
                className={onViewPlan ? 'wl-btn wl-btn-primary wl-btn-sm' : 'wl-btn wl-btn-ghost wl-btn-sm'}
                disabled={disabled}
                onClick={onNextStep}
              >
                {nextStepLabel || '进入下一题 →'}
              </button>
            )}
            {onViewPlan && (
              <button
                type="button"
                className="wl-btn wl-btn-soft wl-btn-sm"
                disabled={disabled}
                onClick={onViewPlan}
              >
                {viewPlanLabel || '查看学习计划进度'}
              </button>
            )}
          </div>
        </section>
      );
    case 'hints':
      return null;
    case 'check':
      return (
        <section className="wl-check-card">
          <MathMarkdown content={block.prompt} foreignLang={contextLang} />
          <div className="wl-check-options">
            {block.options.map((opt, i) => {
              const isSelected = Boolean(selectedOption && selectedOption === opt);
              return (
                <button
                  key={i}
                  type="button"
                  className={isSelected ? 'wl-check-pill is-selected wl-btn-soft' : 'wl-check-pill'}
                  aria-pressed={isSelected}
                  style={
                    isSelected
                      ? {
                          borderColor: 'var(--accent)',
                          background: 'var(--accent-soft)',
                          color: 'var(--ink)',
                          fontWeight: 600,
                        }
                      : undefined
                  }
                  disabled={disabled || !onSelectOption}
                  onClick={() => onSelectOption?.(opt)}
                >
                  <MathInline text={opt} foreignLang={contextLang} />
                </button>
              );
            })}
          </div>
        </section>
      );
    case 'view':
      switch (block.kind) {
        case 'draw':
          return (
            <DrawCard
              block={block}
              disabled={disabled}
              bookmark={bookmark({
                kind: 'draw',
                title: block.title,
                summary: block.alt,
                svg: block.svg,
              })}
            />
          );
        case 'steps':
          return (
            <StepsCard
              key={computeStableStepsKey(block.title, block.svg)}
              block={block}
              disabled={disabled}
              contextLang={contextLang}
              bookmark={bookmark({
                kind: 'steps',
                title: block.title,
                summary: block.alt,
                svg: block.svg,
                steps: block.steps,
              })}
            />
          );
        case 'formula': {
          const title = block.title || '公式拆解';
          return (
            <section className="wl-view-card">
              <header className="wl-view-header">
                <strong><MathInline text={title} foreignLang={contextLang} /></strong>
                {bookmark({
                  kind: 'formula',
                  title,
                  summary: block.read,
                  formulaTex: block.tex,
                  formulaParts: block.parts,
                  formulaRead: block.read,
                })}
              </header>
              <div className="wl-formula-card">
                <div className="wl-formula-display">
                  <Formula tex={block.tex} display />
                </div>
                <div className="wl-formula-parts">
                  {(block.parts || []).map((part, i) => {
                    const raw = part as { sym?: string; means?: string; symbol?: string; meaning?: string };
                    const sym = raw.sym ?? raw.symbol ?? '';
                    const means = raw.means ?? raw.meaning ?? '';
                    return (
                      <div key={i} className="wl-formula-part">
                        <Formula tex={sym} />
                        <span><MathInline text={means} foreignLang={contextLang} /></span>
                      </div>
                    );
                  })}
                </div>
                <div className="wl-formula-read">
                  <strong>大白话怎么读</strong>
                  <MathMarkdown content={block.read} foreignLang={contextLang} />
                </div>
              </div>
            </section>
          );
        }
        case 'compare':
          return (
            <section className="wl-view-card">
              <header className="wl-view-header">
                <strong><MathInline text={block.title || '对比一下'} foreignLang={contextLang} /></strong>
              </header>
              <div style={{ overflowX: 'auto' }}>
                <table className="wl-compare-card">
                  <thead>
                    <tr>
                      <th scope="col">对比项</th>
                      {block.items.map(({ name }, i) => (
                        <th key={i} scope="col">
                          <MathMarkdown content={name} foreignLang={contextLang} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map(({ aspect, values }, i) => (
                      <tr key={i}>
                        <th scope="row">
                          <MathInline text={aspect} foreignLang={contextLang} />
                        </th>
                        {block.items.map((_, j) => (
                          <td key={j}>
                            <MathMarkdown content={values[j] ?? ''} foreignLang={contextLang} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {block.bottom && (
                <div className="wl-compare-bottom">
                  <MathMarkdown content={block.bottom} foreignLang={contextLang} />
                </div>
              )}
            </section>
          );
      }
  }
}

const layout = `
  .wl-rich-block { min-width: 0; }
  .wl-rich-block .wl-step-dots { flex-wrap: wrap; }
  .wl-step-dot { border: 0; padding: 0; }
  .wl-step-count { font-variant-numeric: tabular-nums; font-size: .85em; }
  .wl-step-caption:not(:empty) { padding: 8px 14px; }
  .wl-rich-compact :is(.wl-view-header,.wl-svg-stage,.wl-steps-controls,.wl-formula-card,.wl-check-card,.wl-mastery-card) { padding: 8px 10px; }
  .wl-rich-compact .wl-block-text { font-size: 13px; line-height: 1.55; }
  .wl-rich-compact .wl-mastery-card { flex-wrap: wrap; }
  .wl-diagram-lightbox { width: min(94vw, 1080px); max-height: 90vh; padding: 0; overflow: auto; }
  .wl-diagram-lightbox .wl-diagram-svg { max-width: none; }
  .wl-diagram-lightbox::backdrop { background: rgba(47,39,34,.45); }
`;

export function RichBlock(props: RichBlockProps) {
  const recoveredBlocks = useMemo(() => {
    if (props.block.t !== 'text') return null;
    if (!/"t"\s*:\s*"(?:view|hints|check|text|focus|mastery_ready|source)"/.test(props.block.md)) {
      return null;
    }
    const parsed = parseTeachingOutput(props.block.md, false);
    if (!parsed.length) return null;
    if (parsed.length === 1 && parsed[0].t === 'text' && parsed[0].md === props.block.md) {
      return null;
    }
    return parsed;
  }, [props.block]);

  return (
    <div className={props.compact ? 'wl-rich-block wl-rich-compact' : 'wl-rich-block'}>
      <style href="wl-rich-block-layout" precedence="component">
        {layout}
      </style>
      {recoveredBlocks ? (
        recoveredBlocks.map((rb, idx) => <BlockContent key={`rec_${idx}`} {...props} block={rb} />)
      ) : (
        <BlockContent {...props} />
      )}
    </div>
  );
}
