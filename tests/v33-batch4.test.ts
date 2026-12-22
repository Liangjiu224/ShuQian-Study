// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { synthesizeLocalAssessment } from '../src/core/ingest/queue';
import { deriveLocalHandoffNote, safeTruncateWithMath } from '../src/core/pedagogy/memory';
import { hasMaterialStartedStudy } from '../src/core/pedagogy/progress';
import { StoreProvider } from '../src/core/store/store';
import type { QuestionItem, StudyMaterial, TeachingTurn } from '../src/core/types';
import { MaterialPage } from '../src/pages/MaterialPage';
import { StudyRoomPage } from '../src/pages/StudyRoomPage';

function makeQuestion(idx: number, overrides: Partial<QuestionItem> = {}): QuestionItem {
  return {
    id: `q_${idx}`,
    materialId: 'mat_b4',
    indexLabel: `第 ${idx} 题`,
    questionType: idx % 2 === 0 ? '解答题' : '选择题',
    difficulty: '中等',
    subjectTag: idx % 2 === 0 ? '牛顿第二定律' : '受力分解',
    stem: `质量为 $m$ 的物块在倾角为 $\\theta$ 的光滑斜面上运动（示例题 ${idx}）`,
    options: idx % 2 === 0 ? [] : ['A. $mg\\sin\\theta$', 'B. $mg\\cos\\theta$'],
    prerequisites: [
      { id: 'p1', name: '三角函数投影', brief: '区分正弦与余弦方向' },
    ],
    highlights: [],
    turns: [],
    branches: [],
    feynmanAttempts: [],
    transferQuizzes: [],
    masteryStatus: 'not_started',
    updatedAt: 1000 + idx,
    ...overrides,
  };
}

function makeMaterial(questions: QuestionItem[], overrides: Partial<StudyMaterial> = {}): StudyMaterial {
  return {
    id: 'mat_b4',
    title: '力学受力分解专题卷',
    subject: '物理',
    sourceType: 'text',
    fileName: 'physics.txt',
    createdAt: 1000,
    updatedAt: 2000,
    status: 'ready',
    progressText: '已整理',
    progressPercent: 100,
    rawExtractedText: 'raw',
    questions,
    ...overrides,
  };
}

describe('v3.3.0 Batch 4.3 — Math-Safe Truncation & Handoff Note', () => {
  it('never slices inside $...$ or $$...$$ formulas and preserves compact formulas intact', () => {
    const input = '先把物块重力沿着光滑斜面正交分解为沿斜面向下的分力 $mg\\sin\\theta$ 再结合质量求加速度';
    const out = safeTruncateWithMath(input, 30);
    // Count unescaped $ delimiters — must be strictly even (never an unclosed formula)
    const dollarCount = (out.match(/\$/g) || []).length;
    expect(dollarCount % 2).toBe(0);
    expect(out).toContain('$mg\\sin\\theta$');
    expect(out.endsWith('…')).toBe(true);

    // Long display formula past maxLen backtracks before `$$`
    const longDisplay = '这里利用定积分计算面积 $$\\int_{0}^{\\pi/2} \\sin^2(x)\\cos^3(x)\\,dx = \\frac{2}{15}$$ 然后代入边界';
    const truncatedLong = safeTruncateWithMath(longDisplay, 22);
    expect((truncatedLong.match(/\$/g) || []).length % 2).toBe(0);
    expect(truncatedLong).toBe('这里利用定积分计算面积…');
  });

  it('heals legacy persisted unclosed math tails cleanly', () => {
    const brokenLegacy = '沿斜面方向合力写成 $mg\\sin\\';
    const healed = safeTruncateWithMath(brokenLegacy, 44);
    expect(healed).toBe('沿斜面方向合力写成…');
    expect(healed).not.toContain('$');
  });

  it('produces intact formulas in deriveLocalHandoffNote summary and nextFocus', () => {
    const turns: TeachingTurn[] = [
      {
        id: 't1',
        role: 'assistant',
        createdAt: 100,
        blocks: [
          {
            t: 'text',
            md: '先把质量为 m 的物块在光滑斜面上的重力正交分解得到分力 $mg\\sin\\theta$ 并验证支持力平衡。',
          },
          {
            t: 'check',
            prompt: '垂直斜面方向平衡后沿斜面向下的加速度为什么等于 $g\\sin\\theta$ 而不是 $g\\cos\\theta$？',
            options: ['A', 'B'],
          },
        ],
      },
    ];
    const note = deriveLocalHandoffNote(turns, '斜面分解');
    expect(note).toBeDefined();
    expect((note!.summary.match(/\$/g) || []).length % 2).toBe(0);
    expect((note!.nextFocus.match(/\$/g) || []).length % 2).toBe(0);
    expect(note!.summary).toContain('$mg\\sin\\theta$');
  });
});

