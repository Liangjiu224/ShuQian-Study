import type { ChatMessage } from '../ai/client';
import { extractJsonObject } from '../ai/jsonl-parser';
import type {
  CanonicalKnowledgeDomain,
  ExplorationTopic,
  KnowledgeMapAiCache,
  KnowledgeSemanticBridge,
  MentalModelCard,
} from '../types';

export type KnowledgeNodeKind = 'domain' | 'explore' | 'model';

export const CANONICAL_KNOWLEDGE_DOMAINS: readonly CanonicalKnowledgeDomain[] = [
  '心理与认知',
  '哲学与思辨',
  '人文与艺术',
  '语言习得',
  '经管与社会',
  '综合探索',
  '自然科学',
  '工程与设计',
  '计算机与网络',
  '数学与算法',
] as const;

const CANONICAL_DOMAIN_SET = new Set<string>(CANONICAL_KNOWLEDGE_DOMAINS);

export interface KnowledgeLinkedRecord {
  id: string;
  nodeKind: 'explore' | 'model';
  title: string;
  subtitle: string;
  subTag: string;
  exploreTopicId?: string;
  modelId?: string;
  sourceMaterialId?: string;
  sourceQuestionId?: string;
  sourceLessonId?: string;
  updatedAt: number;
}

export interface KnowledgeGraphNode {
  id: string;
  kind: KnowledgeNodeKind;
  label: string;
  domain: CanonicalKnowledgeDomain;
  paletteIndex: number;
  subtitle: string;
  subTags: string[];
  mergeCount: number;
  records: KnowledgeLinkedRecord[];
  x: number;
  y: number;
  radius: number;
  exploreTopicId?: string;
  modelId?: string;
  sourceMaterialId?: string;
  sourceQuestionId?: string;
  sourceLessonId?: string;
}

export interface KnowledgeGraphEdge {
  id: string;
  from: string;
  to: string;
  kind: 'cluster' | 'linked' | 'bridge';
  reason?: string;
}

export interface KnowledgeClusterAura {
  domain: CanonicalKnowledgeDomain;
  paletteIndex: number;
  cx: number;
  cy: number;
  radius: number;
  itemCount: number;
  rawTags: string[];
}

export interface GlobalKnowledgeGraph {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  clusters: KnowledgeClusterAura[];
  domains: CanonicalKnowledgeDomain[];
  width: number;
  height: number;
}

export interface GraphCameraTransform {
  x: number;
  y: number;
  scale: number;
}

const DOMAIN_KEYWORD_RULES: Array<{ domain: CanonicalKnowledgeDomain; keywords: string[] }> = [
  {
    domain: '心理与认知',
    keywords: [
      '心理',
      '认知',
      '情绪',
      '动机',
      '人格',
      '精神分析',
      '潜意识',
      '偏误',
      '依恋',
      '创伤',
      '记忆力',
      '注意力',
      '心智',
      '心理学与认知',
      '心理与逻辑',
      'psych',
      'cognit',
    ],
  },
  {
    domain: '哲学与思辨',
    keywords: [
      '哲学',
      '思辨',
      '批判性思维',
      '逻辑思辨',
      '逻辑哲学',
      '逻辑学',
      '谬误',
      '伦理',
      '认识论',
      '存在主义',
      '形而上学',
      '美学',
      '苏格拉底',
      'philosoph',
      'logic',
    ],
  },
  {
    domain: '数学与算法',
    keywords: [
      '数学',
      '算法',
      '动态规划',
      '数据结构',
      '微积分',
      '线代',
      '线性代数',
      '概率',
      '统计',
      '几何',
      '拓扑',
      '数论',
      '组合',
      '方程',
      '离散数学',
      'math',
      'algorithm',
    ],
  },
  {
    domain: '计算机与网络',
    keywords: [
      '计算机',
      '网络技术',
      '网络',
      '协议',
      '编程',
      '代码',
      '软件',
      '前端',
      '后端',
      '架构',
      '数据库',
      '操作系统',
      '分布式',
      '数据可视化',
      '可视化',
      '人工智能',
      '深度学习',
      '机器学习',
      '大模型',
      'java',
      'python',
      'typescript',
      'javascript',
      'rust',
      'gdscript',
      'mcp',
      'rag',
      'moe',
      'ai',
      'llm',
      'tcp',
      'http',
      'web',
      'linux',
    ],
  },
  {
    domain: '语言习得',
    keywords: [
      '日语',
      '英语',
      '外语',
      '韩语',
      '俄语',
      '法语',
      '德语',
      '语言学',
      '词法',
      '句法',
      '假名',
      '词汇',
      '语法',
      '口语',
      '听力',
      '翻译',
      'japanese',
      'english',
    ],
  },
  {
    domain: '自然科学',
    keywords: [
      '物理',
      '化学',
      '生物',
      '天文',
      '地理',
      '生态',
      '量子',
      '热力学',
      '力学',
      '电磁',
      '光学',
      '神经科学',
      '地球',
      '自然科学',
      'physics',
      'chemistry',
      'biology',
    ],
  },
  {
    domain: '经管与社会',
    keywords: [
      '经济',
      '金融',
      '管理',
      '商业',
      '市场',
      '财务',
      '会计',
      '投资',
      '博弈论',
      '社会学',
      '政治',
      '法学',
      '法律',
      '公共政策',
      '传播学',
      'econom',
      'finance',
    ],
  },
  {
    domain: '人文与艺术',
    keywords: [
      '历史',
      '文学',
      '艺术',
      '音乐',
      '美术',
      '电影',
      '戏剧',
      '建筑史',
      '考古',
      '文化',
      '诗词',
      '写作',
      '修辞',
      'history',
      'art',
      'literature',
    ],
  },
  {
    domain: '工程与设计',
    keywords: [
      '工程',
      '设计',
      '交互',
      '产品',
      '工业',
      '机械',
      '电路',
      '硬件',
      '控制',
      '机器人',
      'ui',
      'ux',
      'design',
      'cad',
    ],
  },
];

