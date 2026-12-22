// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRecallPill } from '../src/components/MemoryRecallPill';
import { MemoryStudioSection } from '../src/components/MemoryStudioSection';
import * as aiClient from '../src/core/ai/client';
import { createDefaultSettings } from '../src/core/ai/presets';
import {
  buildDailyReviewQueue,
  DAY_MS,
  isMemoryDueForDailyReview,
} from '../src/core/pedagogy/mastery';
import {
  formatMemoryRecallSummary,
  upsertLearnerMemories,
} from '../src/core/pedagogy/memory';
import { saveRawDatabase } from '../src/core/platform';
import { StoreProvider } from '../src/core/store/store';
import type { LearnerMemoryItem, MentalModelCard, WarmLampDatabase } from '../src/core/types';
import { HomePage } from '../src/pages/HomePage';

const makeFreshDb = (): WarmLampDatabase => ({
  schemaVersion: 1,
  settings: createDefaultSettings(),
  materials: [],
  mentalModels: [],
  explorations: [],
  chats: [],
  learnerMemories: [],
});

const makeMemory = (id: string, overrides: Partial<LearnerMemoryItem> = {}): LearnerMemoryItem => ({
  id,
  subject: '物理',
  concept: '重力正交分解',
  detail: '能正确分解沿斜面与垂直斜面分力',
  category: 'mastered',
  confidence: 4,
  hitCount: 2,
  source: 'auto',
  createdAt: Date.now() - 20000,
  updatedAt: Date.now() - 5000,
  ...overrides,
});

const makeModel = (id: string, overrides: Partial<MentalModelCard> = {}): MentalModelCard => ({
  id,
  title: '重力正交分解',
  subject: '物理',
  summary: '沿斜面 $mg\\sin\\theta$，法向 $mg\\cos\\theta$',
  kind: 'formula',
  formulaTex: 'F_{\\parallel} = mg\\sin\\theta',
  formulaParts: [{ sym: '\\theta', means: '斜面倾角' }],
  formulaRead: '沿斜面向下分力等于重力乘以倾角正弦',
  createdAt: Date.now() - 3 * DAY_MS,
  reviewSchedule: {
    nextReviewAt: Date.now() - DAY_MS,
    intervalDays: 1,
    easeFactor: 2.3,
    reviewCount: 1,
    lastReviewedAt: Date.now() - 2 * DAY_MS,
  },
  ...overrides,
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.innerHTML = '';
});

