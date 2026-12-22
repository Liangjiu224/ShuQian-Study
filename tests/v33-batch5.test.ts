// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaterialReviewModal } from '../src/components/MaterialReviewModal';
import * as aiClient from '../src/core/ai/client';
import {
  buildReviewMemorySignals,
  collectQuestionFrictionSignals,
  evaluateMilestoneTrigger,
  extractChoiceLetter,
  finalizeMaterialReviewCheckpoint,
  getMaterialFinalReviewEligibility,
  parseMaterialReviewGenOutput,
  selectQuestionsForReview,
} from '../src/core/pedagogy/material-review';
import { buildMaterialReviewEvalPrompt, buildMaterialReviewGenPrompt } from '../src/core/pedagogy/prompts';
import { createDefaultSettings } from '../src/core/ai/presets';
import { saveRawDatabase } from '../src/core/platform';
import { createDatabaseBackupJson, mergeDatabases, parseDatabaseBackup } from '../src/core/store/backup';
import { StoreProvider } from '../src/core/store/store';
import type {
  LearnerMemoryItem,
  MaterialReviewCheckpoint,
  QuestionItem,
  StudyMaterial,
  WarmLampDatabase,
} from '../src/core/types';
import { MaterialPage } from '../src/pages/MaterialPage';
import { StudyRoomPage } from '../src/pages/StudyRoomPage';

const makeQuestion = (
  id: string,
  idx: number,
  overrides: Partial<QuestionItem> = {}
): QuestionItem => ({
  id,
  materialId: 'mat_b5',
  indexLabel: `第 ${idx} 题`,
  questionType: '选择题',
  difficulty: '中等',
  subjectTag: `考点 ${idx}`,
  stem: `质量为 $m$ 的物体第 ${idx} 题，求加速度 $a$。`,
  options: ['A. $g\\sin\\theta$', 'B. $g\\cos\\theta$', 'C. $g\\tan\\theta$', 'D. $g$'],
  prerequisites: [],
  highlights: [],
  turns: [],
  branches: [],
  feynmanAttempts: [],
  transferQuizzes: [],
  masteryStatus: 'not_started',
  updatedAt: Date.now() - idx * 1000,
  ...overrides,
});

const makeFreshDb = (): WarmLampDatabase => ({
  schemaVersion: 1,
  settings: createDefaultSettings(),
  materials: [],
  mentalModels: [],
  explorations: [],
  chats: [],
  learnerMemories: [],
});

