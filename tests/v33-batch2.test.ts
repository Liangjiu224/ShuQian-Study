// @vitest-environment happy-dom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import {
  filterSettingsSearch,
  resolveSectionOnSearch,
  SETTINGS_SECTIONS,
} from '../src/components/settings/settings-catalog';
import { SettingsPage } from '../src/pages/SettingsPage';
import { createDefaultSettings } from '../src/core/ai/presets';
import { createDatabaseBackupJson, parseDatabaseBackup } from '../src/core/store/backup';
import { createDemoData } from '../src/core/store/demo-data';
import { StoreProvider } from '../src/core/store/store';
import type { WarmLampDatabase } from '../src/core/types';

describe('v3.3.0 Batch 2 — Settings 5-Section Architecture & Real-Time Search', () => {
  it('defines all 5 sections in canonical order with icons and labels', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.id)).toEqual([
      'appearance',
      'typography',
      'api',
      'voice',
      'data',
    ]);
    expect(SETTINGS_SECTIONS.map((s) => s.title)).toEqual([
      '外观与氛围',
      '阅读与排版',
      'AI 模型与识题',
      '语音朗读',
      '伴学与数据',
    ]);
  });

  it('filters settings across sections with multi-keyword matching and auto-resolves target section', () => {
    const empty = filterSettingsSearch('');
    expect(empty.queryNormalized).toBe('');
    expect(empty.matchingSections).toHaveLength(5);
    expect(empty.matchedItems).toHaveLength(0);

    const frost = filterSettingsSearch('磨砂 轻雾');
    expect(frost.matchingSections).toEqual(['appearance']);
    expect(frost.matchedItems.some((item) => item.id === 'frosted-glass')).toBe(true);
    expect(resolveSectionOnSearch('api', '磨砂 轻雾')).toBe('appearance');

    const font = filterSettingsSearch('文楷');
    expect(font.matchingSections).toEqual(['typography']);
    expect(resolveSectionOnSearch('appearance', '文楷')).toBe('typography');

    const review = filterSettingsSearch('回顾频率');
    expect(review.matchingSections).toEqual(['data']);
    expect(resolveSectionOnSearch('appearance', '回顾频率')).toBe('data');

    const stayPut = filterSettingsSearch('磨砂');
    expect(resolveSectionOnSearch('appearance', '磨砂')).toBe('appearance');

    const missing = filterSettingsSearch('不存在的奇异配置项xyz');
    expect(missing.matchingSections).toEqual([]);
    expect(missing.firstSection).toBeNull();
    expect(resolveSectionOnSearch('voice', '不存在的奇异配置项xyz')).toBe('voice');
  });
});

describe('v3.3.0 Batch 2 — Study Review Cadence Setting & Backup Compatibility', () => {
  it('defaults studyReview.milestoneEvery to 4 and round-trips through JSON backup cleanly', () => {
    const defaults = createDefaultSettings();
    expect(defaults.studyReview).toEqual({ milestoneEvery: 4 });

    const demo = createDemoData();
    const db: WarmLampDatabase = {
      schemaVersion: 1,
      settings: {
        ...defaults,
        studyReview: { milestoneEvery: 3 },
      },
      materials: demo.materials,
      mentalModels: demo.mentalModels,
      explorations: [],
      chats: [],
      learnerMemories: [],
    };

    const json = createDatabaseBackupJson(db, { includeApiKeys: false });
    const parsed = parseDatabaseBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.settings.studyReview).toEqual({ milestoneEvery: 3 });
    }
  });
});

describe('v3.3.1 — SettingsPage Live Preview Sandbox Removal & Unified Motion Copy', () => {
  it('renders SettingsPage cleanly without the live preview sandbox card and displays unified motion controls', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(React.createElement(StoreProvider, null, React.createElement(SettingsPage, { initialTab: 'appearance' })));
      await new Promise((r) => setTimeout(r, 80));
    });

    expect(host.querySelector('.wl-live-preview-sandbox')).toBeNull();
    expect(host.textContent).not.toContain('实时预览沙盒');
    expect(host.textContent).toContain('磨砂质感与透光微调');

    await act(async () => {
      root.render(React.createElement(StoreProvider, null, React.createElement(SettingsPage, { key: 'typo', initialTab: 'typography' })));
      await new Promise((r) => setTimeout(r, 80));
    });

    expect(host.querySelector('.wl-live-preview-sandbox')).toBeNull();
    expect(host.textContent).toContain('界面与切页动效');
    expect(host.textContent).toContain('同时控制切页、原题/侧栏滑出及弹窗动画节奏');

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
