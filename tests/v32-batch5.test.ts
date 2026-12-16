import { describe, expect, it } from 'vitest';
import { LanSyncServer } from '../electron/lan-sync-server';
import { createDefaultSettings } from '../src/core/ai/presets';
import { createDatabaseBackupJson, parseDatabaseBackup } from '../src/core/store/backup';
import {
  generateLanSyncQrSvg,
  isPrivateLanHost,
  parseLanSyncPayload,
  performLanTwoWaySync,
} from '../src/core/store/lan-sync';
import {
  checkGithubReleaseUpdate,
  compareSemver,
  parseSemver,
} from '../src/core/update-check';
import type { WarmLampDatabase } from '../src/core/types';

function makeDb(partial?: Partial<WarmLampDatabase>): WarmLampDatabase {
  return {
    schemaVersion: 1,
    settings: createDefaultSettings(),
    materials: [],
    mentalModels: [],
    explorations: [],
    chats: [],
    learnerMemories: [],
    ...partial,
  };
}

describe('v3.2.0 Batch 5: Gentle GitHub Releases Update Check', () => {
  it('parses and compares semantic versions cleanly', () => {
    expect(parseSemver('v3.2.0')).toEqual({ major: 3, minor: 2, patch: 0, prerelease: '' });
    expect(parseSemver('3.2.1-beta.1')).toEqual({ major: 3, minor: 2, patch: 1, prerelease: 'beta.1' });
    expect(parseSemver('not-a-version')).toBeNull();

    expect(compareSemver('3.1.2', '3.2.0')).toBe(1);
    expect(compareSemver('3.2.0', 'v3.2.1')).toBe(1);
    expect(compareSemver('3.2.0', '3.2.0')).toBe(0);
    expect(compareSemver('3.2.0', '3.1.9')).toBe(-1);
    expect(compareSemver('3.2.0-beta.1', '3.2.0')).toBe(1);
  });

  it('detects newer GitHub release and fails silently on network or HTTP error', async () => {
    const okFetch = (async () =>
      new Response(
        JSON.stringify({
          tag_name: 'v3.3.0',
          name: 'ShuQian v3.3.0',
          html_url: 'https://github.com/Liangjiu224/ShuQian-Study/releases/tag/v3.3.0',
          body: '- 新增语音批注\n- 优化白板排版',
          published_at: '2026-12-20T08:00:00Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as unknown as typeof fetch;

    const newer = await checkGithubReleaseUpdate({
      currentVersion: '3.2.0',
      force: true,
      fetchImpl: okFetch,
    });
    expect(newer.ok).toBe(true);
    if (newer.ok) {
      expect(newer.info.hasUpdate).toBe(true);
      expect(newer.info.latestVersion).toBe('3.3.0');
      expect(newer.info.releaseUrl).toContain('releases/tag/v3.3.0');
      expect(newer.info.releaseNotes).toContain('新增语音批注');
    }

    const rateLimited = await checkGithubReleaseUpdate({
      currentVersion: '3.2.0',
      force: true,
      fetchImpl: (async () => new Response('rate limit', { status: 403 })) as unknown as typeof fetch,
    });
    expect(rateLimited.ok).toBe(false);

    const offline = await checkGithubReleaseUpdate({
      currentVersion: '3.2.0',
      force: true,
      fetchImpl: (async () => {
        throw new Error('ENETUNREACH');
      }) as unknown as typeof fetch,
    });
    expect(offline.ok).toBe(false);
  });
});

describe('v3.2.0 Batch 5: 100% Local LAN Wi-Fi QR Dual-Device Sync', () => {
  it('allows private LAN hosts and rejects public internet hosts for privacy', () => {
    expect(isPrivateLanHost('192.168.1.24')).toBe(true);
    expect(isPrivateLanHost('10.0.0.12')).toBe(true);
    expect(isPrivateLanHost('172.16.8.9')).toBe(true);
    expect(isPrivateLanHost('172.31.255.1')).toBe(true);
    expect(isPrivateLanHost('127.0.0.1')).toBe(true);

    expect(isPrivateLanHost('172.32.0.1')).toBe(false);
    expect(isPrivateLanHost('8.8.8.8')).toBe(false);
    expect(isPrivateLanHost('evil.example.com')).toBe(false);

    const p1 = parseLanSyncPayload('http://192.168.1.18:54321/sync?t=abcDEF123456');
    expect(p1.ok).toBe(true);
    if (p1.ok) {
      expect(p1.target.hostLabel).toBe('192.168.1.18:54321');
      expect(p1.target.token).toBe('abcDEF123456');
    }

    const p2 = parseLanSyncPayload('shuqian-sync://10.0.0.5:41234?t=xyz789012');
    expect(p2.ok).toBe(true);

    const p3 = parseLanSyncPayload('192.168.31.8:48888#token998877');
    expect(p3.ok).toBe(true);

    const rejectedPublic = parseLanSyncPayload('http://example.com:8080/sync?t=abcDEF123456');
    expect(rejectedPublic.ok).toBe(false);
  });

  it('generates a valid SVG QR code', async () => {
    const svg = await generateLanSyncQrSvg('http://192.168.1.10:51234/sync?t=secretToken123');
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('<path');
  });

  it('performs full two-way LAN HTTP sync and rejects invalid tokens', async () => {
    const desktopSettings = createDefaultSettings();
    desktopSettings.mainProvider.apiKey = 'sk-desktop-secret';
    const desktopDb = makeDb({
      settings: desktopSettings,
      materials: [
        {
          id: 'mat-desktop-1',
          title: '桌面端数学模拟卷',
          subject: '数学',
          fileName: 'math.pdf',
          sourceType: 'pdf',
          status: 'ready',
          progressText: '',
          progressPercent: 100,
          rawExtractedText: '',
          createdAt: 1000,
          updatedAt: 2000,
          questions: [],
        },
      ],
      mentalModels: [
        {
          id: 'model-shared',
          title: '能量守恒（旧版）',
          subject: '物理',
          kind: 'draw',
          summary: '旧总结',
          reviewSchedule: {
            nextReviewAt: 0,
            intervalDays: 1,
            easeFactor: 2.5,
            reviewCount: 0,
            lastReviewedAt: 1000,
          },
          createdAt: 1500,
        },
      ],
    });

    const mobileSettings = createDefaultSettings();
    mobileSettings.mainProvider.apiKey = 'sk-mobile-local-key';
    const mobileDb = makeDb({
      settings: mobileSettings,
      materials: [
        {
          id: 'mat-mobile-1',
          title: '手机端拍照错题',
          subject: '物理',
          fileName: 'photo.jpg',
          sourceType: 'image',
          status: 'ready',
          progressText: '',
          progressPercent: 100,
          rawExtractedText: '',
          createdAt: 1200,
          updatedAt: 2200,
          questions: [],
        },
      ],
      mentalModels: [
        {
          id: 'model-shared',
          title: '能量守恒（手机端修订版）',
          subject: '物理',
          kind: 'draw',
          summary: '新总结',
          reviewSchedule: {
            nextReviewAt: 0,
            intervalDays: 3,
            easeFactor: 2.5,
            reviewCount: 1,
            lastReviewedAt: 3000,
          },
          createdAt: 3000,
        },
      ],
    });

    const server = new LanSyncServer();
    let receivedOnDesktopJson = '';

    try {
      const status = await server.start({
        backupJson: createDatabaseBackupJson(desktopDb, { includeApiKeys: false }),
        appVersion: '3.2.0',
        onPeerMerged: (json) => {
          receivedOnDesktopJson = json;
        },
      });
      expect(status.running).toBe(true);
      expect(status.port).toBeGreaterThan(0);

      // 1. Unauthorized token must be rejected with 403
      const badRes = await fetch(`http://127.0.0.1:${status.port}/sync?t=wrong_token_000`);
      expect(badRes.status).toBe(403);

      // 2. Authorized two-way sync via performLanTwoWaySync
      const localUrl = `http://127.0.0.1:${status.port}/sync?t=${encodeURIComponent(status.token)}`;
      const syncRes = await performLanTwoWaySync({
        rawTarget: localUrl,
        currentDb: mobileDb,
        includeApiKeys: false,
        importSettings: true,
      });

      expect(syncRes.ok).toBe(true);
      if (syncRes.ok) {
        expect(syncRes.pushedBack).toBe(true);
        expect(syncRes.stats.materials).toBe(2);
        expect(syncRes.delta.materials).toBe(1);
        expect(syncRes.mergedDb.materials.map((m) => m.id).sort()).toEqual([
          'mat-desktop-1',
          'mat-mobile-1',
        ]);
        // Newer mobile model revision wins
        expect(syncRes.mergedDb.mentalModels[0].title).toBe('能量守恒（手机端修订版）');
        // Local mobile API key is preserved when includeApiKeys=false
        expect(syncRes.mergedDb.settings.mainProvider.apiKey).toBe('sk-mobile-local-key');
      }

      // 3. Desktop received the merged snapshot pushed back by mobile (with API keys safely stripped)
      expect(receivedOnDesktopJson).toBeTruthy();
      const parsedDesktopRecv = parseDatabaseBackup(receivedOnDesktopJson);
      expect(parsedDesktopRecv.ok).toBe(true);
      if (parsedDesktopRecv.ok) {
        expect(parsedDesktopRecv.data.materials.map((m) => m.id).sort()).toEqual([
          'mat-desktop-1',
          'mat-mobile-1',
        ]);
        expect(parsedDesktopRecv.data.settings.mainProvider.apiKey).toBe('');
      }
    } finally {
      await server.stop();
      expect(server.getStatus().running).toBe(false);
    }
  });
});
