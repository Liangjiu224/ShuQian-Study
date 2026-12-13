import { describe, expect, it } from 'vitest';
import { parseTeachingOutput } from '../src/core/ai/jsonl-parser';
import { createDefaultSettings } from '../src/core/ai/presets';
import {
  buildMemoryContextForPrompt,
  extractLocalMemorySignals,
  upsertLearnerMemories,
} from '../src/core/pedagogy/memory';
import { buildMainTeachingPrompt } from '../src/core/pedagogy/prompts';
import { hasSpeakableForeignText, normalizeSpeechSettings } from '../src/core/speech/tts';
import { applyAppearanceToDocument, DEFAULT_APPEARANCE, normalizeAppearance } from '../src/core/theme/themes';
import type { LearnerMemoryItem, QuestionItem } from '../src/core/types';

describe('v2.3.0 fixes & features', () => {
  it('repairs unescaped LaTeX backslashes in JSONL and never leaks {"t":"text","md": protocol shells', () => {
    const rawUnescaped =
      '{"t":"text","md":"这道题给的是一个三项相减的式子：$\\log_2 5 \\times \\log_5 4 - (100)^{\\frac{1}{2}\\lg 9} - 3^{\\log_3 2}$。"}';
    const blocks1 = parseTeachingOutput(rawUnescaped, false);
    expect(blocks1).toHaveLength(1);
    expect(blocks1[0].t).toBe('text');
    if (blocks1[0].t === 'text') {
      expect(blocks1[0].md).not.toContain('{"t":"text"');
      expect(blocks1[0].md).toContain('\\log_2 5');
      expect(blocks1[0].md).toContain('\\times');
      expect(blocks1[0].md).toContain('\\frac{1}{2}');
    }

    const rawTruncated = '{"t":"text","md":"第一项可以用换底公式 \\log_2 5 \\times \\log_5 4';
    const blocks2 = parseTeachingOutput(rawTruncated, false);
    expect(blocks2).toHaveLength(1);
    if (blocks2[0].t === 'text') {
      expect(blocks2[0].md).not.toContain('{"t":"text"');
      expect(blocks2[0].md).toContain('换底公式');
    }

    // Preserves LaTeX `\neq` while converting accidental literal `\n1.` into real newline
    const rawNewline = '{"t":"text","md":"要点如下：\\\\n1. 先看 $a \\\\neq 0$\\\\n2. 再化简"}';
    const blocks3 = parseTeachingOutput(rawNewline, false);
    expect(blocks3).toHaveLength(1);
    if (blocks3[0].t === 'text') {
      expect(blocks3[0].md).toContain('\n1. 先看 $a \\neq 0$\n2. 再化简');
    }
  });

  it('shows speak button strictly for non-Chinese foreign text and defaults furigana to inline parens', () => {
    expect(DEFAULT_APPEARANCE.textContrast).toBe('standard');
    expect(createDefaultSettings().speech?.furiganaPosition).toBe('inline');
    expect(normalizeSpeechSettings().furiganaPosition).toBe('inline');
    expect(normalizeSpeechSettings({ furiganaPosition: 'under' }).furiganaPosition).toBe('under');
    expect(normalizeSpeechSettings({ furiganaPosition: 'over' }).furiganaPosition).toBe('over');

    // Pure Chinese & numbers should NOT trigger foreign speak button
    expect(hasSpeakableForeignText('判断准确，这是一类动词的词尾变化')).toBe(false);
    expect(hasSpeakableForeignText('已知底数与真数，求对数乘积 123')).toBe(false);
    // Single letter A / B should not falsely trigger English TTS
    expect(hasSpeakableForeignText('A')).toBe(false);

    // Foreign scripts MUST trigger speak button
    expect(hasSpeakableForeignText('あ')).toBe(true);
    expect(hasSpeakableForeignText('先生')).toBe(false); // pure un-annotated Hanzi/Kanji falls back to DOM ruby attr
    expect(hasSpeakableForeignText('読む')).toBe(true);
    expect(hasSpeakableForeignText('読みます')).toBe(true);
    expect(hasSpeakableForeignText('誰が来ましたか')).toBe(true);
    expect(hasSpeakableForeignText('Hello world')).toBe(true);
    expect(hasSpeakableForeignText('안녕하세요')).toBe(true);
    expect(hasSpeakableForeignText('Привет')).toBe(true);
  });

  it('supports Proposal B first-principles probing & ShuQian learner memory lifecycle', () => {
    let mems: LearnerMemoryItem[] = [];
    mems = upsertLearnerMemories(mems, [
      {
        subject: '数学',
        concept: '常用对数 lg',
        detail: '已能识别 lg 默认以 10 为底',
        category: 'weak',
        confidence: 2,
        source: 'auto',
      },
    ]);
    expect(mems).toHaveLength(1);
    expect(mems[0].category).toBe('weak');

    // Deduplicate & automatically promote weak -> mastered when mastered in practice
    mems = upsertLearnerMemories(
      mems,
      extractLocalMemorySignals({
        subject: '数学',
        conceptNames: ['常用对数 lg', '换底公式'],
        outcome: 'mastered',
        detail: '完成对数练习后熟练掌握',
      })
    );
    expect(mems).toHaveLength(2);
    const lgItem = mems.find((m) => m.concept === '常用对数 lg');
    expect(lgItem?.category).toBe('mastered');
    expect(lgItem?.hitCount).toBe(2);

    const ctx = buildMemoryContextForPrompt(mems, '数学', true);
    expect(ctx).toContain('常用对数 lg');
    expect(ctx).toContain('跳过');
    expect(ctx).toContain('巩固手感');
    expect(buildMemoryContextForPrompt(mems, '数学', false)).toBe('');

    const sampleQ: QuestionItem = {
      id: 'q_fp',
      materialId: 'm1',
      indexLabel: '第 1 题',
      questionType: '计算题',
      difficulty: '基础',
      subjectTag: '对数综合',
      stem: '计算 $\\log_2 5 \\times \\log_5 4 - 3^{\\log_3 2}$',
      prerequisites: [{ id: 'p1', name: '换底公式', brief: '换底约分' }],
      diagnostic: {
        completed: true,
        level: 'guided_probe',
        conceptStates: { p1: 'fuzzy' },
      },
      highlights: [],
      turns: [],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'learning',
      updatedAt: Date.now(),
    };
    const promptMsgs = buildMainTeachingPrompt({
      question: sampleQ,
      profile: { name: '同学', stage: '高中', pacePreference: 'gentle' },
      userMessage: '请带我看懂这道题',
      memoryContext: ctx,
    });
    expect(promptMsgs[0].content).toContain('由浅入深 · 隐形阶梯引导');
    expect(promptMsgs[0].content).toContain('严禁在回复中出现「第一性原理」');
    expect(promptMsgs[0].content).toContain('常用对数 lg');
  });

  it('normalizes textContrast options cleanly', () => {
    expect(normalizeAppearance({ textContrast: 'high' }).textContrast).toBe('high');
    expect(normalizeAppearance({ textContrast: 'ultra' }).textContrast).toBe('ultra');
    expect(normalizeAppearance({ textContrast: 'soft' }).textContrast).toBe('soft');
    // Calling applyAppearanceToDocument in Node (typeof document === undefined) must safely no-op
    expect(() => applyAppearanceToDocument({ themeId: 'journal', patternId: 'theme-art', fontScale: 'comfortable', textContrast: 'ultra' })).not.toThrow();
  });
});
