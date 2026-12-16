import { describe, expect, it } from 'vitest';
import { clampCropBox, computePixelCropRect } from '../src/components/QuestionCropModal';
import {
  buildPrintableWeaknessHtml,
  collectWeaknessBundle,
  exportWeaknessHandoutMarkdown,
  filterWeaknessBundle,
} from '../src/core/pedagogy/weakness';
import { createDefaultSettings } from '../src/core/ai/presets';
import type { WarmLampDatabase } from '../src/core/types';

describe('v3.2.0 Batch 3 — single-question crop geometry & cross-material weakness handout', () => {
  it('clamps normalized crop boxes safely inside [0, 1] and computes integer pixel rectangles', () => {
    expect(clampCropBox({ x: -0.2, y: 0.9, w: 0.5, h: 0.4 })).toEqual({
      x: 0,
      y: 0.6,
      w: 0.5,
      h: 0.4,
    });
    expect(clampCropBox({ x: 0.2, y: 0.2, w: 0.01, h: 0.01 })).toEqual({
      x: 0.2,
      y: 0.2,
      w: 0.08,
      h: 0.08,
    });
    expect(computePixelCropRect({ x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, 2000, 1000)).toEqual({
      sx: 200,
      sy: 200,
      sw: 1000,
      sh: 250,
    });
  });

  const makeMockDb = (): WarmLampDatabase => ({
    schemaVersion: 1,
    settings: createDefaultSettings(),
    explorations: [],
    chats: [],
    learnerMemories: [
      {
        id: 'wm1',
        subject: '物理',
        concept: '斜面 sin/cos 分解混淆',
        detail: '总是把平行斜面分力写成 cosθ',
        category: 'weak',
        confidence: 2,
        hitCount: 3,
        source: 'auto',
        createdAt: 1,
        updatedAt: 100,
      },
      {
        id: 'mm1',
        subject: '数学',
        concept: '配方法',
        detail: '已能独立配成顶点式',
        category: 'mastered',
        confidence: 5,
        hitCount: 4,
        source: 'auto',
        createdAt: 2,
        updatedAt: 100,
      },
    ],
    mentalModels: [
      {
        id: 'model_phys',
        title: '光滑斜面受力分解模型',
        subject: '物理',
        summary: '沿斜面建系拆出 mg·sinθ',
        kind: 'formula',
        formulaTex: 'a = g\\sin\\theta',
        formulaRead: '加速度只与倾角有关',
        sourceMaterialId: 'mat1',
        sourceQuestionId: 'q1',
        createdAt: 10,
        reviewSchedule: { nextReviewAt: 1, intervalDays: 1, easeFactor: 2.3, reviewCount: 0, lastReviewedAt: 1 },
      },
    ],
    materials: [
      {
        id: 'mat1',
        title: '力学单元测试卷',
        subject: '物理',
        sourceType: 'text',
        fileName: 'phys.txt',
        createdAt: 1,
        updatedAt: 10,
        status: 'ready',
        progressPercent: 100,
        progressText: '就绪',
        rawExtractedText: 'test',
        questions: [
          {
            id: 'q1',
            materialId: 'mat1',
            indexLabel: '第 1 题',
            questionType: '计算题',
            difficulty: '中等',
            subjectTag: '斜面受力',
            stem: '木块沿倾角 30° 光滑斜面下滑，求加速度。',
            prerequisites: [{ id: 'p1', name: '力的正交分解', brief: '拆成两垂直分力' }],
            hiddenScaffold: {
              keyInsight: '约掉质量 m，得 a = g sinθ',
              stepsOutline: ['画重力', '沿斜面分解'],
              commonTraps: ['把 sin30° 错写成 cos30°'],
              referenceAnswer: '5 m/s²',
            },
            diagnostic: { completed: true, level: 'concept_fuzzy', conceptStates: { p1: 'fuzzy' } },
            highlights: [],
            turns: [],
            branches: [],
            feynmanAttempts: [],
            transferQuizzes: [],
            updatedAt: 10,
            masteryStatus: 'learning',
          },
          {
            id: 'q2',
            materialId: 'mat1',
            indexLabel: '第 2 题',
            questionType: '选择题',
            difficulty: '基础',
            subjectTag: '牛顿第一定律',
            stem: '惯性大小的量度是？',
            prerequisites: [],
            highlights: [],
            turns: [],
            branches: [],
            feynmanAttempts: [],
            transferQuizzes: [],
            updatedAt: 9,
            masteryStatus: 'mastered',
          },
        ],
      },
      {
        id: 'mat2',
        title: '高数极限练习',
        subject: '数学',
        sourceType: 'text',
        fileName: 'math.txt',
        createdAt: 2,
        updatedAt: 20,
        status: 'ready',
        progressPercent: 100,
        progressText: '就绪',
        rawExtractedText: 'test',
        questions: [
          {
            id: 'q3',
            materialId: 'mat2',
            indexLabel: '第 1 题',
            questionType: '计算题',
            difficulty: '中等',
            subjectTag: '洛必达法则',
            stem: '求 lim(x->0) sin(x)/x',
            prerequisites: [],
            highlights: [],
            turns: [],
            branches: [],
            feynmanAttempts: [],
            transferQuizzes: [],
            updatedAt: 8,
            masteryStatus: 'not_started',
          },
        ],
      },
    ],
  });

  it('aggregates unmastered/fuzzy questions across materials, links models, and filters cleanly', () => {
    const bundle = collectWeaknessBundle(makeMockDb());
    expect(bundle.items.map((i) => i.question.id)).toEqual(['q1', 'q3']); // skips mastered q2
    expect(bundle.items[0].reasonLabel).toBe('诊断模糊');
    expect(bundle.items[0].fuzzyConcepts).toEqual(['力的正交分解']);
    expect(bundle.items[0].linkedModels.map((m) => m.id)).toEqual(['model_phys']);
    expect(bundle.weakMemories).toHaveLength(1);

    const urgentOnly = filterWeaknessBundle(bundle, { urgentOnly: true });
    expect(urgentOnly.items.map((i) => i.question.id)).toEqual(['q1']);

    const mathOnly = filterWeaknessBundle(bundle, { subject: '数学' });
    expect(mathOnly.items.map((i) => i.question.id)).toEqual(['q3']);
  });

  it('exports structured Markdown and A4 printable HTML handouts with escaped content', () => {
    const bundle = collectWeaknessBundle(makeMockDb());
    const md = exportWeaknessHandoutMarkdown(bundle, { subject: '物理' });
    expect(md).toContain('# 物理 · 舒芊考前错题与薄弱项讲义');
    expect(md).toContain('斜面 sin/cos 分解混淆');
    expect(md).toContain('把 sin30° 错写成 cos30°');
    expect(md).toContain('光滑斜面受力分解模型');
    expect(md).not.toContain('洛必达法则');

    const html = buildPrintableWeaknessHtml(bundle, { subject: '物理' });
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('@page { size: A4;');
    expect(html).toContain('光滑斜面受力分解模型');
  });
});
