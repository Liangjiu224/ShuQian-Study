import { describe, expect, it } from 'vitest';
import { FREE_QUICKSTART_OPTIONS } from '../src/components/ApiQuickStartCard';
import { advanceReviewSchedule, createInitialReviewSchedule, isDueForReview } from '../src/core/pedagogy/mastery';
import { buildMemoryContextWithRecall, formatMemoryRecallSummary } from '../src/core/pedagogy/memory';
import type { LearnerMemoryItem } from '../src/core/types';

describe('v3.2.0 Batch 2 — visible memory recall, 30s onboarding & spaced-review reminder', () => {
  const sampleMemories: LearnerMemoryItem[] = [
    {
      id: 'm1',
      subject: '物理',
      concept: '牛顿第二定律',
      detail: '能直接列 F=ma 方程并约掉质量',
      category: 'mastered',
      confidence: 5,
      hitCount: 4,
      source: 'auto',
      createdAt: 1,
      updatedAt: 10,
    },
    {
      id: 'm2',
      subject: '物理',
      concept: '正交分解三角函数',
      detail: '容易把 sinθ 与 cosθ 方向弄反',
      category: 'weak',
      confidence: 2,
      hitCount: 2,
      source: 'auto',
      createdAt: 2,
      updatedAt: 20,
    },
    {
      id: 'm3',
      subject: '英语',
      concept: '虚拟语气倒装',
      detail: '条件句省略 if 时的语序',
      category: 'weak',
      confidence: 2,
      hitCount: 1,
      source: 'auto',
      createdAt: 3,
      updatedAt: 30,
    },
    {
      id: 'm4',
      subject: '通用',
      concept: '先看生活例子再读公式',
      detail: '偏好从生活直觉切入再抽象符号',
      category: 'habit',
      confidence: 4,
      hitCount: 3,
      source: 'manual',
      createdAt: 4,
      updatedAt: 40,
    },
  ];

  it('builds visible memory recall summary matching relevant domain items + habits without leaking unrelated subjects', () => {
    const res = buildMemoryContextWithRecall(sampleMemories, '物理 斜面受力 牛顿第二定律', true);
    expect(res.context).toContain('牛顿第二定律');
    expect(res.recall).toBeDefined();
    expect(res.recall?.count).toBe(3); // 2 physics + 1 habit (excludes unrelated English item)
    expect(res.recall?.label).toBe('已结合 3 条记忆 · 跳过「牛顿第二定律」基础推导');
    expect(res.recall?.concepts.map((c) => c.concept)).not.toContain('虚拟语气倒装');
  });

  it('falls back to habit memories when query has no subject match, and returns empty when disabled', () => {
    const habitOnly = buildMemoryContextWithRecall(sampleMemories, '聊聊今天的天气', true);
    expect(habitOnly.recall?.count).toBe(1);
    expect(habitOnly.recall?.label).toContain('先看生活例子再读公式');

    const disabled = buildMemoryContextWithRecall(sampleMemories, '物理', false);
    expect(disabled.context).toBe('');
    expect(disabled.recall).toBeUndefined();
  });

  it('formats weak-focused recall summary cleanly when no mastered item matched', () => {
    const summary = formatMemoryRecallSummary([sampleMemories[1]]);
    expect(summary?.label).toBe('已结合 1 条记忆 · 重点留意「正交分解三角函数」');
  });

  it('provides 4 zero-barrier free/local onboarding presets including Zhipu glm-4-flash and local Ollama', () => {
    const ids = FREE_QUICKSTART_OPTIONS.map((o) => o.id);
    expect(ids).toEqual(['zhipu', 'modelscope', 'siliconflow', 'ollama']);
    const zhipu = FREE_QUICKSTART_OPTIONS.find((o) => o.id === 'zhipu')!;
    expect(zhipu.model).toBe('glm-4-flash');
    expect(zhipu.needsKey).toBe(true);
    const ollama = FREE_QUICKSTART_OPTIONS.find((o) => o.id === 'ollama')!;
    expect(ollama.needsKey).toBe(false);
    expect(ollama.baseUrl).toContain('127.0.0.1:11434');
  });

  it('detects due mental models and clears due state after spaced-review check-in', () => {
    const past = Date.now() - 48 * 3600 * 1000;
    const dueSchedule = createInitialReviewSchedule(past);
    expect(isDueForReview(dueSchedule)).toBe(true);

    const updated = advanceReviewSchedule(dueSchedule, 'good');
    expect(isDueForReview(updated)).toBe(false);
    expect(updated.reviewCount).toBe(1);
  });
});
