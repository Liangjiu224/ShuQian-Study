import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getCropPresets, resolveCropAspect } from '../src/components/WallpaperCropModal';
import { resolveInitialDagOrientation } from '../src/components/LearningPlanGraph';
import { parseTeachingOutput } from '../src/core/ai/jsonl-parser';
import { createDefaultSettings } from '../src/core/ai/presets';
import { buildExternalVerifyLinks, buildVerifyQuery } from '../src/core/pedagogy/academic-verify';
import {
  buildExploreConceptPrompt,
  buildExploreLessonTeachPrompt,
  serializeAssistantHistoryTurn,
} from '../src/core/pedagogy/prompts';
import {
  DEFAULT_APPEARANCE,
  MOBILE_DEFAULT_APPEARANCE,
  THEME_PRESETS,
} from '../src/core/theme/themes';
import type { ExplorationTopic, RoadmapLesson, RoadmapStage } from '../src/core/types';

describe('ShuQian v2.7.0 Mobile Defaults, Portrait Wallpapers & Academic Sources', () => {
  it('sets all 14 requested fresh-install mobile defaults without altering desktop defaults', () => {
    const mobile = createDefaultSettings(true);
    const desktop = createDefaultSettings(false);

    expect(mobile.appearance.uiLayoutStyle).toBe('clean4a');
    expect(mobile.appearance.themeId).toBe('journal');
    expect(mobile.appearance.fontFamily).toBe('wenkai');
    expect(mobile.appearance.fontScale).toBe('compact');
    expect(mobile.appearance.fontWeight).toBe(600);
    expect(mobile.appearance.textContrast).toBe('standard');
    expect(mobile.appearance.cardCornerStyle).toBe('rounded');
    expect(mobile.appearance.cardEdgeStyle).toBe('soft');
    expect(mobile.appearance.contentWidth).toBe('wide');
    expect(mobile.appearance.bgOpacity).toBe(100);
    expect(mobile.appearance.cardAlpha).toBe(50);
    expect(mobile.appearance.transitionMs).toBe(680);
    expect(mobile.appearance.ambientMotion).toBe(true);
    expect(mobile.appearance.hideExploreInspirations).toBe(true);
    expect(mobile.speech?.provider).toBe('system');
    expect(mobile.academicVerification?.enabled).toBe(true);

    expect(MOBILE_DEFAULT_APPEARANCE.cardAlpha).toBe(50);
    expect(desktop.appearance.cardAlpha).toBe(DEFAULT_APPEARANCE.cardAlpha);
    expect(desktop.appearance.fontScale).toBe('compact');
    expect(desktop.appearance.hideExploreInspirations).toBe(true);
    expect(desktop.speech?.provider).toBe('local-neural');
    expect(desktop.academicVerification?.enabled).toBe(true);
  });

  it('provides verified portrait mobile wallpapers on disk for all 8 built-in themes', () => {
    expect(THEME_PRESETS).toHaveLength(8);
    for (const preset of THEME_PRESETS) {
      expect(preset.mobileBgImage).toMatch(/^\.\/backgrounds\/mobile\/[a-z-]+-mobile\.jpg$/);
      const rel = preset.mobileBgImage!.replace(/^\.\//, 'public/');
      const abs = resolve(process.cwd(), rel);
      expect(existsSync(abs)).toBe(true);
    }
  });

  it('replaces laptop crop ratios with mainstream mobile/tablet ratios and flips cleanly', () => {
    const mobilePresets = getCropPresets(true);
    const ids = mobilePresets.map((p) => p.id);
    expect(ids).not.toContain('16:9');
    expect(ids).not.toContain('16:10');
    expect(ids).toEqual(['viewport', 'phone-20', 'phone-195', 'tablet-32', 'tablet-43']);

    const desktopPresets = getCropPresets(false);
    expect(desktopPresets.map((p) => p.id)).toEqual(['16:9', '16:10', 'viewport']);

    const phoneRatio = resolveCropAspect('phone-20', false, 390, 844);
    const flippedRatio = resolveCropAspect('phone-20', true, 390, 844);
    expect(phoneRatio).toBeCloseTo(9 / 20, 4);
    expect(flippedRatio).toBeCloseTo(20 / 9, 4);

    const screenRatio = resolveCropAspect('viewport', false, 390, 844);
    expect(screenRatio).toBeCloseTo(390 / 844, 4);
  });

  it('defaults learning plan DAG orientation to vertical on mobile and honors saved preference', () => {
    expect(resolveInitialDagOrientation(null, true)).toBe('vertical');
    expect(resolveInitialDagOrientation(null, false)).toBe('horizontal');
    expect(resolveInitialDagOrientation('horizontal', true)).toBe('horizontal');
    expect(resolveInitialDagOrientation('vertical', false)).toBe('vertical');
  });

  it('parses, normalizes and omits from history academic source citation blocks', () => {
    const raw = [
      '{"t":"text","md":"韦伯定律描述的是差别阈限与原刺激强度的比例关系。"}',
      '{"t":"source","items":[{"title":"韦伯定律（Weber\'s Law）","authors":"Ernst Heinrich Weber","year":1834,"field":"实验心理学","consensus":"经典理论","note":"差别阈限 ΔI 与原有强度 I 成正比","query":"Weber\'s law Weber"}]}',
    ].join('\n');

    const blocks = parseTeachingOutput(raw, false);
    expect(blocks).toHaveLength(2);
    const src = blocks[1];
    expect(src.t).toBe('source');
    if (src.t === 'source') {
      expect(src.items).toHaveLength(1);
      expect(src.items[0].title).toContain('韦伯定律');
      expect(src.items[0].year).toBe('1834');
      expect(src.items[0].consensus).toBe('classic');

      const q = buildVerifyQuery(src.items[0]);
      expect(q).toBe("Weber's law Weber");
      const links = buildExternalVerifyLinks(q);
      expect(links.baiduScholar).toContain('xueshu.baidu.com');
      expect(links.wikipediaZh).toContain('zh.wikipedia.org');
      expect(links.googleScholar).toContain('scholar.google.com');
    }

    const historyText = serializeAssistantHistoryTurn({
      id: 't1',
      role: 'assistant',
      createdAt: Date.now(),
      blocks,
    });
    expect(historyText).toContain('韦伯定律描述的是差别阈限');
    expect(historyText).not.toContain('"t":"source"');
  });

  it('includes source citation format & anti-hallucination rules in exploration prompts', () => {
    const lesson: RoadmapLesson = {
      id: 'l1',
      title: '差别阈限',
      brief: '理解相对变化感知',
      status: 'learning',
      turns: [],
      branches: [],
    };
    const stage: RoadmapStage = {
      id: 's1',
      title: '基础机制',
      goal: '建立直觉',
      lessons: [lesson],
    };
    const topic: ExplorationTopic = {
      id: 'ex1',
      title: '普通心理学漫游',
      mode: 'roadmap',
      planningPhase: 'active',
      domain: '心理学',
      initialGoal: '系统入门心理学',
      coPlanTurns: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      stages: [stage],
      conceptNodes: [],
      activeLessonId: 'l1',
    };

    const lessonMsgs = buildExploreLessonTeachPrompt({
      topic,
      stage,
      lesson,
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      userMessage: '为什么加同样2克在轻物上更明显？',
    });
    expect(lessonMsgs[0].content).toContain('"t":"source"');
    expect(lessonMsgs[0].content).toContain('DOI');

    const conceptMsgs = buildExploreConceptPrompt({
      topic: { ...topic, mode: 'concept' },
      node: {
        id: 'c1',
        title: '稻草人谬误',
        prompt: '什么是稻草人谬误',
        turns: [],
        branches: [],
        createdAt: Date.now(),
        extensions: [],
      },
      profile: { name: '同学', stage: '大学', pacePreference: 'gentle' },
      userMessage: '讲讲稻草人谬误',
    });
    expect(conceptMsgs[0].content).toContain('"t":"source"');
    expect(conceptMsgs[0].content).toContain('DOI');
  });
});
