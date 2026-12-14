import { describe, expect, it } from 'vitest';
import { parseTeachingOutput } from '../src/core/ai/jsonl-parser';
import { createDefaultSettings, detectClipboardApiKey, MAIN_API_PRESETS } from '../src/core/ai/presets';
import {
  buildExploreRoadmapGenPrompt,
  buildMainTeachingPrompt,
  buildMaterialIngestPrompt,
  serializeAssistantHistoryTurn,
} from '../src/core/pedagogy/prompts';
import { getAiLanguageDirective, getDict, LANGUAGE_OPTIONS } from '../src/core/i18n/translations';
import { computeLearningPlanLayout } from '../src/components/LearningPlanGraph';
import {
  buildAzureSsml,
  cleanTextForSpeech,
  DEFAULT_AZURE_VOICES,
  DEFAULT_SPEECH_SETTINGS,
  extractTurnSpeechText,
  inferStudyContextLang,
  normalizeSpeechSettings,
  segmentTextByLanguage,
  SPEECH_RATE_OPTIONS,
  splitSpeechPauseChunks,
  splitTextForForeignInline,
} from '../src/core/speech/tts';
import {
  DEFAULT_APPEARANCE,
  FONT_FAMILY_PRESETS,
  FONT_WEIGHT_PRESETS,
  isAppearanceDark,
  mapThemeId,
  normalizeAppearance,
  resolveAppearanceVars,
  THEME_PRESETS,
} from '../src/core/theme/themes';
import { TeachingTurn } from '../src/core/types';

describe('v1.1 pedagogy output & history cleanliness', () => {
  it('serializes assistant turns as valid JSONL without bracket placeholder leaks', () => {
    const turn: TeachingTurn = {
      id: 't1',
      role: 'assistant',
      createdAt: 1,
      blocks: [
        { t: 'focus', quote: '抛出异常使用的关键字' },
        { t: 'text', md: '在方法体内部主动抛出异常对象使用 **throw**。' },
        {
          t: 'view',
          kind: 'draw',
          title: 'throw 与 throws 区别',
          alt: '动作与声明对比',
          svg: '<svg viewBox="0 0 720 280"><rect width="10" height="10"/></svg>',
        },
        { t: 'check', prompt: '方法签名后声明异常应使用哪个关键字？', options: ['throw', 'throws'] },
      ],
    };

    const serialized = serializeAssistantHistoryTurn(turn);
    expect(serialized).not.toContain('[图:');
    expect(serialized).not.toContain('[互动问:');
    expect(serialized).not.toContain('[高亮原题:');

    const lines = serialized.split('\n').filter(Boolean);
    expect(lines).toHaveLength(4);
    for (const line of lines) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
  });

  it('cleans up leaked bracket tags and removes awkward "先确认一下：" prefix', () => {
    const raw = [
      '{"t":"text","md":"对，这个动作对应 **throw**。 [图:throw 示意 - 抛出去] 它是主动抛出异常对象的关键字。 [互动问:你记住了吗？]"}',
      '{"t":"check","prompt":"先确认一下：throw 和 throws 哪个写在方法签名上？","options":["throw","throws"]}',
    ].join('\n');

    const blocks = parseTeachingOutput(raw, false);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].t === 'text' && blocks[0].md).not.toContain('[图:');
    expect(blocks[0].t === 'text' && blocks[0].md).not.toContain('[互动问:');
    expect(blocks[1].t === 'check' && blocks[1].prompt).toBe('throw 和 throws 哪个写在方法签名上？');
  });
});

