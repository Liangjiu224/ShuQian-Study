// @vitest-environment happy-dom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { LearningPlanGraph } from '../src/components/LearningPlanGraph';
import { RichBlock } from '../src/components/RichBlock';
import { StoreProvider } from '../src/core/store/store';
import {
  buildGlobalKnowledgeGraph,
  buildKnowledgeMapAiPrompt,
  computeInitialKnowledgeCamera,
  normalizeConceptTitleKey,
  parseKnowledgeMapAiResponse,
  resolveCanonicalDomain,
} from '../src/core/pedagogy/knowledge-map';
import {
  buildExploreCoPlanPrompt,
  buildExploreFeynmanEvalPrompt,
  buildExploreRoadmapGenPrompt,
  buildFeynmanEvalPrompt,
  buildFeynmanFollowUpEvalPrompt,
  computeCoPlanProgress,
} from '../src/core/pedagogy/prompts';
import {
  createDatabaseBackupJson,
  mergeDatabases,
  parseDatabaseBackup,
} from '../src/core/store/backup';
import { createDefaultSettings } from '../src/core/ai/presets';
import type {
  ExplorationTopic,
  MentalModelCard,
  QuestionItem,
  StudentProfile,
  TeachingTurn,
  WarmLampDatabase,
} from '../src/core/types';

const PROFILE: StudentProfile = {
  name: '测试同学',
  stage: '大学',
  pacePreference: 'balanced',
};

function makeTopic(overrides: Partial<ExplorationTopic> = {}): ExplorationTopic {
  return {
    id: 'exp_1',
    title: '白熊效应',
    domain: '心理学',
    mode: 'concept',
    planningPhase: 'active',
    initialGoal: '搞懂白熊效应',
    coPlanTurns: [],
    stages: [],
    conceptNodes: [],
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  };
}

describe('v3.3.0 Batch 3.1 — Feynman Check Remediation Closure (Scheme 3-A)', () => {
  it('enables check options in RichBlock when onSelectOption is passed and marks selectedOption', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onSelect = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(RichBlock, {
            block: {
              t: 'check',
              prompt: '刚才你漏掉了哪个前提条件？',
              options: ['A. 光滑斜面无摩擦', 'B. 空气阻力必须翻倍'],
            },
            selectedOption: 'A. 光滑斜面无摩擦',
            onSelectOption: onSelect,
          })
        )
      );
      await new Promise((r) => setTimeout(r, 40));
    });

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('.wl-check-pill'));
    expect(buttons).toHaveLength(2);
    expect(buttons[0].disabled).toBe(false);
    expect(buttons[1].disabled).toBe(false);
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('false');

    buttons[1].click();
    expect(onSelect).toHaveBeenCalledWith('B. 空气阻力必须翻倍');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('constrains Feynman prompts to single concise check on partial/needs_fix and formats follow-up prompt', () => {
    const question: QuestionItem = {
      id: 'q1',
      materialId: 'm1',
      indexLabel: '第 1 题',
      questionType: '解答题',
      difficulty: '基础',
      subjectTag: '物理',
      stem: '质量为 m 的物块沿光滑斜面下滑',
      highlights: [],
      prerequisites: [],
      masteryStatus: 'learning',
      turns: [],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      updatedAt: 1000,
    };

    const qMsgs = buildFeynmanEvalPrompt({
      question,
      studentExplanation: '我用重力 mg 往下滑',
      profile: PROFILE,
      language: 'zh-CN',
    });
    expect(qMsgs[0].content).toContain('若为 mastered，严禁输出任何 check 块');
    expect(qMsgs[0].content).toContain('最多 1 个精炼 check 块');

    const eMsgs = buildExploreFeynmanEvalPrompt({
      subject: '心理与认知',
      title: '白熊效应',
      contextText: '越想压抑念头，反弹越强',
      studentExplanation: '就是不让自己想反而更想',
      profile: PROFILE,
    });
    expect(eMsgs[0].content).toContain('追问克制约束');

    const fuMsgs = buildFeynmanFollowUpEvalPrompt({
      subject: '物理',
      title: '第 1 题',
      referenceContext: '沿斜面分力为 $mg\\sin\\theta$',
      studentExplanation: '我用重力 mg 往下滑',
      priorFeedbackSummary: '缺少投影角度正弦因子',
      chosenOption: 'A. 需要乘以 sinθ 得到沿斜面分力',
      profile: PROFILE,
    });
    expect(fuMsgs[0].content).toContain('严禁再输出新的 check 块');
    expect(fuMsgs[1].content).toContain('围绕刚才漏项的补充回答：A. 需要乘以 sinθ 得到沿斜面分力');
  });
});

