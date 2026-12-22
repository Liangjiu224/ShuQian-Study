import { describe, expect, it } from 'vitest';
import { extractJsonObject, parseTeachingOutput } from '../src/core/ai/jsonl-parser';
import { isStepVisible } from '../src/core/ai/svg-sanitizer';
import {
  advanceReviewSchedule, createInitialReviewSchedule, formatRelativeReview, isDueForReview,
} from '../src/core/pedagogy/mastery';

describe('parseTeachingOutput', () => {
  const focus = { t: 'focus', quote: '速度不变' };
  const text = { t: 'text', md: '先看 **速度**。' };
  const check = { t: 'check', prompt: '哪个量没变？', options: ['速度', '时间'] };
  const jsonl = [focus, text, check].map(block => JSON.stringify(block)).join('\r\n');

  it('按原顺序保留 JSONL 中不同类型的块和选项', () => {
    expect(parseTeachingOutput(jsonl)).toEqual([focus, text, check]);
  });

  it.each(['jsonl', 'json', ''])('容忍 %s 代码围栏', language => {
    expect(parseTeachingOutput(['```' + language, jsonl, '```'].join('\n'))).toEqual([focus, text, check]);
  });

  it('滤除推理中的伪教学块和流式未闭合的推理', () => {
    const thought = '<think>\n{"t":"text","md":"内部草稿"}\n</think>';
    expect(parseTeachingOutput(thought + '\n' + jsonl)).toEqual([focus, text, check]);
    expect(parseTeachingOutput(jsonl + '\n<think>还在思考', true)).toEqual([focus, text, check]);
    expect(parseTeachingOutput('<think>还在思考', true)).toEqual([]);
  });

  it('保留前面的完整块，并在 md 的结束引号到达前解码可见文本', () => {
    const partial = '{"t":"text","md":"正在讲...\\n先看\\"速度\\"的变化';
    expect(parseTeachingOutput(JSON.stringify(focus) + '\n' + partial, true)).toEqual([
      focus, { t: 'text', md: '正在讲...\n先看"速度"的变化' },
    ]);
  });

  it('流式片段恰好停在转义引号后时，应保留这个引号', () => {
    const partial = '{"t":"text","md":"读作\\"速度\\"';
    expect(parseTeachingOutput(partial, true)).toEqual([{ t: 'text', md: '读作"速度"' }]);
  });

  it('将纯 Markdown 保留为一个文本块，包括段落间的空行', () => {
    const md = '先读题。\n\n- **找条件**\n- 画出 $v$';
    expect(parseTeachingOutput(md)).toEqual([{ t: 'text', md }]);
  });

  it('解析相邻的多行 JSON，并忽略字符串内的大括号及转义引号', () => {
    const formula = {
      t: 'view', kind: 'formula', tex: '\\frac{a}{b}',
      parts: [{ sym: 'a', means: '含 "}" 的符号说明' }], read: 'a 除以 b',
    };
    const raw = [formula, check].map(block => JSON.stringify(block, null, 2)).join('\n');
    expect(parseTeachingOutput(raw)).toEqual([formula, check]);
  });
});

describe('extractJsonObject', () => {
  const assessment = { concepts: [{ name: '斜率', examples: ['{x}', '含 "引号"'] }], complete: true };
  it('从推理段后的 JSON 围栏提取嵌套对象', () => {
    const raw = ['<think>{"complete":false}</think>', '```json', JSON.stringify(assessment, null, 2), '```'].join('\n');
    expect(extractJsonObject<typeof assessment>(raw)).toEqual(assessment);
  });

  it('允许对象前后带有说明文字', () => {
    expect(extractJsonObject('整理如下：\n' + JSON.stringify(assessment) + '\n以上。')).toEqual(assessment);
  });

  it('没有可提取的对象时报告错误', () => {
    expect(() => extractJsonObject('<think>{}</think>还没有结果')).toThrow(/JSON/);
  });
});

describe('isStepVisible', () => {
  it.each([
    { spec: '2', visible: [false, true, true] },
    { spec: '2-3', visible: [false, true, true, false] },
    // A single number is a starting step, including inside a comma-separated list.
    { spec: '1,4', visible: [true, true, true, true, true] },
    { spec: '1-1, 4', visible: [true, false, false, true, true] },
  ])('根据 $spec 控制逐步显示', ({ spec, visible }) => {
    expect(visible.map((_, index) => isStepVisible(spec, index + 1))).toEqual(visible);
  });

  it.each([null, '', '  '])('没有步号时始终可见（%s）', spec => {
    expect(isStepVisible(spec, 1)).toBe(true);
  });
});