describe('v3.3.0 Batch 4.1 — MaterialPage Slimming, Mode Memory & Quick Jumper', () => {
  it('detects started state from modeChosen, turns, or masteryStatus and synthesizes assessment in 0ms', () => {
    const freshMat = makeMaterial([makeQuestion(1), makeQuestion(2)]);
    expect(hasMaterialStartedStudy(freshMat)).toBe(false);

    expect(hasMaterialStartedStudy({ ...freshMat, modeChosen: true })).toBe(true);
    expect(
      hasMaterialStartedStudy(makeMaterial([makeQuestion(1, { masteryStatus: 'learning' })]))
    ).toBe(true);

    const local = synthesizeLocalAssessment([makeQuestion(1), makeQuestion(2), makeQuestion(3)]);
    expect(local.knowledgeMap[0].name).toBe('受力分解');
    expect(local.knowledgeMap[0].questionCount).toBe(2);
    expect(local.questionTypes).toHaveLength(2);
  });

  it('removes 整卷体检 & search box, switches dual mode entry -> single continue CTA, and opens Quick Jumper', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onOpenQuestion = vi.fn();

    // 1) Unstarted 22-question material -> dual buttons + jumper with internal filter (>20)
    const unstarted22 = makeMaterial(
      Array.from({ length: 22 }, (_, i) =>
        makeQuestion(i + 1, {
          branches:
            i === 0
              ? [{ id: 'b1', anchorText: '光滑', anchorSource: 'question', title: '光滑', createdAt: 1, turns: [] }]
              : [],
        })
      )
    );

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(MaterialPage, {
            material: unstarted22,
            onBack: vi.fn(),
            onOpenQuestion,
          })
        )
      );
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(container.textContent).not.toContain('整卷体检');
    expect(container.querySelector('input[placeholder*="搜索题号"]')).toBeNull();
    expect(container.textContent).toContain('开始学习（AI 引导）');
    expect(container.textContent).toContain('期末速通（解题套路）');

    // Open Quick Question Jumper
    const jumperTrigger = container.querySelector<HTMLButtonElement>('.wl-qjumper-trigger');
    expect(jumperTrigger).not.toBeNull();
    await act(async () => {
      jumperTrigger!.click();
    });
    const popover = container.querySelector('.wl-qjumper-popover');
    expect(popover).not.toBeNull();
    // > 20 questions shows internal compact filter input
    expect(popover!.querySelector('.wl-qjumper-filter-input')).not.toBeNull();
    expect(popover!.querySelectorAll('.wl-qjumper-item')).toHaveLength(22);

    // 2) Started material (autoQuickSolve: true) -> single Continue CTA, NO dual mode buttons
    const startedMat = makeMaterial(
      [
        makeQuestion(1, { masteryStatus: 'mastered' }),
        makeQuestion(2, { masteryStatus: 'learning' }),
      ],
      { autoQuickSolve: true, modeChosen: true }
    );

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(MaterialPage, {
            material: startedMat,
            onBack: vi.fn(),
            onOpenQuestion,
          })
        )
      );
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(container.textContent).not.toContain('开始学习（AI 引导）');
    expect(container.textContent).toContain('继续学习 · 第 2 题（当前：期末速通）');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});

describe('v3.3.0 Batch 4.2 — StudyRoom Prerequisite Removal, 4-Pill Mobile Bar & Non-Blocking Drawers', () => {
  it('removes prerequisite module, renders 4 mobile pills, and toggles non-blocking question/branch drawers', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const q = makeQuestion(1, {
      diagnostic: { completed: true, level: 'guided_probe', conceptStates: {} },
      turns: [
        {
          id: 't_ai',
          role: 'assistant',
          createdAt: 1,
          blocks: [{ t: 'text', md: '沿斜面分力为 $mg\\sin\\theta$。' }],
        },
        { id: 't_u', role: 'user', createdAt: 2, userText: '懂了', blocks: [] },
      ],
      handoffNote: {
        summary: '沿斜面分力为 $mg\\sin\\',
        nextFocus: '继续求加速度',
        updatedAt: 3,
      },
    });
    const mat = makeMaterial([q], { modeChosen: true, autoQuickSolve: false });

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(StudyRoomPage, {
            material: mat,
            question: q,
            onBackToMaterial: vi.fn(),
            onSwitchQuestion: vi.fn(),
            onOpenSettings: vi.fn(),
          })
        )
      );
      await new Promise((r) => setTimeout(r, 40));
    });

    // Prerequisite module removed on both desktop & mobile
    expect(container.textContent).not.toContain('本题前置知识点');

    // 4 mobile top pills: 讲题 | 原题 | 侧栏 (0) | 引导
    const mobileBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('.wl-mobile-pane-btn'));
    expect(mobileBtns).toHaveLength(4);
    expect(mobileBtns[0].textContent).toContain('讲题');
    expect(mobileBtns[1].textContent).toContain('原题');
    expect(mobileBtns[2].textContent).toContain('侧栏');
    expect(mobileBtns[3].textContent).toContain('引导');

    // Open top-down 原题 drawer -> workspace sets data-mobile-drawer="question" while .wl-teach-pane remains mounted
    await act(async () => {
      mobileBtns[1].click();
    });
    const workspace = container.querySelector('.wl-study-workspace');
    expect(workspace?.getAttribute('data-mobile-drawer')).toBe('question');
    expect(container.querySelector('.wl-teach-pane')).not.toBeNull();
    expect(container.querySelector('.wl-mobile-stem-handle-btn')).not.toBeNull();

    // Open bottom-up 侧栏 drawer -> SideBranchDrawer renders grabber + backdrop while .wl-teach-pane remains mounted
    await act(async () => {
      mobileBtns[2].click();
    });
    expect(workspace?.getAttribute('data-mobile-drawer')).toBe('branch');
    expect(container.querySelector('.wl-mobile-sheet-grabber')).not.toBeNull();
    expect(container.querySelector('.wl-mobile-branch-backdrop')).not.toBeNull();
    expect(container.querySelector('.wl-teach-pane')).not.toBeNull();

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