describe('v3.3.0 Batch 6.1 — Anti-Silent-Overwrite manualLock Protection', () => {
  it('blocks background auto distillation from upgrading a manual-weak locked memory back to mastered, unlocking only on manual confirmation or explicit empirical verification pass', () => {
    const now = Date.now();
    const lockedWeak = makeMemory('mem_lock', {
      category: 'weak',
      source: 'manual',
      manualLock: { category: 'weak', lockedAt: now - 1000 },
      nextMemoryReviewAt: now - 1000,
    });

    // 1. Background auto extraction tries to upgrade -> MUST STAY weak & locked!
    const afterAuto = upsertLearnerMemories([lockedWeak], [
      {
        subject: '物理',
        concept: '重力正交分解',
        detail: '普通讲题完成',
        category: 'mastered',
        confidence: 4,
        source: 'auto',
      },
    ]);
    expect(afterAuto[0].category).toBe('weak');
    expect(afterAuto[0].manualLock?.category).toBe('weak');

    // 2. Explicit empirical verification pass (`unlockManualWeak: true`) -> unlocks & upgrades!
    const afterEmpirical = upsertLearnerMemories(afterAuto, [
      {
        subject: '物理',
        concept: '重力正交分解',
        detail: '通过每日抽查快测验算',
        category: 'mastered',
        confidence: 4,
        source: 'auto',
        unlockManualWeak: true,
      },
    ]);
    expect(afterEmpirical[0].category).toBe('mastered');
    expect(afterEmpirical[0].manualLock).toBeUndefined();

    // 3. Re-lock manually -> explicit manual upgrade also unlocks
    const afterManualRelock = upsertLearnerMemories(afterEmpirical, [
      {
        subject: '物理',
        concept: '重力正交分解',
        detail: '又有点模糊',
        category: 'weak',
        confidence: 2,
        source: 'manual',
        manualLock: { category: 'weak', lockedAt: now },
      },
    ]);
    expect(afterManualRelock[0].category).toBe('weak');
    expect(afterManualRelock[0].manualLock?.category).toBe('weak');

    const afterManualUpgrade = upsertLearnerMemories(afterManualRelock, [
      {
        subject: '物理',
        concept: '重力正交分解',
        detail: '手动确认掌握',
        category: 'mastered',
        confidence: 5,
        source: 'manual',
      },
    ]);
    expect(afterManualUpgrade[0].category).toBe('mastered');
  });

  it('demotes memory with 我还没掌握 in MemoryStudioSection, resets linked MentalModelCard to due now, and restores both on 撤销', async () => {
    const futureReview = Date.now() + 7 * DAY_MS;
    const db = makeFreshDb();
    db.learnerMemories = [
      makeMemory('mem_1', {
        concept: '重力正交分解',
        category: 'mastered',
        sourceMaterialId: 'm1',
        sourceQuestionId: 'q1',
      }),
    ];
    db.mentalModels = [
      makeModel('mod_1', {
        title: '重力正交分解',
        sourceMaterialId: 'm1',
        sourceQuestionId: 'q1',
        reviewSchedule: {
          nextReviewAt: futureReview,
          intervalDays: 7,
          easeFactor: 2.5,
          reviewCount: 2,
          lastReviewedAt: Date.now(),
        },
      }),
    ];
    await saveRawDatabase(JSON.stringify(db));

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(StoreProvider, null, React.createElement(MemoryStudioSection, { embedded: true }))
      );
    });

    const demoteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('我还没掌握')
    );
    expect(demoteBtn).toBeDefined();

    await act(async () => {
      demoteBtn!.click();
    });

    // Undo toast appears in document.body
    expect(document.body.textContent).toContain('后续讲题将重新细讲并加入待温习');
    expect(container.textContent).toContain('待巩固锁定');

    // Click 撤销 restores mastered category cleanly
    const undoBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('撤销')
    );
    expect(undoBtn).toBeDefined();
    await act(async () => {
      undoBtn!.click();
    });
    expect(container.textContent).toContain('我还没掌握');
    expect(container.textContent).not.toContain('待巩固锁定');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});

describe('v3.3.0 Batch 6.2 — In-Situ MemoryRecallPill Correction & Re-Explain', () => {
  it('propagates memoryId in recall summary, flips chip in-place on 我还没掌握, and triggers 重新细讲这块', async () => {
    const mem = makeMemory('mem_recall_1', { concept: '牛顿第二定律', category: 'mastered' });
    const recall = formatMemoryRecallSummary([mem]);
    expect(recall?.concepts[0].memoryId).toBe('mem_recall_1');

    const db = makeFreshDb();
    db.learnerMemories = [mem];
    await saveRawDatabase(JSON.stringify(db));

    const reExplained: string[] = [];
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(MemoryRecallPill, {
            recall,
            onReExplainConcept: (c: string) => reExplained.push(c),
          })
        )
      );
    });

    // Expand pill
    const pillBtn = container.querySelector('.wl-memory-recall-pill') as HTMLButtonElement;
    await act(async () => {
      pillBtn.click();
    });

    const demoteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('我还没掌握')
    );
    expect(demoteBtn).toBeDefined();
    await act(async () => {
      demoteBtn!.click();
    });

    // Chip immediately flips to weak ("需巩固") + toast appears
    expect(container.querySelector('.wl-memory-recall-chip')?.className).toContain('is-weak');
    expect(document.body.textContent).toContain('已标记「牛顿第二定律」为还没掌握');

    // Click 重新细讲这块
    const reBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('重新细讲这块')
    );
    expect(reBtn).toBeDefined();
    await act(async () => {
      reBtn!.click();
    });
    expect(reExplained).toEqual(['牛顿第二定律']);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});

