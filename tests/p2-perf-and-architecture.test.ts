import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalTtsManager } from '../electron/local-tts';
import {
  pruneMediaBlobsAsync,
  readMediaBlobAsync,
  sanitizeMediaId,
  writeFileAtomicAsync,
  writeMediaBlobAsync,
} from '../electron/store-io';
import { MAX_VISION_IMAGES_PER_REQUEST, recognizeImageWithVisionApi } from '../src/core/ai/client';
import { createDefaultSettings } from '../src/core/ai/presets';
import { getDict } from '../src/core/i18n/translations';
import {
  externalizeAndWriteMedia,
  externalizeDatabaseMedia,
  hydrateDatabaseMedia,
  MEDIA_REF_PREFIX,
  type MediaBlobBackend,
} from '../src/core/store/media-store';
import type { WarmLampDatabase } from '../src/core/types';

function makeBigPng(tag: string): string {
  return `data:image/png;base64,${Buffer.from(`${tag}:` + 'A'.repeat(1400)).toString('base64')}`;
}

describe('P2 Performance & Architecture Suite', () => {
  const tempDirs: string[] = [];
  const makeTempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-p2-test-'));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(() => {
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('externalizes & re-hydrates Base64 images across all 5 DB paths with dedup, pruning, and missing-blob safety', async () => {
    const imgMat = makeBigPng('mat');
    const imgChat = makeBigPng('chat');
    const imgAtt = makeBigPng('att');
    const imgExp = makeBigPng('exp');
    const imgBg = makeBigPng('bg');
    const imgPreset = makeBigPng('preset');

    const settings = createDefaultSettings();
    settings.appearance.customBgDataUrl = imgBg;
    settings.appearance.savedCustomThemes = [
      {
        id: 'p1',
        name: '自定义测试',
        paper: '#F7F1E7',
        sheet: '#FFFCF6',
        accent: '#B4603E',
        customBgDataUrl: imgPreset,
        createdAt: 1,
      },
    ];

    const db: WarmLampDatabase = {
      schemaVersion: 1,
      settings,
      materials: [
        {
          id: 'mat1',
          title: 'Mat 1',
          subject: '数学',
          sourceType: 'image',
          fileName: 'a.png',
          createdAt: 1,
          updatedAt: 1,
          status: 'ready',
          progressPercent: 100,
          progressText: 'done',
          rawExtractedText: 'text',
          sourceImages: [imgMat, imgMat],
          questions: [],
        },
      ],
      mentalModels: [],
      explorations: [
        {
          id: 'exp1',
          title: 'Exp 1',
          domain: '物理',
          mode: 'example',
          planningPhase: 'active',
          initialGoal: 'goal',
          exampleImages: [imgExp],
          coPlanTurns: [],
          stages: [],
          conceptNodes: [],
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      chats: [
        {
          id: 'chat1',
          title: 'Chat 1',
          createdAt: 1,
          updatedAt: 1,
          messages: [
            {
              id: 'm1',
              role: 'user',
              content: 'hello',
              images: [imgChat],
              attachments: [
                {
                  id: 'a1',
                  name: 'doc.pdf',
                  kind: 'pdf',
                  metaLabel: 'PDF',
                  images: [imgAtt],
                },
              ],
              createdAt: 1,
            },
          ],
        },
      ],
      learnerMemories: [],
    };

    const blobMap = new Map<string, string>();
    const backend: MediaBlobBackend = {
      read: async (id) => blobMap.get(id) ?? null,
      write: async (id, dataUrl) => {
        blobMap.set(id, dataUrl);
        return { ok: true };
      },
    };
    const writtenCache = new Set<string>();

    const firstPass = await externalizeAndWriteMedia(db, backend, writtenCache);
    // Duplicate imgMat in materials[0].sourceImages is deduplicated into 1 blob (6 distinct blobs total)
    expect(firstPass.wroteCount).toBe(6);
    expect(firstPass.referencedIds.size).toBe(6);
    expect(blobMap.size).toBe(6);

    // Inline original runtime db stays completely unchanged!
    expect(db.materials[0].sourceImages?.[0]).toBe(imgMat);
    // Slimmed DB replaces all 6 locations with wl-media:// refs
    expect(firstPass.slimDb.materials[0].sourceImages?.[0].startsWith(MEDIA_REF_PREFIX)).toBe(true);
    expect(firstPass.slimDb.explorations[0].exampleImages?.[0].startsWith(MEDIA_REF_PREFIX)).toBe(true);
    expect(firstPass.slimDb.chats?.[0].messages[0].images?.[0].startsWith(MEDIA_REF_PREFIX)).toBe(true);
    expect(firstPass.slimDb.chats?.[0].messages[0].attachments?.[0].images?.[0].startsWith(MEDIA_REF_PREFIX)).toBe(true);
    expect(firstPass.slimDb.settings.appearance.customBgDataUrl?.startsWith(MEDIA_REF_PREFIX)).toBe(true);
    expect(firstPass.slimDb.settings.appearance.savedCustomThemes?.[0].customBgDataUrl?.startsWith(MEDIA_REF_PREFIX)).toBe(true);

    // Second externalize hits writtenCache -> 0 re-writes!
    const secondPass = externalizeDatabaseMedia(db, writtenCache);
    expect(secondPass.pendingWrites.size).toBe(0);

    // Delete 1 blob to verify missing-blob graceful handling + full re-hydration of remaining blobs
    const firstKey = Array.from(blobMap.keys())[0];
    blobMap.delete(firstKey);
    const clonedSlim = JSON.parse(JSON.stringify(firstPass.slimDb)) as Partial<WarmLampDatabase>;
    await hydrateDatabaseMedia(clonedSlim, backend, new Set());
    expect(clonedSlim.materials?.[0].sourceImages).toHaveLength(0);
    expect(clonedSlim.chats?.[0].messages[0].images?.[0]).toBe(imgChat);
    expect(clonedSlim.chats?.[0].messages[0].attachments?.[0].images?.[0]).toBe(imgAtt);
    expect(clonedSlim.explorations?.[0].exampleImages?.[0]).toBe(imgExp);
    expect(clonedSlim.settings?.appearance?.customBgDataUrl).toBe(imgBg);
    expect(clonedSlim.settings?.appearance?.savedCustomThemes?.[0].customBgDataUrl).toBe(imgPreset);
  });

  it('electron/store-io retries transient EBUSY/EPERM rename errors and enforces safe media IDs', async () => {
    const dir = makeTempDir();
    const targetFile = path.join(dir, 'warmlamp-data.json');

    let attempts = 0;
    await writeFileAtomicAsync(targetFile, '{"ok":true}', {
      maxRetries: 4,
      retryBaseMs: 5,
      renameImpl: async (oldPath, newPath) => {
        attempts++;
        if (attempts <= 2) {
          const err = new Error('busy') as NodeJS.ErrnoException;
          err.code = attempts === 1 ? 'EBUSY' : 'EPERM';
          throw err;
        }
        await fs.promises.rename(oldPath, newPath);
      },
    });
    expect(attempts).toBe(3);
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('{"ok":true}');

    expect(sanitizeMediaId('img_1234abcd_xyz')).toBe('img_1234abcd_xyz');
    expect(sanitizeMediaId('../evil')).toBeNull();
    expect(sanitizeMediaId('a/b')).toBeNull();

    await writeMediaBlobAsync(dir, 'img_keep0001_ab', 'data:image/png;base64,AAA');
    await writeMediaBlobAsync(dir, 'img_drop0002_cd', 'data:image/png;base64,BBB');
    expect(await readMediaBlobAsync(dir, 'img_keep0001_ab')).toBe('data:image/png;base64,AAA');
    expect(await readMediaBlobAsync(dir, '../evil')).toBeNull();

    const pruned = await pruneMediaBlobsAsync(dir, ['img_keep0001_ab']);
    expect(pruned.removed).toBe(1);
    expect(await readMediaBlobAsync(dir, 'img_drop0002_cd')).toBeNull();
    expect(await readMediaBlobAsync(dir, 'img_keep0001_ab')).toBe('data:image/png;base64,AAA');
  });

  it('LocalTtsManager maintains an incremental 180-clip LRU cache index and accurate stats', () => {
    const dir = makeTempDir();
    const mgr = new LocalTtsManager(() => dir, () => {});
    const tinyAudio = Buffer.from('fake-mp3-audio').toString('base64');

    for (let i = 0; i < 185; i++) {
      mgr.writeCache(`clip-key-${i}`, tinyAudio, 'audio/mpeg');
    }
    const stats = mgr.getCacheStats();
    expect(stats.count).toBe(180);

    expect(mgr.clearCache()).toEqual({ ok: true });
    expect(mgr.getCacheStats().count).toBe(0);
  });

  it('recognizeImageWithVisionApi chunks >8 images sequentially and getDict returns ZH_CN', async () => {
    expect(MAX_VISION_IMAGES_PER_REQUEST).toBe(8);
    expect(getDict('en').navDesk).toBe('书桌');
    expect(getDict('ja').navExplore).toBe('自由探索');

    const batchSizes: number[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body || '{}')) as {
        messages: Array<{ content: Array<{ type: string }> }>;
      };
      const imgCount = parsed.messages[0].content.filter((c) => c.type === 'image_url').length;
      batchSizes.push(imgCount);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: `Batch ${batchSizes.length} (${imgCount})` } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const settings = createDefaultSettings();
    settings.mainProvider.apiKey = 'sk-test';
    settings.visionProvider.sameAsMain = true;
    const urls = Array.from({ length: 11 }, (_, i) => `data:image/jpeg;base64,IMG${i}`);
    const ocr = await recognizeImageWithVisionApi(settings.visionProvider, settings.mainProvider, urls);

    expect(batchSizes).toEqual([8, 3]);
    expect(ocr).toContain('Batch 1 (8)');
    expect(ocr).toContain('Batch 2 (3)');
  });
});