describe('v3.3.1 — Explore Adaptive 3~4 Round Co-Plan Diagnostic & 4-Step Stepper', () => {
  it('enforces no-lecturing guardrails, never force-closes at round 1/2, drills adaptively, and retains 4 full rounds', () => {
    const topicRound1 = makeTopic({ mode: 'roadmap', planningPhase: 'co_plan', title: 'Rust 所有权入门' });
    const round1Msgs = buildExploreCoPlanPrompt({
      topic: topicRound1,
      profile: PROFILE,
      userMessage: '我想学 Rust 所有权，顺便说说生命周期是什么？',
    });
    expect(round1Msgs[0].content).toContain('开场先立全貌，后续严禁讲课');
    expect(round1Msgs[0].content).toContain('彻底去 AI 味');
    expect(round1Msgs[0].content).toContain('概念系统概览');
    expect(round1Msgs[0].content).toContain('严禁使用抒情渲染或 AI 味套话');
    expect(round1Msgs[0].content).toContain('顺口追问 1 句封顶');
    expect(round1Msgs[0].content).not.toContain('SVG 画图铁律');
    expect(round1Msgs[0].content).not.toContain('必须立即收口');

    const a1: TeachingTurn = {
      id: 'a1',
      role: 'assistant',
      createdAt: 100,
      blocks: [
        { t: 'text', md: '我们先摸一下你的大致起点。' },
        { t: 'check', prompt: '当前基础？', options: ['零基础', '有 C++ 经验'] },
      ],
    };
    const u1: TeachingTurn = { id: 'u1', role: 'user', createdAt: 200, userText: '零基础，学过一点 Python', blocks: [] };

    // Round 2 (assistantRound === 1): MUST NOT forceClose; instructs adaptive boundary probe
    const round2Msgs = buildExploreCoPlanPrompt({
      topic: makeTopic({ mode: 'roadmap', planningPhase: 'co_plan', title: 'Rust 所有权入门', coPlanTurns: [a1, u1] }),
      profile: PROFILE,
      userMessage: '零基础，学过一点 Python',
    });
    expect(round2Msgs[0].content).toContain('严禁提前收口');
    expect(round2Msgs[0].content).toContain('自适应边界试探');
    expect(round2Msgs[0].content).toContain('贴近日常的具体卡点');
    expect(round2Msgs[0].content).toContain('1 句简短自然的口语过渡');
    expect(round2Msgs[0].content).not.toContain('兜底强制收口');

    const a2: TeachingTurn = {
      id: 'a2',
      role: 'assistant',
      createdAt: 300,
      blocks: [
        { t: 'text', md: '写惯 Python 的人最容易在值传递还是引用传递上犯迷糊。' },
        { t: 'check', prompt: '下面这段 let s2 = s1; 后再打印 s1，你直觉会怎样？', options: ['A. 报错', 'B. 有点印象但说不准', 'C. 完全看不懂'] },
      ],
    };
    const u2: TeachingTurn = { id: 'u2', role: 'user', createdAt: 400, userText: 'B. 有点印象但说不准', blocks: [] };

    // Round 3 (assistantRound === 2): adaptive difficulty up/down calibration, still NOT forceClose
    const round3Msgs = buildExploreCoPlanPrompt({
      topic: makeTopic({ mode: 'roadmap', planningPhase: 'co_plan', title: 'Rust 所有权入门', coPlanTurns: [a1, u1, a2, u2] }),
      profile: PROFILE,
      userMessage: 'B. 有点印象但说不准',
    });
    expect(round3Msgs[0].content).toContain('自动降一阶');
    expect(round3Msgs[0].content).toContain('自动升一阶');
    expect(round3Msgs[0].content).not.toContain('兜底强制收口');

    const a3: TeachingTurn = {
      id: 'a3',
      role: 'assistant',
      createdAt: 500,
      blocks: [
        { t: 'text', md: '所有权转移这个点确实最容易糊，已记进路线前排重点拆。' },
        { t: 'check', prompt: '那更基础一点：栈和堆的区别你平时写代码接触过吗？', options: ['A. 知道个大概', 'B. 完全没概念'] },
      ],
    };
    const u3: TeachingTurn = { id: 'u3', role: 'user', createdAt: 600, userText: 'B. 完全没概念', blocks: [] };

    // Round 4 (assistantRound === 3): plain concise 3-item closing checklist (zero AI clichés)
    const round4Msgs = buildExploreCoPlanPrompt({
      topic: makeTopic({ mode: 'roadmap', planningPhase: 'co_plan', title: 'Rust 所有权入门', coPlanTurns: [a1, u1, a2, u2, a3, u3] }),
      profile: PROFILE,
      userMessage: 'B. 完全没概念',
    });
    expect(round4Msgs[0].content).toContain('3 条短清单');
    expect(round4Msgs[0].content).toContain('已知跳过');
    expect(round4Msgs[0].content).toContain('重点补齐');
    expect(round4Msgs[0].content).toContain('路线切入点');

    const a4: TeachingTurn = {
      id: 'a4',
      role: 'assistant',
      createdAt: 700,
      blocks: [{ t: 'check', prompt: '最后确认一下实战方向？', options: ['A. CLI 工具', 'B. Web 后端'] }],
    };
    const u4: TeachingTurn = { id: 'u4', role: 'user', createdAt: 800, userText: 'A. CLI 工具', blocks: [] };

    // Round 5 (assistantRound === 4): hard ceiling forceClose + full 4-round history retained (10-turn limit)
    const round5Msgs = buildExploreCoPlanPrompt({
      topic: makeTopic({
        mode: 'roadmap',
        planningPhase: 'co_plan',
        title: 'Rust 所有权入门',
        coPlanTurns: [a1, u1, a2, u2, a3, u3, a4, u4],
      }),
      profile: PROFILE,
      userMessage: 'A. CLI 工具',
    });
    expect(round5Msgs[0].content).toContain('兜底强制收口');
    expect(round5Msgs[0].content).toContain('严禁再继续抛出新的 `check` 选择题');
    // System + 8 history turns + current user = 10 messages (round 1 turn NOT evicted!)
    expect(round5Msgs.length).toBe(10);
    expect(round5Msgs.some((m) => typeof m.content === 'string' && m.content.includes('学过一点 Python'))).toBe(true);

    // Roadmap generator receives both check probe prompts & user replies and maps blind spots to n1/branches
    const roadmapMsgs = buildExploreRoadmapGenPrompt({
      topic: makeTopic({
        mode: 'roadmap',
        planningPhase: 'co_plan',
        title: 'Rust 所有权入门',
        coPlanTurns: [a1, u1, a2, u2, a3, u3],
      }),
      profile: PROFILE,
    });
    expect(roadmapMsgs[0].content).toContain('逐条吸收初诊摸底画像');
    expect(roadmapMsgs[0].content).toContain('第 1 节切入点（n1）');
    expect(roadmapMsgs[1].content).toContain('let s2 = s1');
    expect(roadmapMsgs[1].content).toContain('B. 完全没概念');
  });

  it('tracks 4-step co-plan progress without premature round-1 closure', () => {
    const turnCheck: TeachingTurn = {
      id: 'a1',
      role: 'assistant',
      createdAt: 1,
      blocks: [{ t: 'check', prompt: '起点？', options: ['A', 'B'] }],
    };
    const turnClose: TeachingTurn = {
      id: 'a_close',
      role: 'assistant',
      createdAt: 9,
      blocks: [{ t: 'text', md: '专属学习侧写已完成，可以生成路线！' }],
    };
    const u1: TeachingTurn = { id: 'u1', role: 'user', createdAt: 2, userText: 'A', blocks: [] };
    const u2: TeachingTurn = { id: 'u2', role: 'user', createdAt: 4, userText: 'B', blocks: [] };
    const u3: TeachingTurn = { id: 'u3', role: 'user', createdAt: 6, userText: 'C', blocks: [] };

    // Step 1: initial AI greeting, 0 user answers
    expect(computeCoPlanProgress([turnCheck], false)).toEqual({
      userCount: 0,
      assistantCount: 1,
      step: 1,
      hasClosingSummary: false,
      readyToGenerate: false,
    });

    // Step 2: 1 user answer -> MUST stay on step 2 with readyToGenerate=false even if AI omitted check!
    expect(computeCoPlanProgress([turnCheck, u1, turnCheck], false)).toEqual({
      userCount: 1,
      assistantCount: 2,
      step: 2,
      hasClosingSummary: false,
      readyToGenerate: false,
    });
    expect(computeCoPlanProgress([turnCheck, u1, turnClose], false)).toEqual({
      userCount: 1,
      assistantCount: 2,
      step: 2,
      hasClosingSummary: false,
      readyToGenerate: false,
    });

    // Step 3: 2 user answers + AI still probing with check -> step 3, not ready yet
    expect(computeCoPlanProgress([turnCheck, u1, turnCheck, u2, turnCheck], false)).toEqual({
      userCount: 2,
      assistantCount: 3,
      step: 3,
      hasClosingSummary: false,
      readyToGenerate: false,
    });

    // Step 4 (early explicit portrait): 2 user answers + AI portrait without check -> step 4 & readyToGenerate=true
    const earlyPortrait = computeCoPlanProgress([turnCheck, u1, turnCheck, u2, turnClose], false);
    expect(earlyPortrait.step).toBe(4);
    expect(earlyPortrait.hasClosingSummary).toBe(true);
    expect(earlyPortrait.readyToGenerate).toBe(true);

    // Step 4 (standard 3 user answers): while streaming stays step 3 / not ready; once finished -> step 4 & ready
    const streamingRound3 = computeCoPlanProgress([turnCheck, u1, turnCheck, u2, turnCheck, u3], true);
    expect(streamingRound3.step).toBe(3);
    expect(streamingRound3.readyToGenerate).toBe(false);

    const finishedRound3 = computeCoPlanProgress([turnCheck, u1, turnCheck, u2, turnCheck, u3, turnClose], false);
    expect(finishedRound3.step).toBe(4);
    expect(finishedRound3.hasClosingSummary).toBe(true);
    expect(finishedRound3.readyToGenerate).toBe(true);
  });
});

