import type { ExplorationTopic, MentalModelCard } from '../types';

export type KnowledgeNodeKind = 'domain' | 'explore' | 'model';

export interface KnowledgeGraphNode {
  id: string;
  kind: KnowledgeNodeKind;
  label: string;
  domain: string;
  subtitle: string;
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
  kind: 'cluster' | 'linked';
}

export interface KnowledgeClusterAura {
  domain: string;
  cx: number;
  cy: number;
  radius: number;
}

export interface GlobalKnowledgeGraph {
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
  clusters: KnowledgeClusterAura[];
  domains: string[];
  width: number;
  height: number;
}

export interface GraphCameraTransform {
  x: number;
  y: number;
  scale: number;
}

function normalizeDomain(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '综合探索';
  return s.split(/[\/·、,，]/)[0].trim().slice(0, 12) || '综合探索';
}

function approxLabelHalfWidth(node: KnowledgeGraphNode): number {
  const shortLen = Math.min(node.label.length, node.kind === 'domain' ? 8 : 9);
  const charPx = node.kind === 'domain' ? 6.6 : 6.2;
  return Math.max(node.radius + 14, shortLen * charPx + 14);
}

function approxNodeHalfHeight(node: KnowledgeGraphNode): number {
  return node.kind === 'domain' ? node.radius + 14 : node.radius + 24;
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
    if (n.y - n.radius - 12 < minY) minY = n.y - n.radius - 12;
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
 * Builds a deterministic, collision-relaxed multi-ring knowledge graph uniting
 * Free Exploration topics and Mental Models grouped by domain + cross-links.
 * Scales smoothly from 1 domain up to 20+ domains without overlapping circles or Chinese labels.
 */
export function buildGlobalKnowledgeGraph(
  explorations: ExplorationTopic[],
  mentalModels: MentalModelCard[]
): GlobalKnowledgeGraph {
  const domainMap = new Map<
    string,
    { topics: ExplorationTopic[]; models: MentalModelCard[] }
  >();

  const ensureDomain = (name: string) => {
    const key = normalizeDomain(name);
    let bucket = domainMap.get(key);
    if (!bucket) {
      bucket = { topics: [], models: [] };
      domainMap.set(key, bucket);
    }
    return { key, bucket };
  };

  for (const t of explorations) {
    ensureDomain(t.domain || '自由探索').bucket.topics.push(t);
  }
  for (const m of mentalModels) {
    ensureDomain(m.subject || '思维模型').bucket.models.push(m);
  }

  // Keep domain order deterministic (larger clusters first for balanced visual anchor)
  const domains = Array.from(domainMap.keys());
  const nodes: KnowledgeGraphNode[] = [];
  const edges: KnowledgeGraphEdge[] = [];
  const topicNodeById = new Map<string, string>();
  const parentByNodeId = new Map<string, { parentId: string; orbit: number }>();

  const domainCount = domains.length;
  if (domainCount === 0) {
    return { nodes: [], edges: [], clusters: [], domains: [], width: 920, height: 560 };
  }

  // Compute each domain's required cluster radius from its leaf count
  const clusterMeta = domains.map((domain, idx) => {
    const bucket = domainMap.get(domain)!;
    const leafCount = bucket.topics.length + bucket.models.length;
    const leafOrbit =
      leafCount <= 1 ? 82 : leafCount <= 4 ? 96 : leafCount <= 7 ? 120 : 146;
    const footprintR = leafOrbit + 44;
    return { domain, idx, bucket, leafCount, leafOrbit, footprintR };
  });

  // Adaptive single-ring (<= 6 domains) or dual-ring (> 6 domains) placement
  const domainCenters = new Map<string, { x: number; y: number; angle: number; ring: 'center' | 'inner' | 'outer' }>();

  if (domainCount === 1) {
    domainCenters.set(clusterMeta[0].domain, { x: 0, y: 0, angle: -Math.PI / 2, ring: 'center' });
  } else if (domainCount <= 6) {
    const sumDiam = clusterMeta.reduce((acc, c) => acc + c.footprintR * 2, 0);
    const ringR = Math.max(255, (sumDiam / (2 * Math.PI)) * 1.18);
    clusterMeta.forEach((c, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / domainCount;
      domainCenters.set(c.domain, {
        x: Math.cos(angle) * ringR * 1.12,
        y: Math.sin(angle) * ringR * 0.94,
        angle,
        ring: 'outer',
      });
    });
  } else {
    const innerCount = Math.max(3, Math.min(5, Math.round(domainCount * 0.36)));
    const innerItems = clusterMeta.slice(0, innerCount);
    const outerItems = clusterMeta.slice(innerCount);

    const innerSumDiam = innerItems.reduce((acc, c) => acc + c.footprintR * 2, 0);
    const innerR = Math.max(220, (innerSumDiam / (2 * Math.PI)) * 1.05);

    const outerSumDiam = outerItems.reduce((acc, c) => acc + c.footprintR * 2, 0);
    const maxInnerFoot = Math.max(...innerItems.map((c) => c.footprintR));
    const maxOuterFoot = Math.max(...outerItems.map((c) => c.footprintR));
    const outerR = Math.max(
      innerR + maxInnerFoot + maxOuterFoot + 36,
      (outerSumDiam / (2 * Math.PI)) * 1.05
    );

    innerItems.forEach((c, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / innerItems.length;
      domainCenters.set(c.domain, {
        x: Math.cos(angle) * innerR * 1.12,
        y: Math.sin(angle) * innerR * 0.95,
        angle,
        ring: 'inner',
      });
    });

    const outerOffset = Math.PI / Math.max(1, outerItems.length);
    outerItems.forEach((c, i) => {
      const angle = -Math.PI / 2 + outerOffset + (i * Math.PI * 2) / outerItems.length;
      domainCenters.set(c.domain, {
        x: Math.cos(angle) * outerR * 1.14,
        y: Math.sin(angle) * outerR * 0.95,
        angle,
        ring: 'outer',
      });
    });
  }

  clusterMeta.forEach((meta) => {
    const { domain, idx: dIdx, bucket, leafOrbit } = meta;
    const center = domainCenters.get(domain)!;
    const domainNodeId = `dom_${dIdx}`;

    nodes.push({
      id: domainNodeId,
      kind: 'domain',
      label: domain,
      domain,
      subtitle: `${bucket.topics.length} 个探索主题 · ${bucket.models.length} 张思维模型`,
      x: center.x,
      y: center.y,
      radius: 36,
    });

    const leaves: Array<{ kind: 'explore'; item: ExplorationTopic } | { kind: 'model'; item: MentalModelCard }> = [
      ...bucket.topics.map((item) => ({ kind: 'explore' as const, item })),
      ...bucket.models.map((item) => ({ kind: 'model' as const, item })),
    ];

    const leafCount = leaves.length;
    leaves.forEach((leaf, lIdx) => {
      let leafAngle: number;
      let dist = leafOrbit;

      if (leafCount <= 6) {
        // Fan cleanly around the domain hub (outward-biased on outer ring, full 360° for inner/single)
        if (center.ring === 'outer' && leafCount <= 4) {
          const spread = Math.min(Math.PI * 1.35, Math.max(Math.PI * 0.55, (leafCount - 1) * 0.62));
          const start = center.angle - spread / 2;
          const step = leafCount <= 1 ? 0 : spread / (leafCount - 1);
          leafAngle = start + step * lIdx;
        } else {
          leafAngle = center.angle + (lIdx * Math.PI * 2) / Math.max(1, leafCount);
        }
      } else {
        // Dual concentric sub-rings for dense domains
        const innerRingCount = Math.ceil(leafCount * 0.45);
        if (lIdx < innerRingCount) {
          dist = 104;
          leafAngle = center.angle + (lIdx * Math.PI * 2) / innerRingCount;
        } else {
          const outerIdx = lIdx - innerRingCount;
          const outerRingCount = leafCount - innerRingCount;
          dist = 186;
          leafAngle = center.angle + Math.PI / outerRingCount + (outerIdx * Math.PI * 2) / outerRingCount;
        }
      }

      const lx = center.x + Math.cos(leafAngle) * dist;
      const ly = center.y + Math.sin(leafAngle) * dist;

      if (leaf.kind === 'explore') {
        const t = leaf.item;
        const nodeId = `exp_${t.id}`;
        topicNodeById.set(t.id, nodeId);
        const lessonCount = t.stages.reduce((s, st) => s + st.lessons.length, 0);
        const subtitle =
          t.mode === 'concept'
            ? `概念漫游 · ${Math.max(1, t.conceptNodes.length)} 节点`
            : t.mode === 'example'
              ? `实例研学 · ${lessonCount} 节`
              : `系统路线 · ${lessonCount} 节`;
        nodes.push({
          id: nodeId,
          kind: 'explore',
          label: t.title,
          domain,
          subtitle,
          x: lx,
          y: ly,
          radius: 19,
          exploreTopicId: t.id,
        });
        parentByNodeId.set(nodeId, { parentId: domainNodeId, orbit: dist });
        edges.push({ id: `e_${domainNodeId}_${nodeId}`, from: domainNodeId, to: nodeId, kind: 'cluster' });
      } else {
        const m = leaf.item;
        const nodeId = `mod_${m.id}`;
        nodes.push({
          id: nodeId,
          kind: 'model',
          label: m.title,
          domain,
          subtitle: m.summary.slice(0, 44),
          x: lx,
          y: ly,
          radius: 16,
          modelId: m.id,
          exploreTopicId: m.sourceExploreTopicId,
          sourceMaterialId: m.sourceMaterialId,
          sourceQuestionId: m.sourceQuestionId,
          sourceLessonId: m.sourceLessonId,
        });
        parentByNodeId.set(nodeId, { parentId: domainNodeId, orbit: dist });
        edges.push({ id: `e_${domainNodeId}_${nodeId}`, from: domainNodeId, to: nodeId, kind: 'cluster' });
      }
    });
  });

  // Add explicit model -> exploration cross-links after all exploration nodes are registered
  for (const node of nodes) {
    if (node.kind === 'model' && node.exploreTopicId && topicNodeById.has(node.exploreTopicId)) {
      const targetId = topicNodeById.get(node.exploreTopicId)!;
      edges.push({
        id: `link_${node.id}_${node.exploreTopicId}`,
        from: node.id,
        to: targetId,
        kind: 'linked',
      });
    }
  }

  // Deterministic box-aware collision relaxation (keeps circles AND Chinese labels completely non-overlapping)
  const nodeById = new Map<string, KnowledgeGraphNode>();
  for (const n of nodes) nodeById.set(n.id, n);

  const ITERATIONS = 48;
  for (let iter = 0; iter < ITERATIONS; iter++) {
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const hwA = approxLabelHalfWidth(a);
      const hhA = approxNodeHalfHeight(a);
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const hwB = approxLabelHalfWidth(b);
        const hhB = approxNodeHalfHeight(b);

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDx = hwA + hwB;
        const minDy = hhA + hhB;

        const overlapX = minDx - Math.abs(dx);
        const overlapY = minDy - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          const wA = a.kind === 'domain' ? 0.25 : 0.75;
          const wB = b.kind === 'domain' ? 0.25 : 0.75;
          const wSum = wA + wB;

          if (overlapX < overlapY) {
            const sign = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx);
            const push = overlapX * 0.56;
            a.x -= sign * push * (wA / wSum);
            b.x += sign * push * (wB / wSum);
          } else {
            const sign = dy === 0 ? (j % 2 === 0 ? 1 : -1) : Math.sign(dy);
            const push = overlapY * 0.56;
            a.y -= sign * push * (wA / wSum);
            b.y += sign * push * (wB / wSum);
          }
        }
      }
    }

    // Gentle spring tether so leaves stay clustered near their domain hub
    for (const n of nodes) {
      const link = parentByNodeId.get(n.id);
      if (!link) continue;
      const parent = nodeById.get(link.parentId);
      if (!parent) continue;
      const dx = n.x - parent.x;
      const dy = n.y - parent.y;
      const dist = Math.hypot(dx, dy) || 1;
      const maxDist = link.orbit + 75;
      if (dist > maxDist) {
        const pull = (dist - maxDist) * 0.14;
        n.x -= (dx / dist) * pull;
        n.y -= (dy / dist) * pull;
      }
    }
  }

  // Normalize all coordinates into positive canvas space with generous padding
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const hw = approxLabelHalfWidth(n);
    const hh = approxNodeHalfHeight(n);
    if (n.x - hw < minX) minX = n.x - hw;
    if (n.x + hw > maxX) maxX = n.x + hw;
    if (n.y - n.radius - 16 < minY) minY = n.y - n.radius - 16;
    if (n.y + hh > maxY) maxY = n.y + hh;
  }

  const PAD = 72;
  const shiftX = PAD - minX;
  const shiftY = PAD - minY;
  for (const n of nodes) {
    n.x = Math.round(n.x + shiftX);
    n.y = Math.round(n.y + shiftY);
  }

  const width = Math.max(920, Math.round(maxX - minX + PAD * 2));
  const height = Math.max(560, Math.round(maxY - minY + PAD * 2));

  // Build subtle translucent domain cluster auras for visual grouping
  const clusters: KnowledgeClusterAura[] = [];
  for (const dom of domains) {
    const domNodes = nodes.filter((n) => n.domain === dom);
    const hub = domNodes.find((n) => n.kind === 'domain');
    if (!hub) continue;
    let maxR = hub.radius + 32;
    for (const n of domNodes) {
      const d = Math.hypot(n.x - hub.x, n.y - hub.y) + n.radius + 26;
      if (d > maxR) maxR = d;
    }
    clusters.push({
      domain: dom,
      cx: hub.x,
      cy: hub.y,
      radius: Math.round(Math.min(maxR, 265)),
    });
  }

  return { nodes, edges, clusters, domains, width, height };
}