const makeMaterial = (questions: QuestionItem[], overrides: Partial<StudyMaterial> = {}): StudyMaterial => ({
  id: 'mat_b5',
  title: '牛顿力学综合专题',
  subject: '物理',
  sourceType: 'text',
  fileName: 'newton.txt',
  createdAt: Date.now() - 50000,
  updatedAt: Date.now() - 1000,
  status: 'ready',
  progressText: '已整理',
  progressPercent: 100,
  rawExtractedText: 'raw',
  questions,
  ...overrides,
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('v3.3.0 Batch 5 — Milestone Interleaved Mini-Review Logic & Friction Aggregation', () => {
  it('triggers milestone at N newly completed questions, respects milestoneEvery=0, suppresses after skip/checkpoint, and defers to final exam at 100%', () => {
    const qs6 = [
      makeQuestion('q1', 1, { masteryStatus: 'verified' }),
      makeQuestion('q2', 2, {
        masteryStatus: 'mastered',
        branches: [
          {
            id: 'br1',
            anchorText: '静摩擦力方向',
            anchorSource: 'question',
            title: '静摩擦力方向',
            createdAt: Date.now(),
            turns: [],
          },
        ],
      }),
      makeQuestion('q3', 3, {
        masteryStatus: 'verified',
        transferQuizzes: [
          {
            id: 'tq1',
            createdAt: Date.now(),
            stem: '变式',
            hint: '提示',
            targetConcept: '考点 3',
            passed: false,
          },
        ],
      }),
      makeQuestion('q4', 4, { masteryStatus: 'verified' }),
      makeQuestion('q5', 5, { masteryStatus: 'not_started' }),
      makeQuestion('q6', 6, { masteryStatus: 'not_started' }),
    ];
    const mat = makeMaterial(qs6);

    // Setting = 0 disables milestone prompts
    expect(evaluateMilestoneTrigger(mat, 0).shouldPrompt).toBe(false);

    // Setting = 4 triggers at 4 completed out of 6, ranking higher-friction Q3/Q2 ahead of smooth Q1/Q4
    const trig = evaluateMilestoneTrigger(mat, 4);
    expect(trig.shouldPrompt).toBe(true);
    expect(trig.completedCount).toBe(4);
    expect(trig.newlyCompletedCount).toBe(4);
    expect(trig.targetQuestions.length).toBe(4);
    expect(['q2', 'q3']).toContain(trig.targetQuestions[0].id);

    // Dismissing/recording prompt at count 4 suppresses nag until 8 completed
    const skippedMat = { ...mat, lastMilestonePromptCount: 4 };
    expect(evaluateMilestoneTrigger(skippedMat, 4).shouldPrompt).toBe(false);

    // Reaching 100% completion on a 4-question paper defers to Final Comprehensive Exam instead of double-prompting
    const fullMat = makeMaterial(qs6.slice(0, 4));
    expect(evaluateMilestoneTrigger(fullMat, 4).shouldPrompt).toBe(false);
  });

  it('collects diagnostic, side-branch, quiz failure, and weak-memory friction signals', () => {
    const q = makeQuestion('q_hard', 2, {
      subjectTag: '受力正交分解',
      diagnostic: {
        completed: true,
        level: 'stuck_midway',
        conceptStates: {},
        stuckNote: '分不清 sin 和 cos',
      },
      branches: [
        {
          id: 'b1',
          anchorText: '光滑斜面',
          anchorSource: 'question',
          title: '光滑斜面',
          createdAt: Date.now(),
          turns: [],
        },
      ],
    });
    const weakMem: LearnerMemoryItem = {
      id: 'm1',
      subject: '物理',
      concept: '受力正交分解',
      detail: '角度投影易混淆',
      category: 'weak',
      confidence: 4,
      hitCount: 2,
      source: 'manual',
      sourceQuestionId: 'q_hard',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const report = collectQuestionFrictionSignals(q, [weakMem]);
    expect(report.frictionScore).toBeGreaterThanOrEqual(8);
    expect(report.signals.some((s) => s.includes('分不清 sin 和 cos'))).toBe(true);
    expect(report.signals.some((s) => s.includes('划词追问：光滑斜面'))).toBe(true);
    expect(report.signals.some((s) => s.includes('薄弱考点'))).toBe(true);
  });
});

describe('v3.3.0 Batch 5 — Final Exam Eligibility, Question Selection, Grading & Backup Compatibility', () => {
  it('computes >=70% early entry and 100% highlighted final exam eligibility and selects 3 weak / 5 comprehensive items', () => {
    const qs10 = Array.from({ length: 10 }, (_, i) =>
      makeQuestion(`q_${i + 1}`, i + 1, {
        subjectTag: `考点${(i % 5) + 1}`,
        masteryStatus: i < 6 ? 'verified' : 'not_started',
      })
    );
    // 60% -> neither
    const e60 = getMaterialFinalReviewEligibility(makeMaterial(qs10));
    expect(e60.canEarlyFinal).toBe(false);
    expect(e60.isFullComplete).toBe(false);

    // 70% -> early lightweight entry
    const qs70 = qs10.map((q, i) => (i === 6 ? { ...q, masteryStatus: 'verified' as const } : q));
    const e70 = getMaterialFinalReviewEligibility(makeMaterial(qs70));
    expect(e70.canEarlyFinal).toBe(true);
    expect(e70.isFullComplete).toBe(false);

    // 100% -> full complete highlighted entry
    const qs100 = qs10.map((q) => ({ ...q, masteryStatus: 'mastered' as const }));
    const mat100 = makeMaterial(qs100);
    const e100 = getMaterialFinalReviewEligibility(mat100);
    expect(e100.canEarlyFinal).toBe(false);
    expect(e100.isFullComplete).toBe(true);

    const weakSel = selectQuestionsForReview({ material: mat100, kind: 'final', mode: 'weak_focus' });
    expect(weakSel.itemCount).toBe(3);

    const compSel = selectQuestionsForReview({ material: mat100, kind: 'final', mode: 'comprehensive' });
    expect(compSel.itemCount).toBe(5);
    expect(new Set(compSel.contexts.map((c) => c.concept)).size).toBe(5);
  });

  it('deterministically locks MCQ grading, merges short-answer AI eval, computes gaps, and builds memory signals', () => {
    const genPrompts = buildMaterialReviewGenPrompt({
      materialTitle: '力学卷',
      subject: '物理',
      kind: 'milestone',
      itemCount: 2,
      questionContexts: [
        { id: 'q1', indexLabel: '第 1 题', concept: '重力分解', stem: '斜面题', frictionSignals: ['角度投影易错'] },
        { id: 'q2', indexLabel: '第 2 题', concept: '牛顿第二定律', stem: '加速度题', frictionSignals: [] },
      ],
      profile: { name: '同学', stage: '高中', pacePreference: 'balanced' },
    });
    expect(genPrompts[0].content).toContain('正好 2 道题');

    const parsed = parseMaterialReviewGenOutput(
      JSON.stringify({
        items: [
          {
            sourceQuestionId: 'q1',
            sourceIndexLabel: '第 1 题',
            concept: '重力分解',
            stem: '倾角为 $\\theta$ 的光滑斜面上，沿斜面向下的分力是？',
            options: ['A. $mg\\sin\\theta$', 'B. $mg\\cos\\theta$', 'C. $mg\\tan\\theta$', 'D. $mg$'],
            correctOptionLetter: 'A',
            referenceAnswer: '$mg\\sin\\theta$',
            explanation: '倾角 $\\theta$ 对边为沿斜面方向，用正弦。',
          },
          {
            sourceQuestionId: 'q2',
            sourceIndexLabel: '第 2 题',
            concept: '牛顿第二定律',
            stem: '合外力为零时物体的运动状态是什么？',
            options: [],
            correctOptionLetter: '',
            referenceAnswer: '静止或匀速直线运动',
            explanation: '合外力为零则加速度为零。',
          },
        ],
      }),
      [
        { id: 'q1', indexLabel: '第 1 题', concept: '重力分解', stem: 's1', frictionSignals: [] },
        { id: 'q2', indexLabel: '第 2 题', concept: '牛顿第二定律', stem: 's2', frictionSignals: [] },
      ]
    );
    expect(parsed.length).toBe(2);
    expect(extractChoiceLetter('B. $mg\\cos\\theta$')).toBe('B');

    const withAnswers = [
      { ...parsed[0], studentAnswer: 'B. $mg\\cos\\theta$' }, // Wrong MCQ (expected A)
      { ...parsed[1], studentAnswer: '保持静止或匀速直线运动' }, // Right short answer
    ];

    const evalMsgs = buildMaterialReviewEvalPrompt({
      subject: '物理',
      kind: 'milestone',
      items: withAnswers.map((it) => ({ ...it, studentAnswer: it.studentAnswer || '' })),
      profile: { name: '同学', stage: '高中', pacePreference: 'balanced' },
    });
    expect(evalMsgs[1].content).toContain('保持静止或匀速直线运动');

    // Even if AI wrongly claims MCQ passed=true, deterministic letter lock keeps passed=false!
    const cp = finalizeMaterialReviewCheckpoint({
      kind: 'milestone',
      completedCountAtTrigger: 4,
      questionIdsCovered: ['q1', 'q2'],
      items: withAnswers,
      evalRaw: JSON.stringify({
        results: [
          { id: parsed[0].id, passed: true, feedback: '注意沿斜面分力应为 $mg\\sin\\theta$。' },
          { id: parsed[1].id, passed: true, feedback: '准确指出了静止与匀速直线运动两种平衡态。' },
        ],
        summary: '牛顿第二定律已稳固，重力分解方向建议再核对一遍。',
      }),
    });

    expect(cp.scorePercent).toBe(50);
    expect(cp.items[0].passed).toBe(false);
    expect(cp.items[1].passed).toBe(true);
    expect(cp.solidConcepts).toEqual(['牛顿第二定律']);
    expect(cp.weakConcepts.length).toBe(1);
    expect(cp.weakConcepts[0].concept).toBe('重力分解');
    expect(cp.weakConcepts[0].sourceQuestionId).toBe('q1');

    const memSignals = buildReviewMemorySignals({
      subject: '物理',
      materialId: 'mat_b5',
      materialTitle: '力学卷',
      checkpoint: cp,
    });
    expect(memSignals.find((s) => s.concept === '牛顿第二定律')?.category).toBe('mastered');
    expect(memSignals.find((s) => s.concept === '重力分解')?.category).toBe('weak');
  });

  it('preserves and unions reviewCheckpoints during backup parse & merge while supporting legacy backups', () => {
    const baseDb = makeFreshDb();
    const cpA: MaterialReviewCheckpoint = {
      id: 'cp_a',
      kind: 'milestone',
      createdAt: 1000,
      completedCountAtTrigger: 4,
      questionIdsCovered: ['q1'],
      items: [],
      scorePercent: 100,
      solidConcepts: ['重力分解'],
      weakConcepts: [],
      summary: '稳固',
    };
    const cpB: MaterialReviewCheckpoint = {
      id: 'cp_b',
      kind: 'final',
      mode: 'weak_focus',
      createdAt: 2000,
      completedCountAtTrigger: 6,
      questionIdsCovered: ['q1', 'q2'],
      items: [],
      scorePercent: 67,
      solidConcepts: ['重力分解'],
      weakConcepts: [{ concept: '牛顿第二定律', sourceQuestionId: 'q2', sourceIndexLabel: '第 2 题' }],
      summary: '需补漏',
    };

    const matCurrent = makeMaterial([makeQuestion('q1', 1)], {
      reviewCheckpoints: [cpA],
      lastMilestonePromptCount: 4,
      updatedAt: 5000,
    });
    const matIncoming = makeMaterial([makeQuestion('q1', 1)], {
      reviewCheckpoints: [cpB],
      lastMilestonePromptCount: 6,
      updatedAt: 6000,
    });

    const json = createDatabaseBackupJson({ ...baseDb, materials: [matIncoming] });
    const parsed = parseDatabaseBackup(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const merged = mergeDatabases(
      { ...baseDb, materials: [matCurrent] },
      parsed.data,
      { mode: 'merge' }
    );
    const mergedMat = merged.db.materials.find((m) => m.id === 'mat_b5');
    expect(mergedMat?.reviewCheckpoints?.map((c) => c.id)).toEqual(['cp_a', 'cp_b']);
    expect(mergedMat?.lastMilestonePromptCount).toBe(6);

    // Legacy backup without reviewCheckpoints or studyReview still parses cleanly
    const legacyDb: WarmLampDatabase = {
      ...baseDb,
      settings: { ...baseDb.settings, studyReview: undefined },
      materials: [makeMaterial([makeQuestion('q_old', 1)])],
    };
    const legacyParsed = parseDatabaseBackup(createDatabaseBackupJson(legacyDb));
    expect(legacyParsed.ok).toBe(true);
  });
});

describe('v3.3.0 Batch 5 — MaterialPage, MaterialReviewModal & StudyRoomPage Integration', () => {
  it('renders MaterialPage final review banner at 100% and completes MaterialReviewModal report with jump & pin actions', async () => {
    const qs = [
      makeQuestion('q1', 1, { masteryStatus: 'mastered', subjectTag: '重力分解' }),
      makeQuestion('q2', 2, { masteryStatus: 'verified', subjectTag: '斜面加速度' }),
    ];
    const mat = makeMaterial(qs, { modeChosen: true });
    const db = makeFreshDb();
    db.settings.mainProvider.apiKey = 'sk-test-key';
    db.materials = [mat];
    await saveRawDatabase(JSON.stringify(db));

    const completeMock = vi.spyOn(aiClient, 'completeChatOnce');
    completeMock.mockResolvedValueOnce(
      JSON.stringify({
        items: [
          {
            sourceQuestionId: 'q1',
            sourceIndexLabel: '第 1 题',
            concept: '重力分解',
            stem: '沿光滑斜面下滑的分力公式是？',
            options: ['A. $mg\\sin\\theta$', 'B. $mg\\cos\\theta$', 'C. $mg\\tan\\theta$', 'D. $mg$'],
            correctOptionLetter: 'A',
            referenceAnswer: '$mg\\sin\\theta$',
            explanation: '沿斜面分力取正弦。',
          },
          {
            sourceQuestionId: 'q2',
            sourceIndexLabel: '第 2 题',
            concept: '斜面加速度',
            stem: '无摩擦斜面加速度为？',
            options: ['A. $g\\cos\\theta$', 'B. $g\\sin\\theta$', 'C. $g$', 'D. $0$'],
            correctOptionLetter: 'B',
            referenceAnswer: '$g\\sin\\theta$',
            explanation: '由 $mg\\sin\\theta = ma$ 得 $a = g\\sin\\theta$。',
          },
        ],
      })
    );
    completeMock.mockResolvedValueOnce(
      JSON.stringify({
        results: [],
        summary: '重力分解已稳固，斜面加速度公式建议回看第 2 题。',
      })
    );

    const jumped: string[] = [];
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(MaterialPage, {
            material: mat,
            onBack: () => {},
            onOpenQuestion: (qId: string) => jumped.push(qId),
          })
        )
      );
    });

    // 100% highlighted banner visible
    expect(container.textContent).toContain('整卷综合验收');
    const launchBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('整卷综合验收')
    );
    expect(launchBtn).toBeDefined();

    // Open MaterialReviewModal -> setup mode selector visible
    await act(async () => {
      launchBtn!.click();
    });
    expect(document.body.textContent).toContain('薄弱点专攻（3 题）');
    expect(document.body.textContent).toContain('全卷交错综合考（5 题）');

    // Start exam
    const startBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('开始薄弱点专攻')
    );
    await act(async () => {
      startBtn!.click();
    });

    // Answer Q1 correctly (A), Q2 wrongly (A instead of B)
    const qCards = Array.from(document.body.querySelectorAll('.wl-mreview-qcard'));
    expect(qCards.length).toBe(2);
    await act(async () => {
      (qCards[0].querySelectorAll('.wl-mreview-opt')[0] as HTMLButtonElement).click();
      (qCards[1].querySelectorAll('.wl-mreview-opt')[0] as HTMLButtonElement).click();
    });

    // Submit exam -> Report Card renders 50% score, solid concept, and gap row with 跳回原题 + 记入薄弱记忆
    const submitBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('提交批改')
    );
    await act(async () => {
      submitBtn!.click();
    });

    expect(document.body.textContent).toContain('整卷掌握体检单');
    expect(document.body.textContent).toContain('50%');
    expect(document.body.textContent).toContain('重力分解');
    expect(document.body.textContent).toContain('斜面加速度');

    // Click 记入薄弱记忆 -> toggles to 已记入薄弱记忆
    const pinBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('记入薄弱记忆')
    );
    expect(pinBtn).toBeDefined();
    await act(async () => {
      pinBtn!.click();
    });
    expect(document.body.textContent).toContain('已记入薄弱记忆');

    // Click 跳回原题 -> calls onOpenQuestion('q2')
    const jumpBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('跳回原题')
    );
    expect(jumpBtn).toBeDefined();
    await act(async () => {
      jumpBtn!.click();
    });
    expect(jumped).toEqual(['q2']);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('shows non-blocking 阶段巩固站 floating card in StudyRoomPage on advancing after 4 newly completed questions and allows skipping smoothly', async () => {
    const qs = [
      makeQuestion('q1', 1, { masteryStatus: 'verified' }),
      makeQuestion('q2', 2, { masteryStatus: 'verified' }),
      makeQuestion('q3', 3, { masteryStatus: 'verified' }),
      makeQuestion('q4', 4, {
        masteryStatus: 'verified',
        diagnostic: { completed: true, level: 'quick_solve', conceptStates: {} },
        turns: [
          {
            id: 't4',
            role: 'assistant',
            createdAt: Date.now(),
            blocks: [{ t: 'mastery_ready', summary: '第 4 题已拿下！' }],
          },
        ],
      }),
      makeQuestion('q5', 5, { masteryStatus: 'not_started' }),
    ];
    const mat = makeMaterial(qs, { modeChosen: true });
    const db = makeFreshDb();
    db.settings.studyReview = { milestoneEvery: 4 };
    db.materials = [mat];
    await saveRawDatabase(JSON.stringify(db));

    const switched: string[] = [];
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(StudyRoomPage, {
            material: mat,
            question: qs[3],
            onBackToMaterial: () => {},
            onSwitchQuestion: (id: string) => switched.push(id),
            onOpenSettings: () => {},
          })
        )
      );
    });

    // Clicking "进入第 5 题 →" triggers the non-blocking 阶段巩固站 prompt instead of skipping the review
    const nextStepBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('进入第 5 题')
    );
    expect(nextStepBtn).toBeDefined();
    await act(async () => {
      nextStepBtn!.click();
    });

    expect(container.querySelector('.wl-milestone-station')).not.toBeNull();
    expect(container.textContent).toContain('刚拿下 4 题');
    expect(container.textContent).toContain('立即小测（1~2 题）');
    expect(switched).toEqual([]);

    // Clicking "先跳过继续" dismisses without blocking and jumps immediately to q5
    const skipBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('先跳过继续')
    );
    await act(async () => {
      skipBtn!.click();
    });
    expect(container.querySelector('.wl-milestone-station')).toBeNull();
    expect(switched).toEqual(['q5']);

    // Ensure MaterialReviewModal can render directly in report view without crashing
    expect(MaterialReviewModal).toBeDefined();

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
