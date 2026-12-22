// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeStableStepsKey } from '../src/components/RichBlock';
import { speechController } from '../src/core/speech/tts';
import type { SpeechSettings } from '../src/core/types';

describe('P2 SpeechController Races, Bounded Cache & RichBlock Helpers', () => {
  afterEach(() => {
    speechController.stop();
    vi.restoreAllMocks();
  });

  it('cancels earlier in-flight speak() when a new speak() triggers and revokes ObjectURLs on stop()', async () => {
    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    const playedUrls: string[] = [];

    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const u = `blob:test-${createdUrls.length + 1}`;
      createdUrls.push(u);
      return u;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => {
      revokedUrls.push(u);
    });

    let resolvePlay!: () => void;
    class FakeAudio {
      src: string;
      playbackRate = 1;
      volume = 1;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(src: string) {
        this.src = src;
      }
      play() {
        playedUrls.push(this.src);
        return new Promise<void>((resolve) => {
          resolvePlay = () => {
            this.onended?.();
            resolve();
          };
        });
      }
      pause() {
        resolvePlay?.();
      }
    }
    vi.stubGlobal('Audio', FakeAudio);

    let callNum = 0;
    let resolveSlowFetch!: (r: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      callNum++;
      if (callNum === 1) {
        return new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          resolveSlowFetch = resolve;
        });
      }
      return Promise.resolve(new Response(new Uint8Array([1, 2, 3, 4]).buffer, { status: 200 }));
    });

    const settings: SpeechSettings = {
      provider: 'cloud-tts',
      cloudProtocol: 'openai',
      ttsBaseUrl: 'https://api.example.com/v1',
      ttsApiKey: 'sk-test-123',
      ttsModel: 'tts-1',
      ttsVoice: 'alloy',
      enableDiskCache: false,
      langMode: 'en-US',
      rate: 1,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
    };

    const p1 = speechController.speak({ id: 'btn-1', text: 'first slow phrase', settings });
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    const p2 = speechController.speak({ id: 'btn-2', text: 'second fast phrase', settings });

    // Resolve slow first request just in case abort hadn't settled; second must still own playback
    resolveSlowFetch?.(new Response(new Uint8Array([9, 9, 9]).buffer, { status: 200 }));

    // Wait for second Audio().play() to begin, then stop playback
    await vi.waitFor(() => {
      if (speechController.getState().error) {
        throw new Error(`Unexpected TTS error: ${speechController.getState().error}`);
      }
      expect(playedUrls).toHaveLength(1);
    }, { timeout: 1000 });
    expect(playedUrls[0]).toBe('blob:test-1');

    speechController.stop();
    await Promise.all([p1, p2]);

    expect(revokedUrls).toContain('blob:test-1');
    expect(speechController.getState().speakingId).toBeNull();
    expect(speechController.getState().loadingId).toBeNull();
  });

  it('stores Web Cache API clips under deterministic hashed URLs and enforces 120-entry LRU limit', async () => {
    const cacheEntries = new Map<string, Response>();
    const fakeCache = {
      match: vi.fn(async (req: string) => {
        const res = cacheEntries.get(req);
        return res ? res.clone() : undefined;
      }),
      put: vi.fn(async (req: string, res: Response) => {
        cacheEntries.set(req, res.clone());
      }),
      delete: vi.fn(async (req: string) => cacheEntries.delete(req)),
      keys: vi.fn(async () => Array.from(cacheEntries.keys())),
    };
    vi.stubGlobal('caches', {
      open: vi.fn(async () => fakeCache),
    });

    const controllerAny = speechController as unknown as {
      saveCachedClip: (key: string, b64: string, mime: string, disk: boolean) => Promise<void>;
      readCachedClip: (key: string, disk: boolean) => Promise<{ base64: string; mime: string } | null>;
    };

    for (let i = 0; i < 124; i++) {
      await controllerAny.saveCachedClip(`long-ssml-key-${i}`, 'QQ==', 'audio/mpeg', true);
    }

    expect(cacheEntries.size).toBeLessThanOrEqual(120);
    for (const keyUrl of cacheEntries.keys()) {
      expect(keyUrl).toMatch(/^https:\/\/tts-cache\.local\/clip-[0-9a-f]{16}\.json$/);
    }
  });

  it('computeStableStepsKey returns short deterministic hashes instead of huge raw SVG strings', () => {
    const bigSvg = `<svg viewBox="0 0 400 200">${'<rect width="10" height="10"/>'.repeat(200)}</svg>`;
    const k1 = computeStableStepsKey('步骤图', bigSvg);
    const k2 = computeStableStepsKey('步骤图', bigSvg);
    const k3 = computeStableStepsKey('步骤图2', bigSvg);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
    expect(k1.length).toBeLessThan(64);
  });
});
