import { describe, expect, it } from 'vitest';
import { extractTrailingPlainTextCheck, parseTeachingOutput } from '../src/core/ai/jsonl-parser';
import { createDefaultSettings, MAIN_API_PRESETS } from '../src/core/ai/presets';
import {
  buildExploreConceptPrompt,
  buildExploreLessonTeachPrompt,
  buildMainTeachingPrompt,
} from '../src/core/pedagogy/prompts';
import {
  resolveEffectiveTeachingDepth,
  shouldScrollToBottomOnEntry,
  sortTasksByPinnedAndRecent,
} from '../src/core/pedagogy/scroll-policy';
import {
  buildGeminiTtsFallbackPrompt,
  extractGeminiInteractionsAudio,
} from '../src/core/speech/tts';
import type { ExplorationTopic, QuestionItem, RoadmapLesson, RoadmapStage } from '../src/core/types';

describe('ShuQian v2.8.0 — A2/B2/C-Smart/D1/E1, Gemini TTS, GLM Check Recovery & Desktop Defaults', () => {
  it('B2: determines smart entry scroll target (completed -> top review, unfinished -> bottom options)', () => {
    expect(shouldScrollToBottomOnEntry({ completed: false, turns: [] })).toBe(false);
    expect(
      shouldScrollToBottomOnEntry({
        completed: true,
        turns: [
          {
            id: 't1',
            role: 'assistant',
            createdAt: 1,
            blocks: [{ t: 'text', md: '讲解已完成' }],
          },
        ],
      })
    ).toBe(false);

    expect(
      shouldScrollToBottomOnEntry({
        completed: false,
        turns: [
          {
            id: 't1',
            role: 'assistant',
            createdAt: 1,
            blocks: [
              { t: 'text', md: '你来看看哪个对？' },
              { t: 'check', prompt: '选择一项', options: ['A. 一', 'B. 二'] },
            ],
          },
        ],
      })
    ).toBe(true);

    expect(
      shouldScrollToBottomOnEntry({
        completed: false,
        turns: [
          {
            id: 't2',
            role: 'assistant',
            createdAt: 2,
            blocks: [{ t: 'mastery_ready', summary: '已经掌握本节' }],
          },
        ],
      })
    ).toBe(false);
  });

  it('C-Smart: routes StudyRoom to compact efficiency and Explore to deep popular-science by default', () => {
    expect(resolveEffectiveTeachingDepth(undefined, 'study')).toBe('compact');
    expect(resolveEffectiveTeachingDepth('auto', 'study')).toBe('compact');
    expect(resolveEffectiveTeachingDepth('auto', 'explore')).toBe('deep');
    expect(resolveEffectiveTeachingDepth('auto', 'explore', 'compact')).toBe('compact');
    expect(resolveEffectiveTeachingDepth('compact', 'explore', 'deep')).toBe('deep');
    expect(resolveEffectiveTeachingDepth('deep', 'study')).toBe('deep');
    expect(resolveEffectiveTeachingDepth('compact', 'explore')).toBe('compact');

    const lesson: RoadmapLesson = {
      id: 'l1',
      title: '心理学起源',
      brief: '理解学科脉络',
      status: 'learning',
      turns: [],
      branches: [],
    };
    const stage: RoadmapStage = { id: 's1', title: '起点', goal: '科普', lessons: [lesson] };
    const topic: ExplorationTopic = {
      id: 'ex_1',
      title: '心理学漫游',
      domain: '心理学',
      mode: 'concept',
      planningPhase: 'active',
      initialGoal: '了解心理学',
      coPlanTurns: [],
      stages: [stage],
      conceptNodes: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const deepLessonPrompt = buildExploreLessonTeachPrompt({
      topic,
      stage,
      lesson,
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      userMessage: '开始这一节',
      teachingDepth: 'deep',
    })[0].content;
    expect(deepLessonPrompt).toContain('深度科普漫游');
    expect(deepLessonPrompt).toContain('4~6 个');

    const deepConceptPrompt = buildExploreConceptPrompt({
      topic,
      node: {
        id: 'n1',
        title: '心理学',
        prompt: '什么是心理学',
        turns: [],
        branches: [],
        createdAt: 1,
        extensions: [],
      },
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      userMessage: '我想弄懂心理学',
      teachingDepth: 'deep',
    })[0].content;
    expect(deepConceptPrompt).toContain('4~6 个写实口语化');

    const q: QuestionItem = {
      id: 'q1',
      materialId: 'm1',
      indexLabel: '第 1 题',
      questionType: '解答题',
      difficulty: '基础',
      subjectTag: '对数',
      stem: '计算 log_2 8',
      prerequisites: [],
      highlights: [],
      turns: [],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'learning',
      updatedAt: 1,
    };
    const studyPrompt = buildMainTeachingPrompt({
      question: q,
      profile: { name: '同学', stage: '高中', pacePreference: 'gentle' },
      userMessage: '开始讲题',
      teachingDepth: 'compact',
    })[0].content;
    expect(studyPrompt).toContain('必须先把这一小步的完整因果或做法讲清楚');
    expect(studyPrompt).not.toContain('深度科普漫游 + 顺势一问模式');
  });

  it('Gemini Cloud TTS: extracts audio from Interactions API and guards fallback prompt against text 400', () => {
    const prompt = buildGeminiTtsFallbackPrompt('先生');
    expect(prompt).toContain('Output audio only');
    expect(prompt).toContain('先生');

    const extracted = extractGeminiInteractionsAudio({
      steps: [
        { type: 'model_thought', content: [] },
        {
          type: 'model_output',
          content: [
            { type: 'text', text: '' },
            { type: 'audio', data: 'UklGRg==', mime_type: 'audio/wav' },
          ],
        },
      ],
    });
    expect(extracted).toEqual({ data: 'UklGRg==', mimeType: 'audio/wav' });
    expect(extractGeminiInteractionsAudio({ outputs: [{ type: 'audio', data: 'AAAA', mimeType: 'audio/L16' }] })).toEqual({
      data: 'AAAA',
      mimeType: 'audio/L16',
    });
  });

  it('GLM Check Recovery: converts plain-text inline & multiline A/B/C/D options into clickable CheckBlock', () => {
    const glmInlineSample = [
      '心理学是研究人类心理活动及其规律的科学。它来源于希腊语「psyche」。',
      '现在，我想请你回答一个问题来检查一下你的理解。以下是一些选项，请选择最符合你的理解的一个：',
      'A. 心理学是研究动物行为的科学。 B. 心理学是研究人类心理活动及其规律的科学。 C. 心理学是研究物理现象的科学。 D. 心理学是研究数学问题的科学。',
      '请选择一个选项。',
    ].join('\n\n');

    const blocks = parseTeachingOutput(glmInlineSample, false);
    const check = blocks.find((b) => b.t === 'check');
    expect(check).toBeDefined();
    if (check && check.t === 'check') {
      expect(check.options).toHaveLength(4);
      expect(check.options[0]).toBe('A. 心理学是研究动物行为的科学。');
      expect(check.options[1]).toBe('B. 心理学是研究人类心理活动及其规律的科学。');
      expect(check.options[3]).toBe('D. 心理学是研究数学问题的科学。');
      expect(check.prompt).toContain('回答一个问题来检查一下你的理解');
    }

    const multiLineSample = [
      '我们来看看 throw 和 throws 的差别。',
      '哪一个写在方法内部直接抛出实例？\nA. throws\nB. throw\nC. catch',
    ].join('\n\n');
    const recovered = extractTrailingPlainTextCheck(multiLineSample);
    expect(recovered).not.toBeNull();
    expect(recovered?.some((b) => b.t === 'check')).toBe(true);
  });

  it('prioritizes DeepSeek first and aligns desktop fresh-install defaults to clean4a journal settings', () => {
    expect(MAIN_API_PRESETS[0].id).toBe('deepseek');
    expect(MAIN_API_PRESETS[0].badge).toContain('首选推荐');

    const desktop = createDefaultSettings(false);
    expect(desktop.mainProvider.presetId).toBe('deepseek');
    expect(desktop.teachingDepth).toBe('auto');
    expect(desktop.appearance.uiLayoutStyle).toBe('clean4a');
    expect(desktop.appearance.themeId).toBe('journal');
    expect(desktop.appearance.fontFamily).toBe('wenkai');
    expect(desktop.appearance.fontScale).toBe('compact');
    expect(desktop.appearance.fontWeight).toBe(600);
    expect(desktop.appearance.textContrast).toBe('standard');
    expect(desktop.appearance.cardCornerStyle).toBe('rounded');
    expect(desktop.appearance.cardEdgeStyle).toBe('soft');
    expect(desktop.appearance.contentWidth).toBe('wide');
    expect(desktop.appearance.bgOpacity).toBe(100);
    expect(desktop.appearance.cardAlpha).toBe(50);
    expect(desktop.appearance.transitionMs).toBe(680);
    expect(desktop.appearance.ambientMotion).toBe(true);
    expect(desktop.appearance.hideExploreInspirations).toBe(true);
  });

  it('sorts pinned tasks first and orders recent tasks descending by updatedAt', () => {
    const items = [
      { id: 'old', updatedAt: 100 },
      { id: 'pinned_older', updatedAt: 50, pinned: true, pinnedAt: 500 },
      { id: 'newest', updatedAt: 900 },
      { id: 'pinned_newer', updatedAt: 200, pinned: true, pinnedAt: 800 },
    ];
    expect(sortTasksByPinnedAndRecent(items).map((x) => x.id)).toEqual([
      'pinned_newer',
      'pinned_older',
      'newest',
      'old',
    ]);
  });
});
