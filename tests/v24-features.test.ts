import { describe, expect, it } from 'vitest';
import { buildMemoryContextForPrompt } from '../src/core/pedagogy/memory';
import { buildMainTeachingPrompt } from '../src/core/pedagogy/prompts';
import { cleanTextForSpeech } from '../src/core/speech/tts';
import type { LearnerMemoryItem, QuestionItem } from '../src/core/types';

describe('v2.4.0 natural tone, hidden opener & note cleanup', () => {
  it('strips accidental trailing :: after ::color[...] note spans in speech cleaning', () => {
    const raw =
      '这是 ::blue[题干只给一个术语，选项是易混实体]::，记住 ::green[固定三步套路]:: 即可。';
    const cleaned = cleanTextForSpeech(raw);
    expect(cleaned).not.toContain('::');
    expect(cleaned).toContain('题干只给一个术语，选项是易混实体');
    expect(cleaned).toContain('固定三步套路');
  });

  it('keeps pedagogy rules silent & natural without exposing meta-jargon instructions', () => {
    const mems: LearnerMemoryItem[] = [
      {
        id: 'm_io',
        subject: 'Java',
        concept: 'IO 流分类',
        detail: '已分清字节流与字符流',
        category: 'mastered',
        confidence: 3,
        hitCount: 3,
        source: 'auto',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ];
    const memCtx = buildMemoryContextForPrompt(mems, 'Java', true);
    expect(memCtx).not.toContain('第一性原理');
    expect(memCtx).toContain('严禁在回复中说出');

    const q: QuestionItem = {
      id: 'q_java',
      materialId: 'm1',
      indexLabel: '第 1 题',
      questionType: '单选题',
      difficulty: '基础',
      subjectTag: 'Java IO',
      stem: '字节流的抽象基类是哪个？',
      prerequisites: [{ id: 'p_abs', name: '抽象基类', brief: 'InputStream / OutputStream' }],
      diagnostic: {
        completed: true,
        level: 'guided_probe',
        conceptStates: { p_abs: 'fuzzy' },
      },
      highlights: [],
      turns: [
        {
          id: 'tu_open',
          role: 'user',
          createdAt: 1000,
          userText: '请用简明自然的话帮我点清这道题在问什么',
          hidden: true,
          blocks: [],
        },
        {
          id: 'ta_open',
          role: 'assistant',
          createdAt: 1001,
          blocks: [{ t: 'text', md: '这道题问的是字节流最顶层的基类名字。' }],
        },
      ],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'learning',
      updatedAt: 1002,
    };

    const msgs = buildMainTeachingPrompt({
      question: q,
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      userMessage: '选 A',
      memoryContext: memCtx,
    });

    const sys = msgs[0].content as string;
    expect(sys).toContain('口语化又不失官方专业感');
    expect(sys).toContain('严禁在回复中出现「第一性原理」「知识积木」');
    // Hidden opening prompt still remains part of LLM conversation history
    expect(msgs.some((m) => m.role === 'user' && String(m.content).includes('帮我点清这道题'))).toBe(true);
  });
});