const day = 86_400_000;
const now = Date.UTC(2026, 0, 15, 12);

describe('复习计划', () => {
  it('新计划从一天后开始', () => {
    expect(createInitialReviewSchedule(now)).toEqual({
      nextReviewAt: now + day, lastReviewedAt: now, intervalDays: 1, easeFactor: 2.3, reviewCount: 0,
    });
  });

  it.each([
    { quality: 'good' as const, intervals: [2, 5, 12, 28], factors: [2.3, 2.3, 2.3, 2.3] },
    { quality: 'easy' as const, intervals: [3, 7, 21, 63], factors: [2.45, 2.6, 2.75, 2.8] },
  ])('$quality 连续复习时按曲线更新间隔、系数与到期时间', ({ quality, intervals, factors }) => {
    let schedule = createInitialReviewSchedule(now);
    intervals.forEach((intervalDays, index) => {
      const reviewedAt = schedule.nextReviewAt + 1000;
      schedule = advanceReviewSchedule(schedule, quality, reviewedAt);
      expect(schedule).toEqual({
        intervalDays, easeFactor: factors[index], reviewCount: index + 1,
        lastReviewedAt: reviewedAt, nextReviewAt: reviewedAt + intervalDays * day,
      });
    });
  });

  it('hard 将较长的间隔重置为一天，反复选择时系数最低为 1.5', () => {
    const initial = createInitialReviewSchedule(now);
    const previous = Object.freeze({ ...initial, intervalDays: 7, easeFactor: 2.6, reviewCount: 2 });
    let schedule = advanceReviewSchedule(previous, 'hard', now);
    expect(schedule).toEqual({ ...initial, reviewCount: 3, easeFactor: 2.35 });
    for (let i = 0; i < 6; i++) schedule = advanceReviewSchedule(schedule, 'hard', schedule.nextReviewAt);
    expect(schedule.intervalDays).toBe(1);
    expect(schedule.easeFactor).toBe(1.5);
  });

  it('新卡片点 hard 时保持 reviewCount 为 0', () => {
    const newHard = advanceReviewSchedule(undefined, 'hard', now);
    expect(newHard).toEqual({
      nextReviewAt: now + day,
      intervalDays: 1,
      easeFactor: 2.05,
      reviewCount: 0,
      lastReviewedAt: now,
    });
  });

  it('支持尚未创建复习计划时直接评分', () => {
    expect(advanceReviewSchedule(undefined, 'easy', now)).toEqual({
      lastReviewedAt: now, nextReviewAt: now + 3 * day, intervalDays: 3, easeFactor: 2.45, reviewCount: 1,
    });
  });
});

describe('到期判定与相对时间', () => {
  const localBase = new Date(2026, 0, 15, 12, 0, 0).getTime();
  const schedule = createInitialReviewSchedule(localBase);
  it('未安排复习时返回对应提示', () => {
    expect(isDueForReview(undefined, localBase)).toBe(false);
    expect(formatRelativeReview(undefined, localBase)).toBe('尚未安排复习');
  });

  it.each([
    { deltaDays: -3, hour: 12, due: false, label: '3 天后温习' },
    { deltaDays: -2, hour: 12, due: false, label: '2 天后温习' },
    { deltaDays: -1, hour: 23, due: false, label: '明天温习' },
    { deltaDays: 0, hour: 0, due: true, label: '今天该温习啦' },
    { deltaDays: 0, hour: 23, due: true, label: '今天该温习啦' },
    { deltaDays: 1, hour: 12, due: true, label: '今天该温习啦' },
  ])('按本地自然日偏差 $deltaDays 天（$hour 时）显示「$label」', ({ deltaDays, hour, due, label }) => {
    const at = new Date(2026, 0, 16 + deltaDays, hour, 5, 0).getTime();
    expect(isDueForReview(schedule, at)).toBe(due);
    expect(formatRelativeReview(schedule, at)).toBe(label);
  });
});
