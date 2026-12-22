import { completeChatOnce } from '../ai/client';
import { extractJsonObject } from '../ai/jsonl-parser';
import { sanitizeTeachingSvg } from '../ai/svg-sanitizer';
import type { AppLanguage, ProviderConfig } from '../types';

export interface ConceptFlashCard {
  term: string;
  domain: string;
  tagline: string;
  threeLines: string[];
  svg: string;
  prerequisites: Array<{ name: string; brief: string }>;
  createdAt: number;
}

export const POPULAR_CONCEPT_TERMS = [
  'MCP',
  'MoE 混合专家',
  '前景理论',
  '注意力机制',
  '熵增定律',
  '零知识证明',
];

function escapeXml(s: string): string {
  return (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildFallbackConceptSvg(
  term: string,
  prereqs: Array<{ name: string; brief: string }>,
  tagline: string
): string {
  const p1 = escapeXml((prereqs[0]?.name || '前置概念一').slice(0, 14));
  const p2 = escapeXml((prereqs[1]?.name || '前置概念二').slice(0, 14));
  const center = escapeXml(term.slice(0, 16));
  const tag = escapeXml((tagline || '核心本质与工作方式').slice(0, 26));
  return `<svg viewBox="0 0 600 220" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="ccarr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" style="fill:var(--accent)" />
    </marker>
  </defs>
  <rect x="24" y="30" width="166" height="58" rx="12" style="fill:var(--sheet);stroke:var(--rule);stroke-width:1.6" />
  <text x="107" y="55" text-anchor="middle" font-size="12" style="fill:var(--ink-3)">前置基础 01</text>
  <text x="107" y="75" text-anchor="middle" font-size="14" font-weight="bold" style="fill:var(--ink)">${p1}</text>

  <rect x="24" y="128" width="166" height="58" rx="12" style="fill:var(--sheet);stroke:var(--rule);stroke-width:1.6" />
  <text x="107" y="153" text-anchor="middle" font-size="12" style="fill:var(--ink-3)">前置基础 02</text>
  <text x="107" y="173" text-anchor="middle" font-size="14" font-weight="bold" style="fill:var(--ink)">${p2}</text>

  <line x1="194" y1="62" x2="256" y2="96" style="stroke:var(--accent);stroke-width:2.2" marker-end="url(#ccarr)" />
  <line x1="194" y1="154" x2="256" y2="122" style="stroke:var(--accent);stroke-width:2.2" marker-end="url(#ccarr)" />

  <rect x="264" y="52" width="312" height="114" rx="16" style="fill:var(--accent-soft);stroke:var(--accent);stroke-width:1.8" />
  <text x="420" y="92" text-anchor="middle" font-size="18" font-weight="bold" style="fill:var(--ink)">${center}</text>
  <text x="420" y="124" text-anchor="middle" font-size="13" style="fill:var(--ink-2)">${tag}</text>
</svg>`;
}

interface RawConceptCardJson {
  term?: string;
  domain?: string;
  tagline?: string;
  threeLines?: string[];
  svg?: string;
  prerequisites?: Array<{ name?: string; brief?: string }>;
}

export function parseConceptCardResponse(rawText: string, fallbackTerm: string): ConceptFlashCard {
  const parsed = extractJsonObject<RawConceptCardJson>(rawText || '{}');
  const term = (parsed.term || fallbackTerm).trim() || fallbackTerm;
  const domain = (parsed.domain || '新知速览').trim();
  const tagline = (parsed.tagline || `${term} 的核心直觉与应用场景`).trim();
  const threeLines = (Array.isArray(parsed.threeLines) ? parsed.threeLines : [])
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(0, 3);
  while (threeLines.length < 3) {
    if (threeLines.length === 0) threeLines.push(`「${term}」解决的核心问题，是把复杂流程标准化、结构化。`);
    else if (threeLines.length === 1) threeLines.push('它通常与上下游组件配合，通过清晰接口降低理解和协作成本。');
    else threeLines.push('在日常学习与实践中，先抓住它的输入、处理方式与产出价值，就能快速建立直觉。');
  }

  const prerequisites = (Array.isArray(parsed.prerequisites) ? parsed.prerequisites : [])
    .map((p) => ({
      name: String(p?.name || '').trim(),
      brief: String(p?.brief || '').trim(),
    }))
    .filter((p) => p.name.length > 0)
    .slice(0, 2);

  const rawSvg = typeof parsed.svg === 'string' && parsed.svg.includes('<svg')
    ? parsed.svg
    : buildFallbackConceptSvg(term, prerequisites, tagline);
  const svg =
    typeof window !== 'undefined' && typeof document !== 'undefined'
      ? sanitizeTeachingSvg(rawSvg) || sanitizeTeachingSvg(buildFallbackConceptSvg(term, prerequisites, tagline))
      : rawSvg;

  return {
    term,
    domain,
    tagline,
    threeLines,
    svg,
    prerequisites,
    createdAt: Date.now(),
  };
}

export async function generateConceptFlashCard(params: {
  provider: ProviderConfig;
  term: string;
  language?: AppLanguage;
  signal?: AbortSignal;
}): Promise<ConceptFlashCard> {
  const { provider, term, signal } = params;
  const cleanTerm = term.trim();
  const raw = await completeChatOnce({
    provider,
    signal,
    jsonMode: true,
    maxTokens: 1400,
    messages: [
      {
        role: 'system',
        content: `你是「舒芊」的 15 秒新词速览卡片生成器。用克制、准确、零废话的白话帮学习者在 15 秒内看懂一个陌生新词。
严格只输出一个合法 JSON 对象：
{
  "term": "标准中文/中英名词",
  "domain": "所属规范大域（优先从：心理与认知 / 哲学与思辨 / 计算机与网络 / 数学与算法 / 语言习得 / 自然科学 / 经管与社会 / 人文与艺术 / 工程与设计 / 综合探索 中选取，可附细分方向如：计算机与网络 · AI 架构）",
  "tagline": "一句话核心定义（12~26字）",
  "threeLines": [
    "第1句：它到底是什么（用生活类比说人话，25~55字）",
    "第2句：它核心怎么工作/解决什么痛点（25~55字）",
    "第3句：现实里最常见的一个具体例子（25~55字）"
  ],
  "svg": "<svg viewBox=\\"0 0 600 220\\" xmlns=\\"http://www.w3.org/2000/svg\\">...简洁3~5块结构关系图，所有颜色仅用 var(--ink)/var(--ink-2)/var(--sheet)/var(--accent)/var(--accent-soft)/var(--ok)/var(--rule)，禁止写死黑底或 script...</svg>",
  "prerequisites": [
    { "name": "前置概念1（3~12字）", "brief": "一句话说明它为何是理解本词的铺垫（12~28字）" },
    { "name": "前置概念2（3~12字）", "brief": "一句话说明它为何是理解本词的铺垫（12~28字）" }
  ]
}`,
      },
      {
        role: 'user',
        content: `请为「${cleanTerm}」生成一张 15 秒概念速览卡。`,
      },
    ],
  });
  return parseConceptCardResponse(raw, cleanTerm);
}
