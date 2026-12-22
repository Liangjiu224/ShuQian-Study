import { describe, expect, it } from 'vitest';
import { extractArticleFromHtml, normalizeWebUrl } from '../src/core/ingest/url-reader';
import { parseConceptCardResponse } from '../src/core/pedagogy/concept-card';
import { buildGlobalKnowledgeGraph } from '../src/core/pedagogy/knowledge-map';
import type { ExplorationTopic, MentalModelCard } from '../src/core/types';

describe('v3.2.0 Batch 4 — 15s concept card, web URL reader & global knowledge map', () => {
  it('normalizes web URLs and extracts clean readable article prose while stripping nav/scripts', () => {
    expect(normalizeWebUrl('example.com/posts/mcp')).toBe('https://example.com/posts/mcp');
    expect(normalizeWebUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeWebUrl('not-a-host')).toBeNull();

    const html = `<!doctype html><html><head>
      <title>Fallback Title</title>
      <meta property="og:title" content="深入理解 MCP 协议架构" />
    </head><body>
      <nav><a href="/">首页</a><a href="/about">关于</a></nav>
      <script>window.__noise = "secret";</script>
      <article>
        <h1>深入理解 MCP 协议架构</h1>
        <p>MCP（Model Context Protocol）把大模型与外部工具之间的接口统一了起来，像 USB-C 一样免去逐一适配。</p>
        <p>通过标准化的资源与工具描述，任何支持协议的客户端都能安全调用本地文件、数据库或知识库。这段正文刻意写长一点以超过二百六十个字符阈值，确保正文提取器优先命中 article 节点而不是整页 body 节点，从而把侧栏与页脚广告彻底过滤干净。</p>
      </article>
      <footer>版权所有 &copy; 2026</footer>
    </body></html>`;

    const article = extractArticleFromHtml(html, 'https://docs.example.com/mcp');
    expect(article.title).toBe('深入理解 MCP 协议架构');
    expect(article.host).toBe('docs.example.com');
    expect(article.text).toContain('USB-C');
    expect(article.text).not.toContain('window.__noise');
    expect(article.text).not.toContain('版权所有');
  });

  it('parses 15-second Concept Flash Card JSON cleanly and builds fallback SVG when omitted', () => {
    const raw = JSON.stringify({
      term: 'MoE 混合专家',
      domain: 'AI 架构',
      tagline: '每次推理只唤醒最擅长的少数专家子网络',
      threeLines: [
        '把一个超大模型拆成很多个各有所长的专家小网络。',
        '路由器根据当前词元只挑选 1~2 个专家参与计算，大幅降低算力消耗。',
        '例如 DeepSeek-V3 总参数量很大，但每个词实际只激活其中一小部分参数。',
      ],
      prerequisites: [
        { name: 'Transformer 前馈层', brief: 'MoE 通常替换的是标准 FFN 模块' },
        { name: '门控路由机制', brief: '决定把当前输入分给哪几位专家' },
      ],
    });

    const card = parseConceptCardResponse(raw, 'MoE');
    expect(card.term).toBe('MoE 混合专家');
    expect(card.threeLines).toHaveLength(3);
    expect(card.prerequisites).toHaveLength(2);
    expect(card.svg).toContain('<svg');
    expect(card.svg).toContain('MoE 混合专家');
  });

  it('builds a multi-domain global knowledge graph uniting explorations and mental models with cross-links', () => {
    const explorations: ExplorationTopic[] = [
      {
        id: 'exp1',
        title: 'AI Agent 与 MCP 实战',
        domain: 'AI 工程',
        initialGoal: '搞懂 MCP',
        mode: 'roadmap',
        planningPhase: 'active',
        coPlanTurns: [],
        stages: [{ id: 's1', title: '基础', goal: '入门', lessons: [] }],
        conceptNodes: [],
        createdAt: 1,
        updatedAt: 2,
      },
      {
        id: 'exp2',
        title: '行为经济学直觉',
        domain: '经济学',
        initialGoal: '前景理论',
        mode: 'concept',
        planningPhase: 'active',
        coPlanTurns: [],
        stages: [],
        conceptNodes: [],
        createdAt: 1,
        updatedAt: 2,
      },
    ];
    const models: MentalModelCard[] = [
      {
        id: 'm1',
        title: 'MCP 三层通信模型',
        subject: 'AI 工程',
        summary: 'Host - Client - Server 解耦架构',
        kind: 'draw',
        sourceExploreTopicId: 'exp1',
        createdAt: 3,
        reviewSchedule: { nextReviewAt: 1, intervalDays: 1, easeFactor: 2.3, reviewCount: 0, lastReviewedAt: 1 },
      },
    ];

    const graph = buildGlobalKnowledgeGraph(explorations, models);
    expect(graph.domains).toEqual(['计算机与网络', '经管与社会']);
    expect(graph.nodes.filter((n) => n.kind === 'domain')).toHaveLength(2);
    expect(graph.nodes.filter((n) => n.kind === 'explore')).toHaveLength(2);
    expect(graph.nodes.filter((n) => n.kind === 'model')).toHaveLength(1);
    const aiExp = graph.nodes.find((n) => n.id === 'exp_exp1');
    expect(aiExp?.subTags).toContain('AI 工程');
    // Cross-link between model m1 and exploration exp1 exists
    expect(graph.edges.some((e) => e.from === 'mod_m1' && e.to === 'exp_exp1')).toBe(true);
  });
});