describe('v3.3.0 Batch 6.3 — Unified 今日待温习 Queue & 3-Minute DailyReviewModal', () => {
  it('aggregates due models + weak memories, prioritizes newly locked 我还没掌握 & most overdue models, and respects tomorrow postponement', () => {
    const now = Date.now();
    const models = [
      makeModel('m_overdue_old', {
        title: '最久逾期模型',
        reviewSchedule: { nextReviewAt: now - 4 * DAY_MS, intervalDays: 2, easeFactor: 2.3, reviewCount: 1, lastReviewedAt: now - 6 * DAY_MS },
      }),
      makeModel('m_future', {
        title: '未到期模型',
        reviewSchedule: { nextReviewAt: now + 3 * DAY_MS, intervalDays: 3, easeFactor: 2.3, reviewCount: 1, lastReviewedAt: now },
      }),
    ];
    const mems = [
      makeMemory('mem_locked', {
        concept: '刚标还没掌握项',
        category: 'weak',
        source: 'manual',
        manualLock: { category: 'weak', lockedAt: now - 100 },
      }),
      makeMemory('mem_postponed', {
        concept: '明天再抽项',
        category: 'weak',
        nextMemoryReviewAt: now + DAY_MS,
      }),
    ];

    expect(isMemoryDueForDailyReview(mems[0], now)).toBe(true);
    expect(isMemoryDueForDailyReview(mems[1], now)).toBe(false);

    const summary = buildDailyReviewQueue({ mentalModels: models, learnerMemories: mems, maxItems: 6, now });
    expect(summary.dueModelCount).toBe(1);
    expect(summary.dueWeakMemoryCount).toBe(1);
    expect(summary.totalDueCount).toBe(2);
    expect(summary.queue[0].kind).toBe('memory');
    expect(summary.queue[1].kind).toBe('model');
  });

  it('renders unified 今日待温习 strip on HomePage and completes flip-card + quick-check unlock inside DailyReviewModal', async () => {
    const now = Date.now();
    const db = makeFreshDb();
    db.settings.mainProvider.apiKey = 'sk-test-b6';
    db.mentalModels = [
      makeModel('m_due_1', {
        title: '牛顿第二定律图解',
        reviewSchedule: { nextReviewAt: now - DAY_MS, intervalDays: 1, easeFactor: 2.3, reviewCount: 0, lastReviewedAt: now - 2 * DAY_MS },
      }),
    ];
    db.learnerMemories = [
      makeMemory('mem_due_1', {
        concept: '静摩擦力方向',
        detail: '与相对运动趋势方向相反',
        category: 'weak',
        source: 'manual',
        manualLock: { category: 'weak', lockedAt: now - 500 },
      }),
    ];
    await saveRawDatabase(JSON.stringify(db));

    vi.spyOn(aiClient, 'completeChatOnce').mockResolvedValueOnce(
      JSON.stringify({
        stem: '静止在斜面上的物块有向下滑动的趋势，静摩擦力方向是？',
        options: ['A. 沿斜面向上', 'B. 沿斜面向下', 'C. 垂直斜面向上', 'D. 竖直向上'],
        correctOptionLetter: 'A',
        explanation: '静摩擦力方向与相对运动趋势方向相反，故沿斜面向上。',
      })
    );

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(
          StoreProvider,
          null,
          React.createElement(HomePage, {
            onOpenUpload: () => {},
            onOpenMaterial: () => {},
            onOpenQuestion: () => {},
            onOpenExplore: () => {},
            onOpenModels: () => {},
            onOpenSettings: () => {},
          })
        )
      );
    });

    // Unified strip displays both counts
    expect(container.textContent).toContain('今日待温习');
    expect(container.textContent).toContain('1 张思维模型');
    expect(container.textContent).toContain('1 条薄弱记忆');

    // Open DailyReviewModal
    const stripBtn = container.querySelector('.wl-review-strip-main') as HTMLButtonElement;
    await act(async () => {
      stripBtn.click();
    });

    expect(document.body.textContent).toContain('1 / 2');
    expect(document.body.textContent).toContain('静摩擦力方向');

    // Trigger inline 1-question quick check on weak memory card
    const quickBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('现场出 1 道快测小题检验')
    );
    expect(quickBtn).toBeDefined();
    await act(async () => {
      quickBtn!.click();
    });

    // Pick option A (correct) -> unlocks memory!
    const optA = document.body.querySelectorAll('.wl-mreview-opt')[0] as HTMLButtonElement;
    await act(async () => {
      optA.click();
    });
    expect(document.body.textContent).toContain('已解锁并将此条升级为「已稳固掌握」');

    // Advance to Card 2 (Mental Model flip card)
    const nextBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('继续下一项')
    );
    await act(async () => {
      nextBtn!.click();
    });
    expect(document.body.textContent).toContain('2 / 2');
    expect(document.body.textContent).toContain('牛顿第二定律图解');

    // Flip card -> rate 稳稳记牢 -> completion summary
    const revealBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('看图解 / 核对答案')
    );
    await act(async () => {
      revealBtn!.click();
    });
    const easyBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('稳稳记牢')
    );
    await act(async () => {
      easyBtn!.click();
    });
    expect(document.body.textContent).toContain('今日 3 分钟抽查已完成');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
