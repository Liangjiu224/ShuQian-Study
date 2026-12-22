import { describe, expect, it, vi } from 'vitest';
import {
  parseTeachingOutput,
  sanitizeNoteHighlightMarkers,
  stripCheckSpoilerFormatting,
} from '../src/core/ai/jsonl-parser';
import { extractMaterialContent } from '../src/core/ingest/extractor';
import { completeChatOnce, streamChatCompletion, testProviderConnection } from '../src/core/ai/client';
import {
  normalizeBareCssVarsAndTags,
  repairSvgColorsAndRects,
} from '../src/core/ai/svg-sanitizer';
import {
  createDefaultSettings,
  detectClipboardApiKey,
  MAIN_API_PRESETS,
  VISION_API_PRESETS,
} from '../src/core/ai/presets';
import {
  buildExploreConceptPrompt,
  buildExploreFeynmanEvalPrompt,
  buildExploreTransferQuizGenPrompt,
  buildMainTeachingPrompt,
  buildPersonaDirective,
  serializeAssistantHistoryTurn,
} from '../src/core/pedagogy/prompts';
import {
  deriveLocalHandoffNote,
  extractLocalMemorySignals,
  sanitizeMemoryText,
  upsertLearnerMemories,
} from '../src/core/pedagogy/memory';
import { computeLearningPlanLayout } from '../src/components/LearningPlanGraph';
import { snapDockWidth } from '../src/components/SideBranchDrawer';
import {
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  switchUiLayoutAppearance,
} from '../src/core/theme/themes';
import { ExplorationTopic, LearnerMemoryItem, QuestionItem, TeachingTurn } from '../src/core/types';