describe('v1.5 appearance presets (4 Day + 4 Night), custom theme library, transparency & free-API onboarding', () => {
  it('provides 8 unified line-art presets (4 Day + 4 Night), aligns Little Prince at col 4, and defaults to journal', () => {
    const ids = THEME_PRESETS.map((p) => p.id);
    expect(ids).toEqual(['journal', 'saltblue', 'nature', 'prince-day', 'cosmos', 'whale', 'meadow', 'prince-night']);
    expect(THEME_PRESETS.filter((p) => p.mode === 'day')).toHaveLength(4);
    expect(THEME_PRESETS.filter((p) => p.mode === 'night')).toHaveLength(4);

    const defaults = createDefaultSettings().appearance;
    expect(defaults.themeId).toBe('journal');
    expect(defaults.transitionMs).toBe(680);
    expect(defaults.cardEdgeStyle).toBe('soft');
    expect(defaults.bgOpacity).toBe(100);
    expect(defaults.cardAlpha).toBe(50);
    expect(defaults.fontFamily).toBe('wenkai');
    expect(defaults.fontWeight).toBe(600);
    expect(defaults.ambientMotion).toBe(true);
    expect(defaults.uiVersion).toBe(DEFAULT_APPEARANCE.uiVersion);

    const blue = resolveAppearanceVars({
      themeId: 'saltblue',
      patternId: 'theme-art',
      fontScale: 'comfortable',
    });
    expect(blue.paper).toBe('#EAF3FA');
    expect(blue.accent).toBe('#5282B0');
    expect(isAppearanceDark({ themeId: 'journal', patternId: 'theme-art', fontScale: 'comfortable' })).toBe(false);
    expect(isAppearanceDark({ themeId: 'prince-day', patternId: 'theme-art', fontScale: 'comfortable' })).toBe(false);
    expect(isAppearanceDark({ themeId: 'cosmos', patternId: 'theme-art', fontScale: 'comfortable' })).toBe(true);
    expect(isAppearanceDark({ themeId: 'whale', patternId: 'theme-art', fontScale: 'comfortable' })).toBe(true);
    expect(isAppearanceDark({ themeId: 'prince-night', patternId: 'theme-art', fontScale: 'comfortable' })).toBe(true);
    expect(isAppearanceDark({ themeId: 'meadow', patternId: 'theme-art', fontScale: 'comfortable' })).toBe(true);
  });

  it('maps legacy/removed theme IDs (kawaii, firefly, minimal) and preserves saveable custom theme presets', () => {
    expect(mapThemeId('warm-paper')).toBe('journal');
    expect(mapThemeId('cream-blue')).toBe('saltblue');
    expect(mapThemeId('celadon-ink')).toBe('nature');
    expect(mapThemeId('dusk-oat')).toBe('prince-day');
    expect(mapThemeId('kawaii')).toBe('prince-day');
    expect(mapThemeId('firefly')).toBe('meadow');
    expect(mapThemeId('minimal')).toBe('journal');

    expect(normalizeAppearance({ bgOpacity: 150, cardAlpha: 0 }).cardAlpha).toBe(0);
    expect(normalizeAppearance({ bgOpacity: -10, cardAlpha: -5 })).toMatchObject({
      bgOpacity: 0,
      cardAlpha: 0,
    });
    expect(normalizeAppearance({ bgOpacity: 150, cardAlpha: 120 })).toMatchObject({
      bgOpacity: 100,
      cardAlpha: 100,
    });
    expect(normalizeAppearance({ ambientMotion: false }).ambientMotion).toBe(false);

    const normalizedWithPresets = normalizeAppearance({
      themeId: 'custom',
      activeCustomThemeId: 'ct_1',
      savedCustomThemes: [
        {
          id: 'ct_1',
          name: '秋日玫瑰星砂',
          paper: '#F9EFE8',
          sheet: '#FFFBF8',
          accent: '#C4685E',
          bgOpacity: 90,
          cardAlpha: 30,
          createdAt: 1000,
        },
      ],
    });
    expect(normalizedWithPresets.savedCustomThemes).toHaveLength(1);
    expect(normalizedWithPresets.savedCustomThemes?.[0].name).toBe('秋日玫瑰星砂');
    expect(normalizedWithPresets.activeCustomThemeId).toBe('ct_1');

    const clearedActiveWhenBuiltIn = normalizeAppearance({
      themeId: 'meadow',
      activeCustomThemeId: 'ct_1',
      savedCustomThemes: normalizedWithPresets.savedCustomThemes,
    });
    expect(clearedActiveWhenBuiltIn.savedCustomThemes).toHaveLength(1);
    expect(clearedActiveWhenBuiltIn.activeCustomThemeId).toBe('');
  });

  it('prioritizes fastest DeepSeek first and keeps free APIs prominently accessible', () => {
    expect(MAIN_API_PRESETS[0].id).toBe('deepseek');
    expect(MAIN_API_PRESETS[1].id).toBe('zhipu');
    expect(MAIN_API_PRESETS[1].isFree).toBe(true);
    expect(MAIN_API_PRESETS.find((p) => p.id === 'openrouter')?.supportsOAuthPkce).toBe(false);
    expect(createDefaultSettings().mainProvider.presetId).toBe('deepseek');

    expect(detectClipboardApiKey('sk-or-v1-1234567890abcdefghijklmno')).toEqual({
      key: 'sk-or-v1-1234567890abcdefghijklmno',
      hintProvider: 'openrouter',
    });
    expect(detectClipboardApiKey('ms-1234567890abcdefghijklmnop')).toEqual({
      key: 'ms-1234567890abcdefghijklmnop',
      hintProvider: 'modelscope',
    });
    expect(detectClipboardApiKey('0123456789abcdef0123456789abcdef.AbCdEf1234567890')).toEqual({
      key: '0123456789abcdef0123456789abcdef.AbCdEf1234567890',
      hintProvider: 'zhipu',
    });
    expect(detectClipboardApiKey('hello world not a key')).toBeNull();
  });

  it('derives harmonious custom theme variables from user-selected colors', () => {
    const custom = resolveAppearanceVars({
      themeId: 'custom',
      patternId: 'botanical',
      fontScale: 'large',
      customColors: {
        paper: '#EEF3F7',
        sheet: '#FBFCFE',
        accent: '#4F7BA3',
      },
    });
    expect(custom.paper).toBe('#EEF3F7');
    expect(custom.sheet).toBe('#FBFCFE');
    expect(custom.accent).toBe('#4F7BA3');
    expect(custom.accentSoft).toMatch(/^#[0-9a-f]{6}$/i);
    expect(custom.accentHover).toMatch(/^#[0-9a-f]{6}$/i);

    const customFull = resolveAppearanceVars({
      themeId: 'custom',
      patternId: 'theme-art',
      fontScale: 'comfortable',
      customColors: {
        paper: '#1B2230',
        sheet: '#242E42',
        accent: '#E8B86D',
        ink: '#FFF7E8',
        border: '#7C93B8',
      },
    });
    expect(customFull.ink).toBe('#FFF7E8');
    expect(customFull.ruleBold).toBe('#7C93B8');
  });

  it('ships 8 curated fonts (excluding Xiaomi/Honor), 4 font weights, and 5 languages with Chinese default', () => {
    expect(FONT_FAMILY_PRESETS).toHaveLength(8);
    expect(FONT_FAMILY_PRESETS.some((f) => (f.id as string) === 'misans' || (f.id as string) === 'honor-sans')).toBe(false);
    expect(normalizeAppearance({ fontFamily: 'misans' as any }).fontFamily).toBe('wenkai');
    expect(normalizeAppearance({ fontFamily: 'honor-sans' as any }).fontFamily).toBe('wenkai');
    expect(FONT_FAMILY_PRESETS.slice(0, 4).map((f) => f.id)).toEqual([
      'system',
      'wenkai',
      'noto-serif',
      'noto-sans',
    ]);
    expect(FONT_WEIGHT_PRESETS.map((w) => w.weight)).toEqual([300, 400, 500, 600]);
    expect(LANGUAGE_OPTIONS.map((l) => l.id)).toEqual(['zh-CN', 'en', 'ja', 'ko', 'ru']);

    const defaults = createDefaultSettings().appearance;
    expect(defaults.fontFamily).toBe('wenkai');
    expect(defaults.fontWeight).toBe(600);
    expect(defaults.transitionMs).toBe(680);
    expect(defaults.cardEdgeStyle).toBe('soft');
    expect(defaults.cardCornerStyle).toBe('rounded');
    expect(defaults.hideExploreInspirations).toBe(true);
    expect(defaults.bgOpacity).toBe(100);
    expect(defaults.cardAlpha).toBe(50);
    expect(defaults.ambientMotion).toBe(true);
    expect(defaults.fontScale).toBe('compact');
    expect(defaults.language).toBe('zh-CN');

    // UI language selector removed: always pure Simplified Chinese
    expect(getDict('en').navDesk).toBe('书桌');
    expect(getAiLanguageDirective('en')).toBe('');
    expect(normalizeAppearance({ cardCornerStyle: 'sharp', hideExploreInspirations: true })).toMatchObject({
      cardCornerStyle: 'sharp',
      hideExploreInspirations: true,
    });
  });

  it('enforces proactive guidance with clean mastery boundary in teaching prompts', () => {
    const msgs = buildMainTeachingPrompt({
      question: {
        id: 'q1',
        materialId: 'm1',
        indexLabel: '第 1 题',
        stem: '抛出异常使用的关键字是？',
        options: ['A. try', 'B. throw', 'C. catch', 'D. throws'],
        questionType: '单项选择题',
        difficulty: '基础',
        subjectTag: '异常抛出',
        prerequisites: [],
        masteryStatus: 'learning',
        turns: [],
        branches: [],
        highlights: [],
        feynmanAttempts: [],
        transferQuizzes: [],
        updatedAt: 1,
      },
      profile: { name: '同学', stage: '自学/通用', pacePreference: 'gentle' },
      userMessage: 'B. throw',
      language: 'zh-CN',
    });
    expect(msgs[0].content).toContain('主动引导与收口边界');
    expect(msgs[0].content).toContain('绝不冷场悬空');
    expect(msgs[0].content).toContain('不再追加新的 `check` 考题');
    expect(msgs[0].content).not.toContain('完全零基础');
    expect(msgs[0].content).toContain('严禁在 SVG 内使用 data-say');
  });

  it('threads userNote into desk material ingestion and exampleContent into Free Explore roadmap planning', () => {
    const ingestMsgs = buildMaterialIngestPrompt(
      'public class Change { public static void main(String[] args) {} }',
      'Change.java',
      { name: '同学', stage: '自学/通用', pacePreference: 'gentle' },
      '完全看不懂这段 Java 代码，想从基础语法学起并学会自己写'
    );
    expect(ingestMsgs[0].content).toContain('代码实例/案例/讲义按备注定制规划');
    expect(ingestMsgs[1].content).toContain('完全看不懂这段 Java 代码');

    const roadmapMsgs = buildExploreRoadmapGenPrompt({
      topic: {
        id: 'exp_1',
        title: '从零钱兑换代码学 Java',
        domain: 'Java 编程',
        mode: 'example',
        planningPhase: 'active',
        initialGoal: '看懂并亲手写出零钱兑换代码',
        userNote: '零基础，看不懂 Java 语法和动态规划',
        exampleSourceName: 'Change.java',
        exampleContent: 'public class change { int[] dp = new int[amount + 1]; }',
        coPlanTurns: [],
        stages: [],
        conceptNodes: [],
        createdAt: 1,
        updatedAt: 1,
      },
      profile: { name: '同学', stage: '自学/通用', pacePreference: 'gentle' },
      language: 'zh-CN',
    });
    expect(roadmapMsgs[0].content).toContain('以真实实例为锚点逆向拆解路线');
    expect(roadmapMsgs[1].content).toContain('Change.java');
    expect(roadmapMsgs[1].content).toContain('零基础，看不懂 Java 语法和动态规划');
  });

  it('cleans markdown/LaTeX and auto-segments mixed foreign-language text for speech synthesis', () => {
    expect(cleanTextForSpeech('请记住 **throw** 和 `dp[j]`，公式 $a + b$')).toBe('请记住 throw 和 dp j ，公式 a + b');

    const jaMixed = segmentTextByLanguage('例句：「私は学生です」意思是我是学生。', 'auto');
    expect(jaMixed.some((s) => s.lang === 'ja-JP' && s.text.includes('私は学生です'))).toBe(true);
    expect(jaMixed.some((s) => s.lang === 'zh-CN' && s.text.includes('意思是我是学生'))).toBe(true);

    const enMixed = segmentTextByLanguage('先记住短语 Present Perfect 的用法。', 'auto');
    expect(enMixed.some((s) => s.lang === 'en-US' && s.text.includes('Present Perfect'))).toBe(true);
    expect(enMixed.some((s) => s.lang === 'zh-CN')).toBe(true);

    const lockedJa = segmentTextByLanguage('私は学生です', 'ja-JP');
    expect(lockedJa).toEqual([{ text: '私は学生です', lang: 'ja-JP' }]);

    const spoken = extractTurnSpeechText([
      { t: 'text', md: '先看 **重点**。' },
      { t: 'check', prompt: '这一步懂了吗？', options: ['懂了', '再讲一遍'] },
    ]);
    expect(spoken).toContain('先看 重点');
    expect(spoken).toContain('这一步懂了吗');
    expect(normalizeSpeechSettings({ rate: 0.7, langMode: 'ja-JP' })).toMatchObject({
      provider: 'local-neural',
      rate: 0.7,
      langMode: 'ja-JP',
      enableDiskCache: true,
    });
    expect(normalizeSpeechSettings({ provider: 'openai-tts' } as never)).toMatchObject({
      provider: 'cloud-tts',
      cloudProtocol: 'openai',
    });
  });

  it('disambiguates Japanese Kanji from Chinese Hanzi using study context & inline furigana and builds multi-voice Azure SSML', () => {
    expect(inferStudyContextLang('日语基础语法：从零构建句子骨架', '外语习得')).toBe('ja-JP');
    expect(inferStudyContextLang('English Present Perfect', '英语')).toBe('en-US');
    expect(inferStudyContextLang('Java 零钱兑换动态规划', '编程')).toBeUndefined();

    // Furigana extraction: reads Kanji as Japanese with kanaReading and does NOT duplicate the furigana
    const withFurigana = segmentTextByLanguage('「先生（せんせい）」的意思是老师。', 'auto', 'ja-JP');
    expect(withFurigana.some((s) => s.lang === 'ja-JP' && s.text.includes('先生') && s.kanaReading === 'せんせい')).toBe(true);
    expect(withFurigana.some((s) => s.lang === 'zh-CN' && s.text.includes('的意思是老师'))).toBe(true);
    expect(withFurigana.filter((s) => s.text.includes('せんせい')).length).toBe(0);

    // Context-aware corner-quoted pure-Kanji routing in Japanese study rooms while preserving Chinese glosses
    const ctxJa = segmentTextByLanguage('例句：「先生」和「学生」，意思是“我是学生”。', 'auto', 'ja-JP');
    expect(ctxJa.some((s) => s.lang === 'ja-JP' && s.text === '先生' && s.kanaReading === 'せんせい')).toBe(true);
    expect(ctxJa.some((s) => s.lang === 'ja-JP' && s.text === '学生' && s.kanaReading === 'がくせい')).toBe(true);
    expect(ctxJa.some((s) => s.lang === 'zh-CN' && s.text.includes('我是学生'))).toBe(true);

    // Multi-voice Azure SSML generation with 0.7x shadowing rate
    const ssml = buildAzureSsml(
      [
        { text: '先记住', lang: 'zh-CN' },
        { text: '私は学生です', lang: 'ja-JP' },
      ],
      0.7,
      DEFAULT_AZURE_VOICES
    );
    expect(ssml).toContain('name="zh-CN-XiaoxiaoNeural"');
    expect(ssml).toContain('name="ja-JP-NanamiNeural"');
    expect(ssml).toContain('rate="-30%"');
  });

  it('supports v2.2 defaults (0.55x-1.0x speeds, default 0.7x, inline speaker off by default, pause markers, accurate Japanese gloss bounds), and DAG layout', () => {
    expect(DEFAULT_SPEECH_SETTINGS.rate).toBe(0.7);
    expect(DEFAULT_SPEECH_SETTINGS.volume).toBe(0.9);
    expect(DEFAULT_SPEECH_SETTINGS.furiganaPosition).toBe('inline');
    expect(DEFAULT_SPEECH_SETTINGS.showInlineSpeakButtons).toBe(false);
    expect(SPEECH_RATE_OPTIONS.map((o) => o.value)).toEqual([0.55, 0.6, 0.7, 0.85, 1]);
    expect(normalizeSpeechSettings({ rate: 0.55, volume: 0.65, furiganaPosition: 'over', showInlineSpeakButtons: true })).toMatchObject({
      rate: 0.55,
      volume: 0.65,
      furiganaPosition: 'over',
      showInlineSpeakButtons: true,
    });
    // Legacy faster rates (1.15 / 1.3) clamp smoothly to 1.0x
    expect(normalizeSpeechSettings({ rate: 1.3 as never }).rate).toBe(1);

    // Pause-symbol chunking & Azure SSML breaks for `あ・い・う・え・お`
    const pauseChunks = splitSpeechPauseChunks('あ・い・う・え・お');
    expect(pauseChunks).toHaveLength(5);
    expect(pauseChunks[0]).toEqual({ text: 'あ', pauseAfterMs: 380 });
    expect(pauseChunks[4]).toEqual({ text: 'お', pauseAfterMs: 0 });
    const pausedSsml = buildAzureSsml([{ text: 'あ・い・う', lang: 'ja-JP' }], 0.7, DEFAULT_AZURE_VOICES);
    expect(pausedSsml).toContain('あ<break time="380ms"/>い<break time="380ms"/>う');

    // Multi-color student note markup strips cleanly before speech synthesis
    expect(cleanTextForSpeech('记住 ==核心词==，!!别写错!!，::green[口诀在这]，::blue[条件拆解]')).toBe(
      '记住 核心词，别写错，口诀在这，条件拆解'
    );

    // Image 6 regression: `「きって（切手／邮票）」` MUST place speaker right after `きって` and NEVER read `（切手／邮票）`!
    const glossCase = splitTextForForeignInline('「きって（切手／邮票）」共 3 拍', 'ja-JP');
    const glossForeign = glossCase.filter((c) => c.kind === 'foreign');
    expect(glossForeign).toHaveLength(1);
    expect(glossForeign[0].speakText).toBe('きって');
    expect(glossForeign[0].speakKana).toBe('きって');
    expect(glossCase.some((c) => c.kind === 'plain' && c.text.includes('（切手／邮票）'))).toBe(true);

    // Image 5 regression: `中即あ・い・う・え・お五个基本音` keeps pause dots inside spoken chunk
    const vowelCase = splitTextForForeignInline('中即あ・い・う・え・お五个基本音', 'ja-JP');
    const vowelForeign = vowelCase.filter((c) => c.kind === 'foreign');
    expect(vowelForeign).toHaveLength(1);
    expect(vowelForeign[0].speakText).toBe('あ・い・う・え・お');

    // Inline Japanese furigana & pure-Japanese speakable runs (Chinese prose stays plain!)
    const chunks = splitTextForForeignInline(
      '看一句最典型的：私（わたし）は田中（たなか）さんが好（す）きです。这里 は 把「わたし」立为话题。',
      'ja-JP'
    );
    const foreignChunks = chunks.filter((c) => c.kind === 'foreign');
    expect(foreignChunks.length).toBeGreaterThanOrEqual(3);
    expect(foreignChunks[0].speakText).toBe('私は田中さんが好きです');
    expect(foreignChunks[0].speakKana).toBe('わたしはたなかさんがすきです');
    expect(foreignChunks[0].parts.some((p) => p.base === '私' && p.ruby === 'わたし')).toBe(true);
    expect(foreignChunks[0].parts.some((p) => p.base === '田中' && p.ruby === 'たなか')).toBe(true);
    expect(foreignChunks[0].parts.some((p) => p.base === '好' && p.ruby === 'す')).toBe(true);
    expect(foreignChunks.some((c) => c.speakText === 'は')).toBe(true);
    // Chinese prose stays strictly plain
    expect(chunks.some((c) => c.kind === 'plain' && c.text.includes('看一句最典型的'))).toBe(true);
    expect(chunks.some((c) => c.kind === 'plain' && c.text.includes('立为话题'))).toBe(true);

    // Interactive branching/converging DAG learning plan layout
    const dag = computeLearningPlanLayout({
      id: 'exp_dag',
      title: 'Godot GDScript 入门',
      domain: '游戏开发',
      mode: 'roadmap',
      planningPhase: 'active',
      initialGoal: '在 Godot 上写 GDScript 制作小游戏',
      coPlanTurns: [],
      conceptNodes: [],
      stages: [
        {
          id: 's1',
          title: '阶段一：骨架',
          goal: '建立基础',
          lessons: [
            { id: 'l1', title: '节点与脚本', brief: '谁有行为', status: 'completed', dependsOn: [], turns: [], branches: [] },
            { id: 'l2', title: '变量与类型', brief: '存数据', status: 'learning', dependsOn: ['l1'], turns: [], branches: [] },
          ],
        },
        {
          id: 's2',
          title: '阶段二：并行分支',
          goal: '并行展开',
          lessons: [
            { id: 'l3', title: '条件 if/else', brief: '分支控制', status: 'not_started', dependsOn: ['l2'], turns: [], branches: [] },
            { id: 'l4', title: '函数与信号', brief: '节点通信', status: 'not_started', dependsOn: ['l2'], turns: [], branches: [] },
          ],
        },
        {
          id: 's3',
          title: '阶段三：实战汇合',
          goal: '做出可玩原型',
          lessons: [
            { id: 'l5', title: '组装第一个能玩的东西', brief: '综合实践', status: 'not_started', dependsOn: ['l3', 'l4'], turns: [], branches: [] },
          ],
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    });
    expect(dag.nodes).toHaveLength(5);
    expect(dag.edges).toHaveLength(5);
    const byId = new Map(dag.nodes.map((n) => [n.id, n]));
    expect(byId.get('l1')?.rank).toBe(0);
    expect(byId.get('l2')?.rank).toBe(1);
    expect(byId.get('l3')?.rank).toBe(2);
    expect(byId.get('l4')?.rank).toBe(2);
    expect(byId.get('l5')?.rank).toBe(3);
  });
});