describe('v3.3.0 Batch 3.3 — Global Knowledge Map Overhaul', () => {
  it('consolidates fragmented raw domains deterministically while keeping raw sub-tags', () => {
    expect(resolveCanonicalDomain('心理学').domain).toBe('心理与认知');
    expect(resolveCanonicalDomain('认知心理学').domain).toBe('心理与认知');
    expect(resolveCanonicalDomain('心理与逻辑').domain).toBe('心理与认知');
    expect(resolveCanonicalDomain('心理学与认知').domain).toBe('心理与认知');
    expect(resolveCanonicalDomain('网络技术').domain).toBe('计算机与网络');
    expect(resolveCanonicalDomain('计算机网络').domain).toBe('计算机与网络');
    expect(resolveCanonicalDomain('哲学').domain).toBe('哲学与思辨');
    expect(resolveCanonicalDomain('哲学经典').domain).toBe('哲学与思辨');
    expect(resolveCanonicalDomain('批判性思维').domain).toBe('哲学与思辨');
    expect(resolveCanonicalDomain('逻辑思辨').domain).toBe('哲学与思辨');

    const sub = resolveCanonicalDomain('心理学与认知 · 认知偏误');
    expect(sub.domain).toBe('心理与认知');
    expect(sub.subTag).toBe('认知偏误');
  });

  it('aggregates duplicate concepts in same macro-domain and enforces strict mathematical cluster isolation', () => {
    expect(normalizeConceptTitleKey('「巴纳姆效应」')).toBe(normalizeConceptTitleKey('巴纳姆效应'));

    const rawPairs: Array<{ title: string; domain: string }> = [
      { title: '白熊效应', domain: '认知心理学' },
      { title: '巴纳姆效应', domain: '心理学' },
      { title: '「巴纳姆效应」', domain: '心理学与认知' },
      { title: '性压抑', domain: '心理与逻辑' },
      { title: '性压抑', domain: '心理学' },
      { title: '损失厌恶', domain: '心理学' },
      { title: '确认偏误', domain: '认知心理学' },
      { title: 'TCP 三次握手', domain: '网络技术' },
      { title: 'TLS 1.3 握手', domain: '计算机网络' },
      { title: 'HTTP/3 QUIC', domain: '网络技术' },
      { title: 'MCP 协议架构', domain: 'AI 工程' },
      { title: 'ECharts 力导向图', domain: '数据可视化' },
      { title: '洞穴寓言', domain: '哲学经典' },
      { title: '稻草人谬误', domain: '批判性思维' },
      { title: '三段论', domain: '逻辑思辨' },
      { title: '存在先于本质', domain: '哲学' },
      { title: '动词ます形', domain: '日语学习' },
      { title: '助词は与が', domain: '日语学习' },
      { title: '前景理论', domain: '行为经济学' },
      { title: '纳什均衡', domain: '博弈论' },
      { title: '动态规划状态转移', domain: '算法' },
      { title: '熵增定律', domain: '物理学' },
      { title: '文艺复兴透视法', domain: '艺术史' },
      { title: '人机工效握持', domain: '工业设计' },
      { title: '独立笔记工作流', domain: '未归类小众' },
    ];

    const explorations: ExplorationTopic[] = rawPairs.map((p, idx) =>
      makeTopic({
        id: `e_${idx}`,
        title: p.title,
        domain: p.domain,
        createdAt: 100 + idx,
        updatedAt: 200 + idx,
      })
    );

    const models: MentalModelCard[] = [
      {
        id: 'mod_dup',
        title: '性压抑',
        subject: '心理学',
        kind: 'draw',
        summary: '模型卡片版',
        createdAt: 500,
        reviewSchedule: { nextReviewAt: 0, intervalDays: 1, easeFactor: 2.5, reviewCount: 0, lastReviewedAt: 0 },
      },
      {
        id: 'mod_cross',
        title: '第一性原理边界',
        subject: '批判性思维',
        kind: 'draw',
        summary: '追问不可再分前提',
        sourceExploreTopicId: 'e_0',
        createdAt: 600,
        reviewSchedule: { nextReviewAt: 0, intervalDays: 1, easeFactor: 2.5, reviewCount: 0, lastReviewedAt: 0 },
      },
    ];

    const graph = buildGlobalKnowledgeGraph(explorations, models);

    // Duplicate consolidation: Barnum (x2) and Sex repression (x3)
    const barnum = graph.nodes.find((n) => n.label.includes('巴纳姆效应'));
    expect(barnum?.mergeCount).toBe(2);
    expect(barnum?.records).toHaveLength(2);

    const sexRepression = graph.nodes.find((n) => n.label === '性压抑');
    expect(sexRepression?.mergeCount).toBe(3);

    // White bear effect stays strictly in 心理与认知, NOT 计算机与网络
    const whiteBear = graph.nodes.find((n) => n.label === '白熊效应')!;
    expect(whiteBear.domain).toBe('心理与认知');

    // Macro-cluster circle isolation: no two cluster circles touch or overlap
    for (let i = 0; i < graph.clusters.length; i++) {
      for (let j = i + 1; j < graph.clusters.length; j++) {
        const a = graph.clusters[i];
        const b = graph.clusters[j];
        expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThanOrEqual(a.radius + b.radius + 36);
      }
    }

    // Strict child mathematical boundary clamping: inside own aura, strictly outside every other aura
    for (const node of graph.nodes) {
      if (node.kind === 'domain') continue;
      const own = graph.clusters.find((c) => c.domain === node.domain)!;
      expect(Math.hypot(node.x - own.cx, node.y - own.cy)).toBeLessThanOrEqual(
        own.radius - node.radius - 10 + 0.01
      );
      for (const other of graph.clusters) {
        if (other.domain === node.domain) continue;
        expect(Math.hypot(node.x - other.cx, node.y - other.cy)).toBeGreaterThan(
          other.radius + node.radius
        );
      }
    }

    // Smart initial camera focuses primary cluster cleanly at readable scale when full overview is < 48%
    const initialCam = computeInitialKnowledgeCamera(graph, graph.nodes, 800, 460, 'ALL', 48);
    expect(initialCam.scale).toBeGreaterThanOrEqual(0.48);
  });

  it('builds/parses AI reorganization cache, creates curved bridge edges, and persists through backup merge', () => {
    const t1 = makeTopic({ id: 't1', title: '白熊效应', domain: '自定义心理' });
    const t2 = makeTopic({ id: 't2', title: '斯多葛控制二分', domain: '古典随想' });
    const m1: MentalModelCard = {
      id: 'm1',
      title: '反讽过程模型',
      subject: '实验笔记',
      kind: 'draw',
      summary: '监控机制',
      createdAt: 1,
      reviewSchedule: { nextReviewAt: 0, intervalDays: 1, easeFactor: 2.5, reviewCount: 0, lastReviewedAt: 0 },
    };

    const msgs = buildKnowledgeMapAiPrompt([t1, t2], [m1]);
    expect(msgs[1].content).toContain('exp:t1');
    expect(msgs[1].content).toContain('mod:m1');

    const aiCache = parseKnowledgeMapAiResponse(
      JSON.stringify({
        assignments: {
          'exp:t1': '心理与认知',
          'exp:t2': '哲学与思辨',
          'mod:m1': '心理与认知',
          'invalid:id': '科学',
        },
        bridges: [
          { from: 'exp:t1', to: 'exp:t2', reason: '可控感边界与反讽反弹相通' },
        ],
      })
    );
    expect(aiCache.assignments['exp:t1']).toBe('心理与认知');
    expect(aiCache.assignments['exp:t2']).toBe('哲学与思辨');
    expect(aiCache.assignments['invalid:id']).toBeUndefined();
    expect(aiCache.bridges).toHaveLength(1);

    const graph = buildGlobalKnowledgeGraph([t1, t2], [m1], { aiCache });
    expect(graph.domains.sort()).toEqual(['哲学与思辨', '心理与认知'].sort());
    expect(graph.edges.some((e) => e.kind === 'bridge' && e.reason?.includes('可控感'))).toBe(true);

    // Backup roundtrip
    const db1: WarmLampDatabase = {
      schemaVersion: 1,
      settings: createDefaultSettings(),
      materials: [],
      mentalModels: [m1],
      explorations: [t1, t2],
      knowledgeMapCache: aiCache,
    };
    const json = createDatabaseBackupJson(db1);
    const parsed = parseDatabaseBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.knowledgeMapCache?.assignments['exp:t2']).toBe('哲学与思辨');
      const merged = mergeDatabases(
        { ...db1, knowledgeMapCache: undefined },
        parsed.data,
        { mode: 'merge' }
      );
      expect(merged.db.knowledgeMapCache?.bridges).toHaveLength(1);
    }
  });
});

