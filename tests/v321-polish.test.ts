import { describe, expect, it } from 'vitest';
import {
  buildGlobalKnowledgeGraph,
  computeGraphFitTransform,
} from '../src/core/pedagogy/knowledge-map';
import {
  computeMaterialProgress,
  isQuestionCompleted,
  isQuestionInProgress,
  pickContinueQuestion,
} from '../src/core/pedagogy/progress';
import { computeCardAlphaTokens } from '../src/core/theme/themes';
import type { ExplorationTopic, MentalModelCard, QuestionItem, StudyMaterial } from '../src/core/types';

function makeQuestion(id: string, status: QuestionItem['masteryStatus'], hasMasteryReady = false): QuestionItem {
  return {
    id,
    materialId: 'm1',
    indexLabel: `第 ${id} 题`,
    subjectTag: '物理',
    questionType: '计算题',
    difficulty: '基础',
    stem: '光滑斜面加速度求解',
    highlights: [],
    prerequisites: [],
    masteryStatus: status,
    turns: hasMasteryReady
      ? [
          {
            id: `t_${id}`,
            role: 'assistant',
            createdAt: 1000,
            streaming: false,
            blocks: [{ t: 'mastery_ready', summary: '这道题的核心要点已经掌握啦' }],
          },
        ]
      : [],
    branches: [],
    feynmanAttempts: [],
    transferQuizzes: [],
    updatedAt: 1000,
  };
}

describe('v3.2.1 Desk Progress Sync', () => {
  it('counts both verified and mastered (and self-heals mastery_ready turns) as completed', () => {
    const q1 = makeQuestion('1', 'verified');
    const q2 = makeQuestion('2', 'not_started');
    const q3 = makeQuestion('3', 'learning', true); // self-heal legacy session with mastery_ready block

    expect(isQuestionCompleted(q1)).toBe(true);
    expect(isQuestionCompleted(q2)).toBe(false);
    expect(isQuestionCompleted(q3)).toBe(true);
    expect(isQuestionInProgress(q2)).toBe(false);

    const mat: StudyMaterial = {
      id: 'm1',
      title: '受力分解示范册',
      subject: '物理',
      fileName: 'demo',
      sourceType: 'demo',
      status: 'ready',
      progressText: '',
      progressPercent: 100,
      rawExtractedText: '',
      createdAt: 1000,
      updatedAt: 2000,
      questions: [q1, q2],
    };

    expect(computeMaterialProgress(mat)).toEqual({
      total: 2,
      completed: 1,
      inProgress: 0,
      percent: 50,
    });

    // Continue studying skips completed Q1 and jumps directly to Q2
    expect(pickContinueQuestion(mat)?.id).toBe('2');
  });
});

describe('v3.2.1 Linear Card Transparency Tokens', () => {
  it('maps 0%-100% smoothly without contrast lock-in or sudden jumps', () => {
    const t0 = computeCardAlphaTokens(0);
    const t25 = computeCardAlphaTokens(25);
    const t50 = computeCardAlphaTokens(50);
    const t80 = computeCardAlphaTokens(80);
    const t100 = computeCardAlphaTokens(100);

    expect(t0.readingAlpha).toBe(0);
    expect(t0.transparentCards).toBe(true);
    expect(t0.veilOpacity).toBeLessThanOrEqual(0.1);
    expect(t0.blurPx).toBeLessThanOrEqual(5);

    expect(t50.readingAlpha).toBe(48);
    expect(t50.transparentCards).toBe(false);

    expect(t100.readingAlpha).toBe(96);
    expect(t100.veilOpacity).toBeGreaterThanOrEqual(0.85);

    // Strictly monotonic
    expect(t0.readingAlpha).toBeLessThan(t25.readingAlpha);
    expect(t25.readingAlpha).toBeLessThan(t50.readingAlpha);
    expect(t50.readingAlpha).toBeLessThan(t80.readingAlpha);
    expect(t80.readingAlpha).toBeLessThan(t100.readingAlpha);
  });
});

describe('v3.2.1 Global Knowledge Map Anti-Overlap Layout & Camera Fit', () => {
  it('lays out 13 domains and 25 items cleanly with zero overlapping circles', () => {
    const domainNames = [
      '日语学习', '金融科技', '心理学', '网络技术', '计算机网络', '认知心理学',
      '数据可视化', '心理与逻辑', '批判性思维', '哲学', '哲学经典', '逻辑思辨', '心理学与认知',
    ];
    const explorations: ExplorationTopic[] = [];
    for (let i = 0; i < 23; i++) {
      const dom = domainNames[i % domainNames.length];
      explorations.push({
        id: `exp_${i}`,
        title: `${dom}探索主题${i + 1}`,
        domain: dom,
        mode: i % 2 === 0 ? 'roadmap' : 'concept',
        initialGoal: 'goal',
        overview: 'overview',
        stages: [{ id: 's1', title: '阶段1', goal: '', lessons: [{ id: 'l1', title: '节1', brief: '', status: 'not_started', turns: [], branches: [] }] }],
        conceptNodes: [],
        createdAt: 1000 + i,
        updatedAt: 1000 + i,
      } as unknown as ExplorationTopic);
    }
    const models: MentalModelCard[] = [
      {
        id: 'mod_1',
        title: '产婆术的两层含义',
        subject: '哲学',
        kind: 'draw',
        summary: '接生与验真伪',
        createdAt: 2000,
        reviewSchedule: { nextReviewAt: 0, intervalDays: 1, easeFactor: 2.5, reviewCount: 0, lastReviewedAt: 1000 },
      },
      {
        id: 'mod_2',
        title: '动词三组的识别与ます形',
        subject: '日语学习',
        kind: 'draw',
        summary: '三类变形规则',
        createdAt: 2100,
        reviewSchedule: { nextReviewAt: 0, intervalDays: 1, easeFactor: 2.5, reviewCount: 0, lastReviewedAt: 1000 },
      },
    ];

    const graph = buildGlobalKnowledgeGraph(explorations, models);
    expect(graph.domains).toHaveLength(5);
    expect(graph.clusters).toHaveLength(5);
    expect(graph.nodes).toHaveLength(5 + 23 + 2);

    // Every pair of node circles must be strictly non-overlapping
    let overlappingCircles = 0;
    for (let i = 0; i < graph.nodes.length; i++) {
      for (let j = i + 1; j < graph.nodes.length; j++) {
        const a = graph.nodes[i];
        const b = graph.nodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < a.radius + b.radius) {
          overlappingCircles += 1;
        }
      }
    }
    expect(overlappingCircles).toBe(0);

    // Every child node must sit strictly inside its own domain cluster circle
    const clusterByDom = new Map(graph.clusters.map((c) => [c.domain, c]));
    for (const node of graph.nodes) {
      if (node.kind === 'domain') continue;
      const own = clusterByDom.get(node.domain)!;
      expect(Math.hypot(node.x - own.cx, node.y - own.cy)).toBeLessThanOrEqual(
        own.radius - node.radius - 10 + 0.01
      );
    }

    const cam = computeGraphFitTransform(graph.nodes, 900, 500, 48);
    expect(cam.scale).toBeGreaterThanOrEqual(0.14);
    expect(cam.scale).toBeLessThanOrEqual(1.25);
    expect(Number.isFinite(cam.x)).toBe(true);
    expect(Number.isFinite(cam.y)).toBe(true);
  });
});
