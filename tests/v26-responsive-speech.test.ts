import { describe, expect, it, vi, afterEach } from 'vitest';
import { snapStemWidth } from '../src/pages/StudyRoomPage';
import { resolveSelectionDockPlacement } from '../src/components/SelectionToolbar';
import {
  checkForeignVoiceReadiness,
  normalizeSpeechSettings,
} from '../src/core/speech/tts';
import * as platform from '../src/core/platform';

describe('v2.6.0 features — resizable left stem, mobile non-overlapping selection dock & native speech readiness', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('snapStemWidth clamps bounds and snaps near 260 / 320 / 400 unless Alt bypasses', () => {
    expect(snapStemWidth(140, 480)).toBe(220);
    expect(snapStemWidth(600, 480)).toBe(480);
    expect(snapStemWidth(252, 480)).toBe(260);
    expect(snapStemWidth(328, 480)).toBe(320);
    expect(snapStemWidth(392, 480)).toBe(400);
    // Respects maxWidth ceiling when maxWidth is smaller than a stop
    expect(snapStemWidth(395, 360)).toBe(360);
    // Holding Alt disables magnetic snapping
    expect(snapStemWidth(253, 480, true)).toBe(253);
    expect(snapStemWidth(329, 480, true)).toBe(329);
  });

  it('resolveSelectionDockPlacement avoids Android native context menu overlap on touch viewports', () => {
    // Desktop mouse floats near selection (above unless too close to top bar)
    expect(
      resolveSelectionDockPlacement({
        isMobileDock: false,
        y: 320,
        bottom: 342,
        viewportHeight: 840,
      })
    ).toBe('floating-above');
    expect(
      resolveSelectionDockPlacement({
        isMobileDock: false,
        y: 90,
        bottom: 112,
        viewportHeight: 840,
      })
    ).toBe('floating-below');

    // Mobile touch docks at bottom above composer for upper/middle selections
    expect(
      resolveSelectionDockPlacement({
        isMobileDock: true,
        y: 260,
        bottom: 290,
        viewportHeight: 844,
      })
    ).toBe('dock-bottom');

    // When selection is near bottom edge (< 185px remaining), flips cleanly to top dock
    expect(
      resolveSelectionDockPlacement({
        isMobileDock: true,
        y: 670,
        bottom: 700,
        viewportHeight: 844,
      })
    ).toBe('dock-top');
  });

  it('normalizes mobile native TTS settings to system by default and reports readiness cleanly', async () => {
    vi.spyOn(platform, 'isDesktopElectron').mockReturnValue(false);
    vi.spyOn(platform, 'isMobileNative').mockReturnValue(true);

    const migratedFromLocal = normalizeSpeechSettings({ provider: 'local-neural' });
    expect(migratedFromLocal.provider).toBe('system');

    const cloudKept = normalizeSpeechSettings({ provider: 'cloud-tts', azureKey: 'test-key' });
    expect(cloudKept.provider).toBe('cloud-tts');

    await expect(checkForeignVoiceReadiness({ ...migratedFromLocal })).resolves.toEqual({
      ready: true,
    });
  });
});