describe('Scheme 5A — Mobile LearningPlanGraph Full-Surface Touch Pan (Including Over Nodes)', () => {
  it('pans canvas when touch-dragging directly on a DAG node (>= 8px) and still selects on tap', async () => {
    const topic = makeTopic({
      mode: 'roadmap',
      planningPhase: 'active',
      title: '古希腊哲学路线',
      stages: [
        {
          id: 's1',
          title: '阶段一：问题意识',
          goal: '从洞穴寓言切入',
          lessons: [
            { id: 'n1', title: '洞穴寓言', brief: '影子与火光', status: 'learning', turns: [], branches: [], dependsOn: [] },
            { id: 'n2', title: '苏格拉底追问法', brief: '我一无所知', status: 'not_started', turns: [], branches: [], dependsOn: ['n1'] },
          ],
        },
      ],
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        React.createElement(LearningPlanGraph, {
          topic,
          activeLessonId: 'n1',
          onEnterLesson: vi.fn(),
          onToggleMastered: vi.fn(),
        })
      );
    });

    const vp = host.querySelector('.wl-dag-viewport') as HTMLDivElement;
    const stage = host.querySelector('.wl-dag-stage') as HTMLDivElement;
    const nodes = host.querySelectorAll('.wl-dag-node');
    expect(vp).not.toBeNull();
    expect(stage).not.toBeNull();
    expect(nodes.length).toBe(2);

    const beforeTransform = stage.style.transform;
    const secondNode = nodes[1] as HTMLButtonElement;

    // Simulate mobile touch drag starting directly on top of a node button
    const makeTouchEvt = (type: string, x: number, y: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
      const touch = { clientX: x, clientY: y };
      Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [touch] });
      Object.defineProperty(ev, 'changedTouches', { value: [touch] });
      return ev;
    };

    await act(async () => {
      secondNode.dispatchEvent(makeTouchEvt('touchstart', 180, 200));
      secondNode.dispatchEvent(makeTouchEvt('touchmove', 130, 120));
      secondNode.dispatchEvent(makeTouchEvt('touchend', 130, 120));
    });

    const afterDragTransform = stage.style.transform;
    expect(afterDragTransform).not.toBe(beforeTransform);
    // Synthetic click right after drag should be suppressed so node 2 is NOT accidentally selected
    await act(async () => {
      secondNode.click();
    });
    expect(secondNode.classList.contains('is-selected')).toBe(false);

    // Wait past click suppression window and verify a clean tap still selects node 2
    await new Promise((r) => setTimeout(r, 290));
    await act(async () => {
      secondNode.click();
    });
    expect(secondNode.classList.contains('is-selected')).toBe(true);

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