describe('v2.5.0 features — DeepTutor D1-D6, Multi-select, DAG Horizontal, Memory Curator & Multi-file', () => {
  it('D1: strips spoiler highlighting inside check prompt & options while preserving math & furigana', () => {
    const cleaned = stripCheckSpoilerFormatting('==关键词== !!结论!! **重要** ::green[口诀]:: 与 $x^2$ [読む](よ)');
    expect(cleaned).toBe('关键词 结论 重要 口诀 与 $x^2$ [読む](よ)');

    const jsonl =
      '{"t":"check","prompt":"下面哪个属于 ::red[异常对象]:: 关键字？","multi":true,"options":["A. ==try==","B. **throw**","C. $O(n)$ [読む](よ)"]}';
    const blocks = parseTeachingOutput(jsonl, false);
    expect(blocks).toHaveLength(1);
    const blk = blocks[0];
    expect(blk.t).toBe('check');
    if (blk.t === 'check') {
      expect(blk.multi).toBe(true);
      expect(blk.prompt).toBe('下面哪个属于 异常对象 关键字？');
      expect(blk.options).toEqual(['A. try', 'B. throw', 'C. $O(n)$ [読む](よ)']);
    }
  });

  it('D6: provides live incremental check preview while streaming partial check JSONL', () => {
    const partial =
      '{"t":"text","md":"先看整体思路。"}\n{"t":"check","prompt":"你最想先探讨哪几个方向？","multi":true,"options":["A. 语法骨架","B. 实例手推"';
    const blocks = parseTeachingOutput(partial, true);
    expect(blocks.some((b) => b.t === 'text')).toBe(true);
    const check = blocks.find((b) => b.t === 'check');
    expect(check).toBeDefined();
    if (check && check.t === 'check') {
      expect(check.multi).toBe(true);
      expect(check.prompt).toContain('最想先探讨');
      expect(check.options).toEqual(['A. 语法骨架', 'B. 实例手推']);
    }
  });

  it('D4: parses hints blocks capped at 3 items and omits hints from serialized history', () => {
    const raw =
      '{"t":"text","md":"这步是把分母有理化。"}\n{"t":"hints","items":["为什么要平方？","举个数字试试","能用在三项上吗","第四条会被截断"]}';
    const blocks = parseTeachingOutput(raw, false);
    const hints = blocks.find((b) => b.t === 'hints');
    expect(hints).toBeDefined();
    if (hints && hints.t === 'hints') {
      expect(hints.items).toEqual(['为什么要平方？', '举个数字试试', '能用在三项上吗']);
    }

    const turn: TeachingTurn = { id: 'a1', role: 'assistant', createdAt: 1, blocks };
    const serialized = serializeAssistantHistoryTurn(turn);
    expect(serialized).toContain('把分母有理化');
    expect(serialized).not.toContain('"hints"');
  });

  it('D2/Tone: removes "抓得很准" cliché, fuses academy mentor + deskmate voice, and exposes Explore Verify prompts', () => {
    const profile = createDefaultSettings().studentProfile;
    const teacherDir = buildPersonaDirective('teacher');
    const peerDir = buildPersonaDirective('peer');
    expect(teacherDir).toBe(peerDir);
    expect(teacherDir).toContain('书院导师与同桌共学融汇一体');

    const question: QuestionItem = {
      id: 'q1',
      materialId: 'm1',
      indexLabel: '第 1 题',
      questionType: '单选',
      difficulty: '基础',
      subjectTag: '异常',
      stem: 'Java 中如何主动抛出异常？',
      prerequisites: [],
      highlights: [],
      turns: [],
      branches: [],
      feynmanAttempts: [],
      transferQuizzes: [],
      masteryStatus: 'learning',
      updatedAt: 1,
    };

    const msgs = buildMainTeachingPrompt({
      question,
      profile,
      userMessage: '有点不确定',
    });
    const sys = msgs[0].content;
    expect(sys).not.toContain('（例如「对，这里抓得很准');
    expect(sys).toContain('错因镜像反问');
    expect(sys).toContain('书院导师与同桌共学融汇一体');

    const exploreConceptMsgs = buildExploreConceptPrompt({
      topic: {
        id: 't1',
        title: '稻草人谬误',
        domain: '逻辑',
        mode: 'concept',
        planningPhase: 'active',
        initialGoal: '搞懂稻草人谬误',
        stages: [],
        coPlanTurns: [],
        conceptNodes: [],
        createdAt: 1,
        updatedAt: 1,
      },
      node: {
        id: 'n1',
        title: '稻草人谬误',
        prompt: '稻草人谬误',
        createdAt: 1,
        turns: [],
        branches: [],
        extensions: [],
      },
      profile,
      userMessage: '讲讲',
    });
    expect(exploreConceptMsgs[0].content).toContain('书院导师与同桌共学融汇一体');

    const feynMsgs = buildExploreFeynmanEvalPrompt({
      subject: '逻辑',
      title: '稻草人谬误',
      contextText: '扭曲对方观点再反驳',
      studentExplanation: '就是把对方的话改歪了再打',
      profile,
    });
    expect(feynMsgs[0].content).toContain('[VERDICT:mastered|partial|needs_fix]');

    const quizMsgs = buildExploreTransferQuizGenPrompt({
      subject: '逻辑',
      title: '稻草人谬误',
      contextText: '扭曲对方观点再反驳',
      profile,
    });
    expect(quizMsgs[0].content).toContain('"targetConcept"');
  });

  it('D3/D6: sanitizes flattery in memories, preserves source anchors, supersedes categories, and derives local handoff notes', () => {
    expect(sanitizeMemoryText('已深刻掌握了递归且非常厉害')).toBe('已掌握了递归');

    const initial = upsertLearnerMemories([], [
      {
        subject: '数学',
        concept: '对数换底公式',
        detail: '计算换底时常把分子分母写反',
        category: 'weak',
        confidence: 2,
        source: 'auto',
        sourceMaterialId: 'mat_1',
        sourceQuestionId: 'q_2',
        sourceLabel: '高数练习 · 第 2 题',
      },
    ]);
    expect(initial[0].sourceMaterialId).toBe('mat_1');
    expect(initial[0].sourceQuestionId).toBe('q_2');

    const updated = upsertLearnerMemories(initial, [
      ...extractLocalMemorySignals({
        subject: '数学',
        conceptNames: ['对数换底公式'],
        outcome: 'mastered',
        detail: '已完美掌握并在变式中做对',
        sourceRef: {
          sourceExploreTopicId: 'exp_9',
          sourceLessonId: 'ls_3',
          sourceLabel: '指数与对数 · 微课 3',
        },
      }),
    ]);
    expect(updated).toHaveLength(1);
    expect(updated[0].category).toBe('mastered');
    expect(updated[0].detail).not.toContain('完美掌握');
    expect(updated[0].hitCount).toBe(2);
    expect(updated[0].sourceExploreTopicId).toBe('exp_9');
    expect((updated[0] as LearnerMemoryItem).sourceQuestionId).toBe('q_2');

    const handoff = deriveLocalHandoffNote(
      [
        {
          id: 't_ai',
          role: 'assistant',
          createdAt: 10,
          blocks: [
            { t: 'text', md: '==换底公式== 可以把不同底数统一成同底数。再往下推导一下。' },
            { t: 'check', prompt: '$\log_2 8$ 可以换成以 10 为底吗？', options: ['A. 可以', 'B. 不可以'] },
          ],
        },
      ],
      '对数换底'
    );
    expect(handoff).toBeDefined();
    expect(handoff?.summary).toContain('换底公式');
    expect(handoff?.nextFocus).toContain('待回应小问');
  });

  it('2A: lays out horizontal DAG left-to-right by default and vertical DAG top-to-bottom', () => {
    const topic: ExplorationTopic = {
      id: 'exp_h',
      title: 'Java 入门',
      domain: '编程',
      mode: 'roadmap',
      planningPhase: 'active',
      initialGoal: '学 Java',
      coPlanTurns: [],
      conceptNodes: [],
      stages: [
        {
          id: 's1',
          title: '阶段一',
          goal: '',
          lessons: [
            { id: 'n1', title: '起点', brief: '', status: 'completed', dependsOn: [], turns: [], branches: [] },
            { id: 'n2', title: '分支A', brief: '', status: 'learning', dependsOn: ['n1'], turns: [], branches: [] },
            { id: 'n3', title: '分支B', brief: '', status: 'not_started', dependsOn: ['n1'], turns: [], branches: [] },
          ],
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const horiz = computeLearningPlanLayout(topic);
    const hMap = new Map(horiz.nodes.map((n) => [n.id, n]));
    expect(hMap.get('n2')!.x).toBeGreaterThan(hMap.get('n1')!.x);
    expect(hMap.get('n2')!.x).toBe(hMap.get('n3')!.x);
    expect(hMap.get('n3')!.y).toBeGreaterThan(hMap.get('n2')!.y);

    const vert = computeLearningPlanLayout(topic, 'vertical');
    const vMap = new Map(vert.nodes.map((n) => [n.id, n]));
    expect(vMap.get('n2')!.y).toBeGreaterThan(vMap.get('n1')!.y);
    expect(vMap.get('n2')!.y).toBe(vMap.get('n3')!.y);
    expect(vMap.get('n3')!.x).toBeGreaterThan(vMap.get('n2')!.x);
  });

  it('Multi-file extraction: combines multiple uploaded text/code files in order', async () => {
    const enc = new TextEncoder();
    const res = await extractMaterialContent(
      {
        name: 'part1 等 2 份资料',
        mime: 'text/plain',
        files: [
          { name: 'part1.txt', mime: 'text/plain', arrayBuffer: enc.encode('第一题：求导 f(x)=x^2').buffer },
          { name: 'part2.md', mime: 'text/markdown', arrayBuffer: enc.encode('第二题：求积分 int x dx').buffer },
        ],
      },
      createDefaultSettings()
    );
    expect(res.rawText).toContain('part1.txt');
    expect(res.rawText).toContain('第一题：求导');
    expect(res.rawText).toContain('part2.md');
    expect(res.rawText).toContain('第二题：求积分');
    expect(res.method).toContain('多文件合并');
  });

  it('v2.5.1 UI Style Switcher: normalizes uiLayoutStyle & classicSurfaceBackup safely', () => {
    expect(DEFAULT_APPEARANCE.uiLayoutStyle).toBe('clean4a');
    expect(normalizeAppearance().uiLayoutStyle).toBe('clean4a');
    expect(normalizeAppearance({ uiLayoutStyle: 'classic' }).uiLayoutStyle).toBe('classic');
    expect(normalizeAppearance({ uiLayoutStyle: 'clean4a' }).uiLayoutStyle).toBe('clean4a');
    expect(normalizeAppearance({ uiLayoutStyle: 'unknown' as any }).uiLayoutStyle).toBe('clean4a');

    const withBackup = normalizeAppearance({
      uiLayoutStyle: 'clean4a',
      classicSurfaceBackup: {
        cardEdgeStyle: 'bold',
        cardCornerStyle: 'sharp',
        cardAlpha: 140,
      },
    });
    expect(withBackup.classicSurfaceBackup).toEqual({
      cardEdgeStyle: 'bold',
      cardCornerStyle: 'sharp',
      cardAlpha: 100,
    });

    const withInvalidBackup = normalizeAppearance({
      uiLayoutStyle: 'clean4a',
      classicSurfaceBackup: {
        cardEdgeStyle: 'invalid' as any,
        cardCornerStyle: 'sharp',
        cardAlpha: 25,
      },
    });
    expect(withInvalidBackup.classicSurfaceBackup).toBeUndefined();
  });

  it('v2.5.4 P2/R2/W3: shares theme/wallpaper/font/contrast/width across styles while isolating per-style texture profiles', () => {
    expect(DEFAULT_APPEARANCE.contentWidth).toBe('wide');
    expect(normalizeAppearance().contentWidth).toBe('wide');
    expect(normalizeAppearance({ contentWidth: 'full' }).contentWidth).toBe('full');
    expect(normalizeAppearance({ contentWidth: 'invalid' as any }).contentWidth).toBe('wide');

    const sharedPreset = {
      id: 'ct_shared_1',
      name: '共享秋叶主题',
      paper: '#F7F1E7',
      sheet: '#FFFCF6',
      accent: '#B4603E',
      createdAt: 100,
    };
    const classicInitial = normalizeAppearance({
      uiLayoutStyle: 'classic',
      themeId: 'cosmos',
      fontFamily: 'noto-serif',
      fontScale: 'large',
      fontWeight: 500,
      textContrast: 'ultra',
      cardCornerStyle: 'sharp',
      cardEdgeStyle: 'bold',
      cardAlpha: 25,
      bgOpacity: 92,
      transitionMs: 280,
      ambientMotion: false,
      contentWidth: 'standard',
      customBgDataUrl: 'data:image/png;base64,SHARED_BG',
      customBgName: 'shared.png',
      savedCustomThemes: [sharedPreset],
    });

    // Switch classic -> clean4a: texture defaults to clean4a surface; theme/font/contrast/wallpaper stay shared
    const entered4A = switchUiLayoutAppearance(classicInitial, 'clean4a');
    expect(entered4A.uiLayoutStyle).toBe('clean4a');
    expect(entered4A.cardCornerStyle).toBe('rounded');
    expect(entered4A.cardEdgeStyle).toBe('soft');
    expect(entered4A.cardAlpha).toBe(88);
    expect(entered4A.themeId).toBe('cosmos');
    expect(entered4A.fontFamily).toBe('noto-serif');
    expect(entered4A.fontScale).toBe('large');
    expect(entered4A.textContrast).toBe('ultra');
    expect(entered4A.contentWidth).toBe('standard');
    expect(entered4A.customBgDataUrl).toBe('data:image/png;base64,SHARED_BG');
    expect(entered4A.savedCustomThemes).toEqual([sharedPreset]);
    expect(entered4A.styleProfiles?.classic).toEqual({
      cardCornerStyle: 'sharp',
      cardEdgeStyle: 'bold',
      cardAlpha: 25,
      bgOpacity: 92,
      transitionMs: 280,
      ambientMotion: false,
      frostedGlass: 'soft',
    });

    // User changes both shared theme/font/contrast AND clean4a texture
    const customized4A = normalizeAppearance({
      ...entered4A,
      themeId: 'prince-night',
      fontFamily: 'yahei',
      fontScale: 'compact',
      textContrast: 'high',
      cardCornerStyle: 'rounded',
      cardEdgeStyle: 'crisp',
      cardAlpha: 95,
      bgOpacity: 74,
      transitionMs: 680,
      ambientMotion: true,
      contentWidth: 'full',
      customBgDataUrl: 'data:image/png;base64,UPDATED_SHARED_BG',
    });

    // Switch back clean4a -> classic: shared theme/font/contrast/wallpaper stay at latest user selection; classic texture restores!
    const backToClassic = switchUiLayoutAppearance(customized4A, 'classic');
    expect(backToClassic.uiLayoutStyle).toBe('classic');
    expect(backToClassic.themeId).toBe('prince-night');
    expect(backToClassic.fontFamily).toBe('yahei');
    expect(backToClassic.fontScale).toBe('compact');
    expect(backToClassic.textContrast).toBe('high');
    expect(backToClassic.contentWidth).toBe('full');
    expect(backToClassic.customBgDataUrl).toBe('data:image/png;base64,UPDATED_SHARED_BG');
    expect(backToClassic.savedCustomThemes).toEqual([sharedPreset]);
    expect(backToClassic.cardCornerStyle).toBe('sharp');
    expect(backToClassic.cardEdgeStyle).toBe('bold');
    expect(backToClassic.cardAlpha).toBe(25);
    expect(backToClassic.bgOpacity).toBe(92);
    expect(backToClassic.transitionMs).toBe(280);
    expect(backToClassic.ambientMotion).toBe(false);
    expect(backToClassic.styleProfiles?.clean4a).toEqual({
      cardCornerStyle: 'rounded',
      cardEdgeStyle: 'crisp',
      cardAlpha: 95,
      bgOpacity: 74,
      transitionMs: 680,
      ambientMotion: true,
      frostedGlass: 'soft',
    });

    // Legacy 17-field profile normalization strips shared fields cleanly and never overwrites theme/font on switch
    const withLegacyProfile = normalizeAppearance({
      uiLayoutStyle: 'classic',
      themeId: 'nature',
      fontFamily: 'youyuan',
      styleProfiles: {
        clean4a: {
          themeId: 'cosmos',
          fontFamily: 'songti',
          cardCornerStyle: 'sharp',
          cardEdgeStyle: 'bold',
          cardAlpha: 64,
          bgOpacity: 50,
          transitionMs: 280,
          ambientMotion: false,
        } as any,
      },
    });
    expect(withLegacyProfile.styleProfiles?.clean4a).toEqual({
      cardCornerStyle: 'sharp',
      cardEdgeStyle: 'bold',
      cardAlpha: 64,
      bgOpacity: 50,
      transitionMs: 280,
      ambientMotion: false,
      frostedGlass: 'soft',
    });
    const switchedFromLegacy = switchUiLayoutAppearance(withLegacyProfile, 'clean4a');
    expect(switchedFromLegacy.themeId).toBe('nature');
    expect(switchedFromLegacy.fontFamily).toBe('youyuan');
    expect(switchedFromLegacy.cardAlpha).toBe(64);

    // R2 dock snap stops & clamping
    expect(snapDockWidth(352, 680)).toBe(360);
    expect(snapDockWidth(472, 680)).toBe(480);
    expect(snapDockWidth(608, 680)).toBe(600);
    expect(snapDockWidth(420, 680)).toBe(420);
    expect(snapDockWidth(352, 680, true)).toBe(352);
    expect(snapDockWidth(260, 680)).toBe(320);
    expect(snapDockWidth(900, 680)).toBe(680);
  });

  it("v2.5.3 Stray '=' Sanitizer: repairs malformed highlights & strips orphan '=' while preserving math/code/equations", () => {
    expect(sanitizeNoteHighlightMarkers('===核心概念=== 与 ==重点词=== 和 ===左多==')).toBe(
      '==核心概念== 与 ==重点词== 和 ==左多=='
    );
    expect(sanitizeNoteHighlightMarkers('注意 ==字节流= 和 =字符流== 的区别')).toBe(
      '注意 ==字节流== 和 ==字符流== 的区别'
    );
    expect(sanitizeNoteHighlightMarkers('==重点1= 接着看 ==重点2==')).toBe(
      '==重点1== 接着看 ==重点2=='
    );
    expect(sanitizeNoteHighlightMarkers('先看 ==未闭合词\n===')).toBe('先看 未闭合词\n');
    expect(sanitizeNoteHighlightMarkers('这里有个核心词=，还有，=另一个词。')).toBe(
      '这里有个核心词，还有，另一个词。'
    );
    expect(sanitizeNoteHighlightMarkers('::green[记忆口诀]::。')).toBe('::green[记忆口诀]。');

    // Protected math, inline code, fenced code, prose equation, and explicit code comparison
    expect(sanitizeNoteHighlightMarkers('公式 $x = 1$ 与 $$a + b = c$$ 和 `a == b` 与 `x === 0`')).toBe(
      '公式 $x = 1$ 与 $$a + b = c$$ 和 `a == b` 与 `x === 0`'
    );
    expect(sanitizeNoteHighlightMarkers('速度 = 路程 ÷ 时间，当 a == b 时成立')).toBe(
      '速度 = 路程 ÷ 时间，当 a == b 时成立'
    );

    const streamed = parseTeachingOutput('{"t":"text","md":"这里 ==核心概念= 有误', true);
    expect(streamed).toEqual([{ t: 'text', md: '这里 ==核心概念== 有误' }]);
  });

  it('v2.5.4 API Presets: refreshes Gemini/OpenRouter/domestic model options and detects AQ./AIza keys', () => {
    const gemini = MAIN_API_PRESETS.find((p) => p.id === 'gemini');
    const geminiVision = VISION_API_PRESETS.find((p) => p.id === 'gemini-vision');
    const openrouter = MAIN_API_PRESETS.find((p) => p.id === 'openrouter');

    expect(gemini?.defaultModel).toBe('gemini-3.8-flash');
    expect(gemini?.models).toEqual(['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
    expect(geminiVision?.defaultModel).toBe('gemini-3.8-flash');
    expect(geminiVision?.models).toEqual(['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
    expect(openrouter?.defaultModel).toBe('openrouter/free');
    expect(openrouter?.models).toContain('openrouter/free');

    const allPresets = [...MAIN_API_PRESETS, ...VISION_API_PRESETS];
    for (const p of allPresets) {
      const joined = [p.defaultModel, ...p.models].join(',');
      expect(joined).not.toContain('gemini-2.5');
      expect(joined).not.toContain('gemini-2.0-flash-exp');
    }

    const sampleAqKey = 'AQ.' + 'TestExampleKey1234567890abcdefghij';
    expect(detectClipboardApiKey(sampleAqKey)).toEqual({
      key: sampleAqKey,
      hintProvider: 'gemini',
    });
    expect(detectClipboardApiKey('AIzaSyD1234567890abcdefghijklmnopqr')).toEqual({
      key: 'AIzaSyD1234567890abcdefghijklmnopqr',
      hintProvider: 'gemini',
    });
  });

  it('v2.5.4 Client Retry & Timeout: retries 503 with backoff, skips 404 retry, and aborts timed-out tests', async () => {
    const originalFetch = globalThis.fetch;
    try {
      let calls503 = 0;
      globalThis.fetch = vi.fn(async () => {
        calls503++;
        if (calls503 <= 2) {
          return new Response(JSON.stringify({ error: { code: 503, message: 'high demand' } }), {
            status: 503,
            headers: { 'Retry-After': '0.01' },
          });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: '连上了' } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as unknown as typeof fetch;

      const reply = await completeChatOnce({
        provider: {
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          apiKey: 'AQ.testkey_12345678901234567890',
          model: 'gemini-3.8-flash',
          temperature: 0,
        },
        messages: [{ role: 'user', content: 'hi' }],
        maxRetries: 2,
      });
      expect(reply).toBe('连上了');
      expect(calls503).toBe(3);

      let calls404 = 0;
      globalThis.fetch = vi.fn(async () => {
        calls404++;
        return new Response('model not found', { status: 404 });
      }) as unknown as typeof fetch;
      await expect(
        completeChatOnce({
          provider: {
            baseUrl: 'https://example.com/v1',
            apiKey: 'sk-test-12345678901234567890',
            model: 'bad-model',
            temperature: 0,
          },
          messages: [{ role: 'user', content: 'hi' }],
          maxRetries: 2,
        })
      ).rejects.toThrow('404');
      expect(calls404).toBe(1);

      globalThis.fetch = vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          })
      ) as unknown as typeof fetch;
      const timedOutRes = await testProviderConnection(
        {
          baseUrl: 'https://example.com/v1',
          apiKey: 'sk-test-12345678901234567890',
          model: 'gemini-3.8-flash',
        },
        { timeoutMs: 1000 }
      );
      expect(timedOutRes.ok).toBe(false);
      expect(timedOutRes.message).toContain('连接超时');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('v2.5.5 JSONL & SVG Anti-Leak: parses unescaped SVG quotes, string[] steps, hints shorthand, same-line multi-objects, and unclosed ::green', () => {
    // 1. Exact Screenshot 2 payload: unescaped double quotes in SVG, unclosed <text>, missing </svg>, string[] steps, hints shorthand
    const screenshot2Raw = [
      '{"t":"text","md":"这里引用的就是大名鼎鼎的 ::green[滑坡谬误]，它就像没有刹车的斜坡。"}',
      '{"t":"view","kind":"steps","title":"滑坡谬误的三步套路","alt":"把小可能说成必然灾难","steps":["第一步：提出微小起点","第二步：塞入低概率因果","第三步：断言必然发生"],"svg":"<svg viewBox="0 0 600 340"><rect x="40" y="40" width="140" height="80" class="box"/><text x="110" y="75" class="text">小起点<text x="110" y="95" class="text" fill="var(--ink-2)" font-size="12">允许一小步<path d="M 190 80 L 230 80" class="arrow"/>"}',
      '{"t":"hints":["怎么打断因果链？","和诉诸人身有何区别？"]}',
      '{"t":"check","prompt":"最有效的反驳切入点是？","options":["A. 顺着编","B. 质疑中间因果","C. 直接承认"]}',
    ].join('\n');

    const parsed2 = parseTeachingOutput(screenshot2Raw, false);
    expect(parsed2.map((b) => b.t)).toEqual(['text', 'view', 'hints', 'check']);
    const view2 = parsed2[1];
    expect(view2.t).toBe('view');
    if (view2.t === 'view' && view2.kind === 'steps') {
      expect(view2.steps).toEqual([
        { say: '第一步：提出微小起点' },
        { say: '第二步：塞入低概率因果' },
        { say: '第三步：断言必然发生' },
      ]);
      expect(view2.svg).toContain('</svg>');
    }
    const hints2 = parsed2[2];
    expect(hints2).toEqual({
      t: 'hints',
      items: ['怎么打断因果链？', '和诉诸人身有何区别？'],
    });

    // 2. Exact Screenshot 6 payload: multiple JSON objects on one line, bare CSS vars (`--accent-soft`), leaked `"}` on prose
    const screenshot6Raw =
      '好，我们换个生活场景聊聊。"} \n' +
      '{"t":"view","kind":"steps","title":"逻辑断裂点","alt":"两个场景对比","steps":[{"say":"场景一"},{"say":"场景二"}],"svg":"<svg viewBox="0 0 600 360"><rect x="20" y="20" width="260" height="150" rx="10" fill="--accent-soft" stroke="--rule"/><text x="40" y="50" font-size="15" fill="--ink">场景一"} {"t":"check","prompt":"这句话踩了哪个坑？","options":["A. 诉诸情感","B. 诉诸权威"]}';

    const parsed6 = parseTeachingOutput(screenshot6Raw, false);
    expect(parsed6.map((b) => b.t)).toEqual(['text', 'view', 'check']);
    if (parsed6[0].t === 'text') {
      expect(parsed6[0].md).toBe('好，我们换个生活场景聊聊。');
      expect(parsed6[0].md).not.toContain('"}');
    }
    if (parsed6[1].t === 'view' && parsed6[1].kind === 'steps') {
      const normalizedSvg = repairSvgColorsAndRects(normalizeBareCssVarsAndTags(parsed6[1].svg));
      expect(normalizedSvg).toMatch(/fill=["']var\(--accent-soft\)["']/);
      expect(normalizedSvg).toMatch(/stroke=["']var\(--rule\)["']/);
      expect(normalizedSvg).toMatch(/fill=["']var\(--ink\)["']/);
      expect(normalizedSvg).toContain('</text>');
      expect(normalizedSvg).toContain('</svg>');
    }

    // 3. SVG class hydration avoids pure black rectangles on class="box" / missing fill
    const hydrated = repairSvgColorsAndRects(
      normalizeBareCssVarsAndTags('<svg viewBox="0 0 320 180"><rect x="10" y="10" width="120" height="50" class="box"/><text x="20" y="40" class="text">标题')
    );
    expect(hydrated).toContain('fill="var(--sheet)"');
    expect(hydrated).toContain('stroke="var(--rule)"');
    expect(hydrated).toContain('</text></svg>');

    // 4. Unclosed `::green[...` highlight cleanly closes instead of leaking literal marker
    expect(sanitizeNoteHighlightMarkers('嗯，::green[卡准“中间因果不必然”这步非常清爽')).toBe(
      '嗯，::green[卡准“中间因果不必然”这步非常清爽]'
    );
  });

  it('v2.5.5 Stream Auto-Continuation: seamlessly continues SSE output truncated mid-JSON', async () => {
    const originalFetch = globalThis.fetch;
    try {
      let pass = 0;
      const enc = new TextEncoder();
      const makeSseStream = (chunks: string[]) =>
        new ReadableStream<Uint8Array>({
          start(controller) {
            for (const c of chunks) {
              controller.enqueue(enc.encode(c));
            }
            controller.close();
          },
        });

      globalThis.fetch = vi.fn(async () => {
        pass++;
        if (pass === 1) {
          // Simulate mid-JSON cutoff with finish_reason: "length" and no closing } or [DONE]
          return new Response(
            makeSseStream([
              'data: {"choices":[{"delta":{"content":"{\\"t\\":\\"text\\",\\"md\\":\\"刚才这一串其实是侧栏画图代码，不"}}]}\n\n',
              'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n',
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
          );
        }
        return new Response(
          makeSseStream([
            'data: {"choices":[{"delta":{"content":"用担心，我重新整理给你。\\"}\\n{\\"t\\":\\"check\\",\\"prompt\\":\\"看明白了吗？\\",\\"options\\":[\\"A. 明白了\\"]}"}}]}\n\n',
            'data: [DONE]\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
        );
      }) as unknown as typeof fetch;

      const streamedFull = await streamChatCompletion({
        provider: {
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          apiKey: 'AQ.testkey_12345678901234567890',
          model: 'gemini-3.5-flash-lite',
          temperature: 0.4,
        },
        messages: [{ role: 'user', content: '解释一下' }],
      });

      expect(pass).toBe(2);
      const blocks = parseTeachingOutput(streamedFull, false);
      expect(blocks.map((b) => b.t)).toEqual(['text', 'check']);
      if (blocks[0].t === 'text') {
        expect(blocks[0].md).toContain('不用担心，我重新整理给你');
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
