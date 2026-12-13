import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '../src/core/ai/presets';
import { renderSafeMarkdownHtml, sanitizeExternalHref } from '../src/core/ai/safe-links';
import {
  consumeTopBackLayer,
  getActiveBackLayerCount,
  registerBackLayer,
  resetBackStackForTest,
} from '../src/core/navigation/back-stack';
import {
  buildExploreConceptPrompt,
  buildExploreLessonTeachPrompt,
  buildMainTeachingPrompt,
} from '../src/core/pedagogy/prompts';
import { computeSmartEntryScrollTop } from '../src/core/pedagogy/scroll-policy';
import type { ExplorationTopic, QuestionItem, RoadmapLesson, RoadmapStage } from '../src/core/types';

describe('ShuQian v2.9.0 — Safe Links, 1A Post-Science Check, 3A Scroll Anchor & 4A Back Stack', () => {
  it('White-screen URL defense: blocks bare-domain autolinking and rejects CJK-polluted URLs while preserving GFM tables', () => {
    expect(sanitizeExternalHref('https://zh.wikipedia.org/wiki/Web')).toBe('https://zh.wikipedia.org/wiki/Web');
    expect(sanitizeExternalHref('http://www.xxx.com」这串名字，它知道该往哪送吗？')).toBeNull();
    expect(sanitizeExternalHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeExternalHref('file:///C:/Windows/System32')).toBeNull();

    const html = renderSafeMarkdownHtml(
      '如果路由器拿到的是「www.xxx.com」这串名字，它知道该往哪送吗？\n\n| 对比 | 说明 |\n|---|---|\n| 域名 | `www.xxx.com` |'
    );
    expect(html).not.toContain('<a ');
    expect(html).toContain('www.xxx.com');
    expect(html).toContain('<table>');

    const explicitLink = renderSafeMarkdownHtml('参考 [维基百科](https://zh.wikipedia.org) 与 [坏链](javascript:alert(1))');
    expect(explicitLink).toContain('href="https://zh.wikipedia.org/"');
    expect(explicitLink).not.toContain('javascript:');
  });

  it('1A: Explore deep mode preserves 2-4 paragraph popular-science storytelling followed by 4-6 conversational check options', () => {
    const lesson: RoadmapLesson = {
      id: 'l1',
      title: '硬路由与软路由',
      brief: '理解转发机制差异',
      status: 'learning',
      turns: [],
      branches: [],
    };
    const stage: RoadmapStage = { id: 's1', title: '网络底层', goal: '对比', lessons: [lesson] };
    const topic: ExplorationTopic = {
      id: 'ex_net',
      title: '计算机网络',
      domain: '计算机网络',
      mode: 'concept',
      planningPhase: 'active',
      initialGoal: '了解路由器原理',
      coPlanTurns: [],
      stages: [stage],
      conceptNodes: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const conceptPrompt = buildExploreConceptPrompt({
      topic,
      node: {
        id: 'n1',
        title: '白熊效应',
        prompt: '心理抑制机制',
        turns: [],
        branches: [],
        createdAt: 1,
        extensions: [],
      },
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      userMessage: '我想弄懂白熊效应',
      teachingDepth: 'deep',
    })[0].content;

    expect(conceptPrompt).toContain('2~4 段');
    expect(conceptPrompt).toContain('顺势一问');
    expect(conceptPrompt).toContain('4~6 个');
    expect(conceptPrompt).toContain('"multi":true');

    const lessonPrompt = buildExploreLessonTeachPrompt({
      topic,
      stage,
      lesson,
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      userMessage: '开始这一节',
      teachingDepth: 'deep',
    })[0].content;
    expect(lessonPrompt).toContain('4~6 个');

    const q: QuestionItem = {
      id: 'q1',
      materialId: 'm1',
      indexLabel: '第 1 题',
      questionType: '计算题',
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
    expect(studyPrompt).not.toContain('深度科普漫游 + 顺势一问模式');
  });

  it('3A: computeSmartEntryScrollTop anchors to the last AI turn or unanswered check without overshooting into extensions', () => {
    expect(
      computeSmartEntryScrollTop({
        jumpBottom: false,
        containerHeight: 600,
        scrollHeight: 2400,
        lastTurnTop: 1100,
        lastTurnHeight: 420,
      })
    ).toBe(0);

    // Short last AI turn (< viewport) -> show whole last AI turn from top, NOT scrollHeight (extensions below!)
    expect(
      computeSmartEntryScrollTop({
        jumpBottom: true,
        containerHeight: 640,
        scrollHeight: 2400,
        lastTurnTop: 1000,
        lastTurnHeight: 420,
        hasUnansweredCheck: false,
      })
    ).toBe(988);

    // Tall last AI turn (> viewport) WITH unanswered check -> reveal bottom check card while stopping before extensions
    expect(
      computeSmartEntryScrollTop({
        jumpBottom: true,
        containerHeight: 600,
        scrollHeight: 2800,
        lastTurnTop: 900,
        lastTurnHeight: 920,
        hasUnansweredCheck: true,
      })
    ).toBe(1240);

    // Tall last AI turn (> viewport) WITHOUT check (deep science + hints) -> anchor at start of that explanation
    expect(
      computeSmartEntryScrollTop({
        jumpBottom: true,
        containerHeight: 600,
        scrollHeight: 2800,
        lastTurnTop: 900,
        lastTurnHeight: 920,
        hasUnansweredCheck: false,
      })
    ).toBe(888);
  });

  it('4A: back-navigation stack pops highest-priority LIFO overlay first and unregisters cleanly', () => {
    resetBackStackForTest();
    const closed: string[] = [];

    const unsubPlan = registerBackLayer(() => closed.push('plan-to-teach'), 15);
    const unsubBranch = registerBackLayer(() => closed.push('branch-drawer'), 20);
    const unsubLightbox = registerBackLayer(() => closed.push('diagram-lightbox'), 40);

    expect(getActiveBackLayerCount()).toBe(3);
    expect(consumeTopBackLayer()).toBe(true);
    expect(closed).toEqual(['diagram-lightbox']);

    // Re-open lightbox later cleanly pops again before drawer
    const unsubLightbox2 = registerBackLayer(() => closed.push('diagram-lightbox-2'), 40);
    expect(consumeTopBackLayer()).toBe(true);
    expect(consumeTopBackLayer()).toBe(true);
    expect(consumeTopBackLayer()).toBe(true);
    expect(consumeTopBackLayer()).toBe(false);
    expect(closed).toEqual(['diagram-lightbox', 'diagram-lightbox-2', 'branch-drawer', 'plan-to-teach']);

    unsubLightbox();
    unsubLightbox2();
    unsubBranch();
    unsubPlan();
  });

  it('defaults both Desktop and Mobile fresh-install fontWeight to 600 (偏粗)', () => {
    expect(createDefaultSettings(false).appearance.fontWeight).toBe(600);
    expect(createDefaultSettings(true).appearance.fontWeight).toBe(600);
  });
});