const GENERIC_PLACEHOLDER_TAGS = new Set([
  '',
  '综合',
  '综合探索',
  '自由探索',
  '思维模型',
  '新知速览',
  '其他',
  '未分类',
  'general',
]);

function matchCanonicalByKeywords(text: string): CanonicalKnowledgeDomain | null {
  const clean = text.trim();
  if (!clean) return null;
  if (CANONICAL_DOMAIN_SET.has(clean)) {
    return clean as CanonicalKnowledgeDomain;
  }
  const low = clean.toLowerCase();
  for (const rule of DOMAIN_KEYWORD_RULES) {
    for (const kw of rule.keywords) {
      if (low.includes(kw)) {
        return rule.domain;
      }
    }
  }
  return null;
}

/**
 * Resolves any free-form domain / subject tag into a two-tier taxonomy:
 * 1) `domain`: one of the 10 canonical macro-domains (respecting AI override if provided)
 * 2) `subTag`: preserved finer-grained topic label for subtitle & filtering context
 */
export function resolveCanonicalDomain(
  rawDomain?: string,
  itemTitle?: string,
  overrideDomain?: CanonicalKnowledgeDomain
): { domain: CanonicalKnowledgeDomain; subTag: string } {
  const parts = (rawDomain || '')
    .split(/[\/·、,，|]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const firstPart = parts[0] || '';
  const tailSubTag = parts.length > 1 ? parts.slice(1).join(' · ') : firstPart;
  const subTag =
    tailSubTag && !GENERIC_PLACEHOLDER_TAGS.has(tailSubTag.toLowerCase()) ? tailSubTag : '';

  if (overrideDomain && CANONICAL_DOMAIN_SET.has(overrideDomain)) {
    return {
      domain: overrideDomain,
      subTag: subTag && subTag !== overrideDomain ? subTag : '',
    };
  }

  for (const candidate of [firstPart, rawDomain || '']) {
    const matched = matchCanonicalByKeywords(candidate);
    if (matched) {
      return {
        domain: matched,
        subTag: subTag && subTag !== matched ? subTag : '',
      };
    }
  }

  // Only infer from title when the domain tag itself was empty or a generic placeholder
  if (GENERIC_PLACEHOLDER_TAGS.has((rawDomain || '').trim().toLowerCase()) && itemTitle) {
    const fromTitle = matchCanonicalByKeywords(itemTitle);
    if (fromTitle) {
      return { domain: fromTitle, subTag };
    }
  }

  return {
    domain: '综合探索',
    subTag: subTag && subTag !== '综合探索' ? subTag : '',
  };
}

/**
 * Normalizes concept titles so near-identical entries within the same macro-domain
 * (e.g. `「巴纳姆效应」` vs `巴纳姆效应`) cleanly aggregate into one node.
 */
export function normalizeConceptTitleKey(title: string): string {
  return (title || '')
    .trim()
    .toLowerCase()
    .replace(/[「」『』《》【】\[\]()（）"'`“”‘’]/g, '')
    .replace(/[\s·\-_:：、,，。.!！？?]+/g, '');
}

export function getCanonicalDomainPaletteIndex(domain: CanonicalKnowledgeDomain): number {
  const idx = CANONICAL_KNOWLEDGE_DOMAINS.indexOf(domain);
  return idx >= 0 ? idx : 5;
}

function approxLabelHalfWidth(node: Pick<KnowledgeGraphNode, 'kind' | 'label' | 'radius'>): number {
  const shortLen = Math.min(node.label.length, node.kind === 'domain' ? 8 : 9);
  const charPx = node.kind === 'domain' ? 7.2 : 6.6;
  return Math.max(node.radius + 14, shortLen * charPx + 14);
}

function approxNodeHalfHeight(node: Pick<KnowledgeGraphNode, 'kind' | 'radius'>): number {
  return node.kind === 'domain' ? node.radius + 16 : node.radius + 24;
}

/**
 * Computes a clean viewport camera transform that centers and fits `nodes` inside `viewportW x viewportH`.
 */
export function computeGraphFitTransform(
  nodes: KnowledgeGraphNode[],
  viewportW: number,
  viewportH: number,
  padding = 54
): GraphCameraTransform {
  if (!nodes.length || viewportW <= 0 || viewportH <= 0) {
    return { x: 0, y: 0, scale: 1 };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    const hw = approxLabelHalfWidth(n);
    const hh = approxNodeHalfHeight(n);
    if (n.x - hw < minX) minX = n.x - hw;
    if (n.x + hw > maxX) maxX = n.x + hw;
    if (n.y - n.radius - 14 < minY) minY = n.y - n.radius - 14;
    if (n.y + hh > maxY) maxY = n.y + hh;
  }

  const contentW = Math.max(120, maxX - minX);
  const contentH = Math.max(120, maxY - minY);
  const availW = Math.max(100, viewportW - padding * 2);
  const availH = Math.max(100, viewportH - padding * 2);

  const scale = Math.max(0.14, Math.min(1.25, Math.min(availW / contentW, availH / contentH)));
  const contentCx = (minX + maxX) / 2;
  const contentCy = (minY + maxY) / 2;

  return {
    x: viewportW / 2 - contentCx * scale,
    y: viewportH / 2 - contentCy * scale,
    scale: Number(scale.toFixed(4)),
  };
}

/**
 * Selects a crisp, readable initial camera view: if fitting the entire constellation drops
 * below the 48% detail LOD threshold (many clusters), gently centers the largest core star
 * cluster so leaf titles remain immediately legible, while the Fit button still offers full overview.
 */
export function computeInitialKnowledgeCamera(
  graph: GlobalKnowledgeGraph,
  visibleNodes: KnowledgeGraphNode[],
  viewportW: number,
  viewportH: number,
  domainFilter: string,
  padding = 48
): GraphCameraTransform {
  const fullFit = computeGraphFitTransform(visibleNodes, viewportW, viewportH, padding);
  if (domainFilter !== 'ALL' || graph.clusters.length <= 3 || fullFit.scale >= 0.48) {
    return fullFit;
  }

  const primaryCluster = [...graph.clusters].sort((a, b) => b.itemCount - a.itemCount)[0];
  if (!primaryCluster) return fullFit;

  const coreNodes = visibleNodes.filter((n) => n.domain === primaryCluster.domain);
  if (!coreNodes.length) return fullFit;

  const coreFit = computeGraphFitTransform(coreNodes, viewportW, viewportH, Math.max(36, padding));
  const clampedScale = Math.max(0.54, Math.min(0.86, coreFit.scale));
  return {
    x: viewportW / 2 - primaryCluster.cx * clampedScale,
    y: viewportH / 2 - primaryCluster.cy * clampedScale,
    scale: Number(clampedScale.toFixed(4)),
  };
}

interface LocalLeaf {
  key: string;
  label: string;
  domain: CanonicalKnowledgeDomain;
  paletteIndex: number;
  subTags: string[];
  records: KnowledgeLinkedRecord[];
  kind: 'explore' | 'model';
  radius: number;
  lx: number;
  ly: number;
  orbit: number;
  id: string;
}

const HUB_RADIUS = 38;
const CLUSTER_INNER_MARGIN = 10;
const CLUSTER_GAP = 46;

function clampLocalChildToCluster(
  child: { lx: number; ly: number; radius: number },
  clusterRadius: number
): void {
  const minR = HUB_RADIUS + child.radius + 10;
  const maxR = Math.max(minR + 6, clusterRadius - child.radius - CLUSTER_INNER_MARGIN);
  const dist = Math.hypot(child.lx, child.ly);
  if (dist < 0.001) {
    child.lx = minR;
    child.ly = 0;
    return;
  }
  if (dist < minR) {
    const k = minR / dist;
    child.lx *= k;
    child.ly *= k;
  } else if (dist > maxR) {
    const k = maxR / dist;
    child.lx *= k;
    child.ly *= k;
  }
}

/**
 * Builds a deterministic, strictly cluster-isolated knowledge graph uniting Free Exploration
 * topics and Mental Models:
 * 1) Maps fragmented raw domains onto canonical macro-domains (or AI overrides) while keeping raw sub-tags;
 * 2) Aggregates duplicate concept titles inside the same macro-domain (`mergeCount`);
 * 3) Places domain star clusters by subject affinity, runs macro-circle separation, and hard-clamps
 *    every child inside its parent domain aura so nodes never drift across domain boundaries.
 */
export function buildGlobalKnowledgeGraph(
  explorations: ExplorationTopic[],
  mentalModels: MentalModelCard[],
  options?: { aiCache?: KnowledgeMapAiCache }
): GlobalKnowledgeGraph {
  const assignments = options?.aiCache?.assignments || {};
  const domainMap = new Map<CanonicalKnowledgeDomain, KnowledgeLinkedRecord[]>();

  const pushRecord = (domain: CanonicalKnowledgeDomain, rec: KnowledgeLinkedRecord) => {
    let list = domainMap.get(domain);
    if (!list) {
      list = [];
      domainMap.set(domain, list);
    }
    list.push(rec);
  };

  for (const t of explorations) {
    const override = assignments[`exp:${t.id}`];
    const { domain, subTag } = resolveCanonicalDomain(t.domain, t.title, override);
    const lessonCount = t.stages.reduce((s, st) => s + st.lessons.length, 0);
    const baseSub =
      t.mode === 'concept'
        ? `概念漫游 · ${Math.max(1, t.conceptNodes.length)} 节点`
        : t.mode === 'example'
          ? `实例研学 · ${lessonCount} 节`
          : `系统路线 · ${lessonCount} 节`;
    pushRecord(domain, {
      id: `exp_${t.id}`,
      nodeKind: 'explore',
      title: t.title,
      subtitle: subTag ? `${baseSub} · ${subTag}` : baseSub,
      subTag,
      exploreTopicId: t.id,
      updatedAt: t.updatedAt || t.createdAt || 0,
    });
  }

  for (const m of mentalModels) {
    const override = assignments[`mod:${m.id}`];
    const { domain, subTag } = resolveCanonicalDomain(m.subject, m.title, override);
    const cleanSummary = (m.summary || '').trim().slice(0, 44);
    const modelSubtitle =
      subTag && cleanSummary && !cleanSummary.includes(subTag)
        ? `${subTag} · ${cleanSummary}`
        : cleanSummary || subTag;
    pushRecord(domain, {
      id: `mod_${m.id}`,
      nodeKind: 'model',
      title: m.title,
      subtitle: modelSubtitle,
      subTag,
      modelId: m.id,
      exploreTopicId: m.sourceExploreTopicId,
      sourceMaterialId: m.sourceMaterialId,
      sourceQuestionId: m.sourceQuestionId,
      sourceLessonId: m.sourceLessonId,
      updatedAt: m.createdAt || 0,
    });
  }

  if (domainMap.size === 0) {
    return { nodes: [], edges: [], clusters: [], domains: [], width: 920, height: 560 };
  }

  // Order domains along canonical subject-affinity circle rotated to start at the largest domain
  const presentDomains = Array.from(domainMap.keys());
  let anchorDomain = presentDomains[0];
  let maxItems = -1;
  for (const dom of presentDomains) {
    const count = domainMap.get(dom)!.length;
    if (count > maxItems) {
      maxItems = count;
      anchorDomain = dom;
    }
  }
  const anchorIdx = CANONICAL_KNOWLEDGE_DOMAINS.indexOf(anchorDomain);
  const rotatedOrder = [
    ...CANONICAL_KNOWLEDGE_DOMAINS.slice(anchorIdx),
    ...CANONICAL_KNOWLEDGE_DOMAINS.slice(0, anchorIdx),
  ];
  const domains: CanonicalKnowledgeDomain[] = rotatedOrder.filter((d) => domainMap.has(d));

  // Step 1: Aggregate duplicate concept names per domain & compute intra-cluster layout + clusterRadius
  interface BuiltCluster {
    domain: CanonicalKnowledgeDomain;
    paletteIndex: number;
    domainNodeId: string;
    rawTags: string[];
    totalRecords: number;
    leaves: LocalLeaf[];
    clusterRadius: number;
    cx: number;
    cy: number;
  }

  const builtClusters: BuiltCluster[] = domains.map((domain, dIdx) => {
    const recs = domainMap.get(domain)!;
    const paletteIndex = getCanonicalDomainPaletteIndex(domain);
    const domainNodeId = `dom_${dIdx}`;
    const rawTags = Array.from(new Set(recs.map((r) => r.subTag).filter(Boolean)));

    // Group duplicates within the domain by normalized title key
    const groupedByTitle = new Map<string, KnowledgeLinkedRecord[]>();
    for (const r of recs) {
      const k = normalizeConceptTitleKey(r.title) || r.id;
      const arr = groupedByTitle.get(k);
      if (arr) arr.push(r);
      else groupedByTitle.set(k, [r]);
    }

    const leaves: LocalLeaf[] = [];
    for (const [key, group] of groupedByTitle.entries()) {
      const sorted = [...group].sort((a, b) => {
        if (a.nodeKind !== b.nodeKind) return a.nodeKind === 'explore' ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
      const primary = sorted[0];
      const hasExplore = sorted.some((r) => r.nodeKind === 'explore');
      const baseRadius = hasExplore ? 19 : 16;
      const mergeBoost = sorted.length > 1 ? Math.min(6, (sorted.length - 1) * 2.5) : 0;
      const subTags = Array.from(new Set(sorted.map((r) => r.subTag).filter(Boolean)));

      leaves.push({
        key,
        id: primary.id,
        label: primary.title,
        domain,
        paletteIndex,
        subTags,
        records: sorted,
        kind: hasExplore ? 'explore' : 'model',
        radius: Math.round(baseRadius + mergeBoost),
        lx: 0,
        ly: 0,
        orbit: 96,
      });
    }

    // Arrange leaves around local hub (0, 0) in balanced concentric shells
    const leafCount = leaves.length;
    const rings: LocalLeaf[][] = [];
    if (leafCount <= 6) {
      rings.push(leaves);
    } else if (leafCount <= 14) {
      const innerN = Math.ceil(leafCount * 0.42);
      rings.push(leaves.slice(0, innerN), leaves.slice(innerN));
    } else {
      const r1 = 6;
      const r2 = Math.min(10, Math.ceil((leafCount - r1) * 0.52));
      rings.push(leaves.slice(0, r1), leaves.slice(r1, r1 + r2), leaves.slice(r1 + r2));
    }

    rings.forEach((shell, rIdx) => {
      const baseOrbit = rIdx === 0 ? (shell.length <= 2 ? 90 : 108) : rIdx === 1 ? 186 : 262;
      const minOrbitForLabels = Math.max(baseOrbit, Math.ceil((shell.length * 76) / (2 * Math.PI)));
      const angleOffset = (rIdx * Math.PI) / Math.max(1, shell.length);
      shell.forEach((leaf, sIdx) => {
        const theta = -Math.PI / 2 + angleOffset + (sIdx * Math.PI * 2) / Math.max(1, shell.length);
        leaf.orbit = minOrbitForLabels;
        leaf.lx = Math.cos(theta) * minOrbitForLabels;
        leaf.ly = Math.sin(theta) * minOrbitForLabels;
      });
    });

    // Intra-cluster relaxation (keeps local hub fixed at (0,0) and leaves strictly separated)
    const INTRA_ITERS = 36;
    for (let iter = 0; iter < INTRA_ITERS; iter++) {
      for (let i = 0; i < leaves.length; i++) {
        const a = leaves[i];
        const distHub = Math.hypot(a.lx, a.ly) || 1;
        const minHubDist = HUB_RADIUS + a.radius + 14;
        if (distHub < minHubDist) {
          const push = minHubDist - distHub;
          a.lx += (a.lx / distHub) * push;
          a.ly += (a.ly / distHub) * push;
        }

        const hwA = approxLabelHalfWidth({ kind: a.kind, label: a.label, radius: a.radius });
        const hhA = approxNodeHalfHeight({ kind: a.kind, radius: a.radius });
        for (let j = i + 1; j < leaves.length; j++) {
          const b = leaves[j];
          const hwB = approxLabelHalfWidth({ kind: b.kind, label: b.label, radius: b.radius });
          const hhB = approxNodeHalfHeight({ kind: b.kind, radius: b.radius });
          const dx = b.lx - a.lx;
          const dy = b.ly - a.ly;
          const overlapX = hwA + hwB - Math.abs(dx);
          const overlapY = hhA + hhB - Math.abs(dy);
          if (overlapX > 0 && overlapY > 0) {
            if (overlapX < overlapY) {
              const sign = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
              const shift = overlapX * 0.45;
              a.lx -= sign * shift;
              b.lx += sign * shift;
            } else {
              const sign = dy === 0 ? (j % 2 === 0 ? 1 : -1) : Math.sign(dy);
              const shift = overlapY * 0.45;
              a.ly -= sign * shift;
              b.ly += sign * shift;
            }
          }
          // Guarantee circle-to-circle minimum clearance as well
          const cdx = b.lx - a.lx;
          const cdy = b.ly - a.ly;
          const cDist = Math.hypot(cdx, cdy) || 1;
          const minCircleDist = a.radius + b.radius + 10;
          if (cDist < minCircleDist) {
            const cPush = (minCircleDist - cDist) * 0.5;
            a.lx -= (cdx / cDist) * cPush;
            a.ly -= (cdy / cDist) * cPush;
            b.lx += (cdx / cDist) * cPush;
            b.ly += (cdy / cDist) * cPush;
          }
        }
      }
    }

    let requiredR = HUB_RADIUS + 64;
    for (const leaf of leaves) {
      const labelHw = approxLabelHalfWidth({ kind: leaf.kind, label: leaf.label, radius: leaf.radius });
      const visualExtent = Math.max(leaf.radius + 32, Math.hypot(labelHw * 0.56, leaf.radius + 22));
      const d = Math.hypot(leaf.lx, leaf.ly) + Math.ceil(visualExtent);
      if (d > requiredR) requiredR = d;
    }
    const clusterRadius = Math.max(106, Math.ceil(requiredR));
    for (const leaf of leaves) {
      clampLocalChildToCluster(leaf, clusterRadius);
    }

    return {
      domain,
      paletteIndex,
      domainNodeId,
      rawTags,
      totalRecords: recs.length,
      leaves,
      clusterRadius,
      cx: 0,
      cy: 0,
    };
  });

  // Step 2: Affinity-ring cluster placement + strict macro-circle separation
  const count = builtClusters.length;
  if (count === 1) {
    builtClusters[0].cx = 0;
    builtClusters[0].cy = 0;
  } else if (count <= 6) {
    const sumDiam = builtClusters.reduce((acc, c) => acc + c.clusterRadius * 2 + CLUSTER_GAP, 0);
    const ringR = Math.max(240, (sumDiam / (2 * Math.PI)) * 1.06);
    builtClusters.forEach((c, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / count;
      c.cx = Math.cos(angle) * ringR * 1.08;
      c.cy = Math.sin(angle) * ringR * 0.94;
    });
  } else {
    const innerCount = Math.max(3, Math.min(4, Math.floor(count * 0.4)));
    const innerClusters = builtClusters.slice(0, innerCount);
    const outerClusters = builtClusters.slice(innerCount);

    const innerSum = innerClusters.reduce((acc, c) => acc + c.clusterRadius * 2 + CLUSTER_GAP, 0);
    const innerR = Math.max(230, (innerSum / (2 * Math.PI)) * 1.06);
    const maxInnerR = Math.max(...innerClusters.map((c) => c.clusterRadius));
    const maxOuterR = Math.max(...outerClusters.map((c) => c.clusterRadius));
    const outerSum = outerClusters.reduce((acc, c) => acc + c.clusterRadius * 2 + CLUSTER_GAP, 0);
    const outerR = Math.max(
      innerR + maxInnerR + maxOuterR + CLUSTER_GAP,
      (outerSum / (2 * Math.PI)) * 1.08
    );

    innerClusters.forEach((c, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / innerClusters.length;
      c.cx = Math.cos(angle) * innerR * 1.1;
      c.cy = Math.sin(angle) * innerR * 0.94;
    });

    const outerOffset = Math.PI / Math.max(1, outerClusters.length);
    outerClusters.forEach((c, i) => {
      const angle = -Math.PI / 2 + outerOffset + (i * Math.PI * 2) / outerClusters.length;
      c.cx = Math.cos(angle) * outerR * 1.12;
      c.cy = Math.sin(angle) * outerR * 0.95;
    });
  }

  // Run macro-cluster circle separation so no two cluster circles overlap or touch
  const MACRO_ITERS = 90;
  for (let iter = 0; iter < MACRO_ITERS; iter++) {
    for (let i = 0; i < builtClusters.length; i++) {
      const a = builtClusters[i];
      for (let j = i + 1; j < builtClusters.length; j++) {
        const b = builtClusters[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = a.clusterRadius + b.clusterRadius + CLUSTER_GAP;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.54;
          const nx = dx / dist;
          const ny = dy / dist;
          a.cx -= nx * push;
          a.cy -= ny * push;
          b.cx += nx * push;
          b.cy += ny * push;
        } else if (iter < 45 && dist > minDist + 90) {
          // Gentle gravity between adjacent domains in affinity ring to keep constellation cohesive
          const isCyclicNeighbor =
            Math.abs(i - j) === 1 || Math.abs(i - j) === builtClusters.length - 1;
          if (isCyclicNeighbor) {
            const pull = (dist - (minDist + 56)) * 0.018;
            const nx = dx / dist;
            const ny = dy / dist;
            a.cx += nx * pull;
            a.cy += ny * pull;
            b.cx -= nx * pull;
            b.cy -= ny * pull;
          }
        }
      }
    }
  }

  // Step 3: Materialize nodes inside strictly clamped clusters + build edges
  const nodes: KnowledgeGraphNode[] = [];
  const edges: KnowledgeGraphEdge[] = [];
  const seenEdgeKeys = new Set<string>();
  const topicNodeById = new Map<string, string>();
  const modelNodeById = new Map<string, string>();
  const normalizedTitleNodes = new Map<string, KnowledgeGraphNode[]>();

  const addEdge = (edge: KnowledgeGraphEdge) => {
    if (!edge.from || !edge.to || edge.from === edge.to) return;
    const canonKey =
      edge.kind === 'cluster'
        ? `c:${edge.from}->${edge.to}`
        : `x:${edge.kind}:${[edge.from, edge.to].sort().join('<->')}`;
    if (seenEdgeKeys.has(canonKey)) return;
    seenEdgeKeys.add(canonKey);
    edges.push(edge);
  };

  for (const c of builtClusters) {
    c.cx = Math.round(c.cx);
    c.cy = Math.round(c.cy);

    nodes.push({
      id: c.domainNodeId,
      kind: 'domain',
      label: c.domain,
      domain: c.domain,
      paletteIndex: c.paletteIndex,
      subtitle: `${c.totalRecords} 条记录${c.rawTags.length ? ` · 涵盖 ${c.rawTags.slice(0, 4).join(' / ')}` : ''}`,
      subTags: c.rawTags,
      mergeCount: c.totalRecords,
      records: [],
      x: c.cx,
      y: c.cy,
      radius: HUB_RADIUS,
    });

    for (const leaf of c.leaves) {
      clampLocalChildToCluster(leaf, c.clusterRadius);
      // Convert integer coordinates and enforce integer post-round distance within boundary
      let nx = Math.round(c.cx + leaf.lx);
      let ny = Math.round(c.cy + leaf.ly);
      const maxAllowedR = Math.max(HUB_RADIUS + leaf.radius + 6, c.clusterRadius - leaf.radius - CLUSTER_INNER_MARGIN);
      const curD = Math.hypot(nx - c.cx, ny - c.cy);
      if (curD > maxAllowedR && curD > 0) {
        const shrink = (maxAllowedR - 1) / curD;
        nx = Math.round(c.cx + (nx - c.cx) * shrink);
        ny = Math.round(c.cy + (ny - c.cy) * shrink);
      }

      const primary = leaf.records[0];
      const exploreCount = leaf.records.filter((r) => r.nodeKind === 'explore').length;
      const modelCount = leaf.records.filter((r) => r.nodeKind === 'model').length;
      const subtitle =
        leaf.records.length > 1
          ? `聚合 ${leaf.records.length} 条记录（${[
              exploreCount ? `${exploreCount} 探索` : '',
              modelCount ? `${modelCount} 模型` : '',
            ]
              .filter(Boolean)
              .join(' · ')}）${leaf.subTags.length ? ` · ${leaf.subTags.join(' / ')}` : ''}`
          : primary.subtitle;

      const nodeObj: KnowledgeGraphNode = {
        id: leaf.id,
        kind: leaf.kind,
        label: leaf.label,
        domain: c.domain,
        paletteIndex: c.paletteIndex,
        subtitle,
        subTags: leaf.subTags,
        mergeCount: leaf.records.length,
        records: leaf.records,
        x: nx,
        y: ny,
        radius: leaf.radius,
        exploreTopicId: leaf.records.find((r) => r.exploreTopicId)?.exploreTopicId,
        modelId: leaf.records.find((r) => r.modelId)?.modelId,
        sourceMaterialId: primary.sourceMaterialId,
        sourceQuestionId: primary.sourceQuestionId,
        sourceLessonId: primary.sourceLessonId,
      };

      nodes.push(nodeObj);
      for (const r of leaf.records) {
        if (r.nodeKind === 'explore' && r.exploreTopicId) {
          topicNodeById.set(r.exploreTopicId, leaf.id);
        }
        if (r.nodeKind === 'model' && r.modelId) {
          modelNodeById.set(r.modelId, leaf.id);
        }
      }
      const list = normalizedTitleNodes.get(leaf.key);
      if (list) list.push(nodeObj);
      else normalizedTitleNodes.set(leaf.key, [nodeObj]);

      addEdge({
        id: `e_${c.domainNodeId}_${leaf.id}`,
        from: c.domainNodeId,
        to: leaf.id,
        kind: 'cluster',
      });
    }
  }

  // Explicit model -> exploration links
  for (const node of nodes) {
    for (const r of node.records) {
      if (r.nodeKind === 'model' && r.exploreTopicId && topicNodeById.has(r.exploreTopicId)) {
        const targetId = topicNodeById.get(r.exploreTopicId)!;
        addEdge({
          id: `link_${node.id}_${r.exploreTopicId}`,
          from: node.id,
          to: targetId,
          kind: node.domain !== nodes.find((x) => x.id === targetId)?.domain ? 'bridge' : 'linked',
        });
      }
    }
  }

  // Cross-domain semantic bridges from AI cache
  const resolveRefToNodeId = (ref: string): string | null => {
    if (ref.startsWith('exp:')) return topicNodeById.get(ref.slice(4)) || null;
    if (ref.startsWith('mod:')) return modelNodeById.get(ref.slice(4)) || null;
    return topicNodeById.get(ref) || modelNodeById.get(ref) || null;
  };
  const nodeById = new Map<string, KnowledgeGraphNode>(nodes.map((n) => [n.id, n]));

  for (const b of options?.aiCache?.bridges || []) {
    const fromId = resolveRefToNodeId(b.from);
    const toId = resolveRefToNodeId(b.to);
    if (!fromId || !toId || fromId === toId) continue;
    const fromNode = nodeById.get(fromId);
    const toNode = nodeById.get(toId);
    if (!fromNode || !toNode) continue;
    addEdge({
      id: `bridge_${fromId}_${toId}`,
      from: fromId,
      to: toId,
      kind: 'bridge',
      reason: b.reason,
    });
  }

  // Deterministic cross-domain bridges when identically named concepts live across two macro-domains
  for (const group of normalizedTitleNodes.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        if (group[i].domain !== group[j].domain) {
          addEdge({
            id: `bridge_${group[i].id}_${group[j].id}`,
            from: group[i].id,
            to: group[j].id,
            kind: 'bridge',
            reason: `跨领域同名概念呼应：${group[i].domain} ↔ ${group[j].domain}`,
          });
        }
      }
    }
  }

  // Normalize all cluster centers and nodes by the same integer shift so boundary math stays exact
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of builtClusters) {
    if (c.cx - c.clusterRadius < minX) minX = c.cx - c.clusterRadius;
    if (c.cx + c.clusterRadius > maxX) maxX = c.cx + c.clusterRadius;
    if (c.cy - c.clusterRadius < minY) minY = c.cy - c.clusterRadius;
    if (c.cy + c.clusterRadius > maxY) maxY = c.cy + c.clusterRadius;
  }
  for (const n of nodes) {
    const hw = approxLabelHalfWidth(n);
    const hh = approxNodeHalfHeight(n);
    if (n.x - hw < minX) minX = n.x - hw;
    if (n.x + hw > maxX) maxX = n.x + hw;
    if (n.y - n.radius - 16 < minY) minY = n.y - n.radius - 16;
    if (n.y + hh > maxY) maxY = n.y + hh;
  }

  const PAD = 72;
  const shiftX = Math.round(PAD - minX);
  const shiftY = Math.round(PAD - minY);
  for (const n of nodes) {
    n.x += shiftX;
    n.y += shiftY;
  }
  const clusters: KnowledgeClusterAura[] = builtClusters.map((c) => ({
    domain: c.domain,
    paletteIndex: c.paletteIndex,
    cx: c.cx + shiftX,
    cy: c.cy + shiftY,
    radius: c.clusterRadius,
    itemCount: c.totalRecords,
    rawTags: c.rawTags,
  }));

  const width = Math.max(920, Math.round(maxX - minX + PAD * 2));
  const height = Math.max(560, Math.round(maxY - minY + PAD * 2));

  return { nodes, edges, clusters, domains, width, height };
}

/**
 * Builds an AI prompt for 1-click Knowledge Map smart categorization & cross-domain bridge discovery.
 */
export function buildKnowledgeMapAiPrompt(
  explorations: ExplorationTopic[],
  mentalModels: MentalModelCard[]
): ChatMessage[] {
  const catalogLines: string[] = [];
  for (const t of explorations.slice(0, 60)) {
    catalogLines.push(`- exp:${t.id} | 标题: ${t.title} | 原领域: ${t.domain || '未标注'}`);
  }
  for (const m of mentalModels.slice(0, 60)) {
    catalogLines.push(`- mod:${m.id} | 标题: ${m.title} | 原领域: ${m.subject || '未标注'}`);
  }

  return [
    {
      role: 'system',
      content: `你是「舒芊」的知识图谱整理策展人。请审阅学习者的探索主题与思维模型，将每条归入最契合的 1 个规范大域，并找出真正有启发性的跨领域关联桥接（不超过 12 条）。
规范大域仅限以下 10 项（严禁自造新名）：
${CANONICAL_KNOWLEDGE_DOMAINS.join('、')}

严格只输出一个合法 JSON 对象（不要多余说明或代码块）：
{
  "assignments": {
    "exp:xxx": "心理与认知",
    "mod:yyy": "哲学与思辨"
  },
  "bridges": [
    {
      "from": "exp:xxx",
      "to": "exp:zzz",
      "reason": "一句简明说明两个不同大域概念之间的内在联系（≤24字）"
    }
  ]
}
注意：bridges 优先连接不同大域之间有真实思想/机制相通的条目（例如认知心理学效应 ↔ 哲学思辨，数学算法 ↔ 物理建模）。`,
    },
    {
      role: 'user',
      content: `请整理以下共 ${catalogLines.length} 条学习条目：\n${catalogLines.join('\n')}`,
    },
  ];
}

/**
 * Parses and validates the AI 1-click knowledge map reorganization JSON payload.
 */
export function parseKnowledgeMapAiResponse(raw: string): KnowledgeMapAiCache {
  const parsed = extractJsonObject<{
    assignments?: Record<string, string>;
    bridges?: Array<{ from?: string; to?: string; reason?: string }>;
  }>(raw || '{}');

  const assignments: Record<string, CanonicalKnowledgeDomain> = {};
  if (parsed?.assignments && typeof parsed.assignments === 'object') {
    for (const [key, val] of Object.entries(parsed.assignments)) {
      if (typeof key !== 'string' || typeof val !== 'string') continue;
      if (!key.startsWith('exp:') && !key.startsWith('mod:')) continue;
      const { domain } = resolveCanonicalDomain(val);
      assignments[key] = domain;
    }
  }

  const bridges: KnowledgeSemanticBridge[] = [];
  const seen = new Set<string>();
  if (Array.isArray(parsed?.bridges)) {
    for (const b of parsed.bridges) {
      if (!b || typeof b.from !== 'string' || typeof b.to !== 'string') continue;
      const from = b.from.trim();
      const to = b.to.trim();
      if (!from || !to || from === to) continue;
      const pairKey = [from, to].sort().join('<->');
      if (seen.has(pairKey)) continue;
      seen.add(pairKey);
      bridges.push({
        from,
        to,
        ...(typeof b.reason === 'string' && b.reason.trim()
          ? { reason: b.reason.trim().slice(0, 48) }
          : {}),
      });
      if (bridges.length >= 12) break;
    }
  }

  return {
    updatedAt: Date.now(),
    assignments,
    bridges,
  };
}
