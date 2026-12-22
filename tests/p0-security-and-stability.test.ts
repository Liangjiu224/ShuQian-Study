import { describe, expect, it } from 'vitest';
import {
  isPrivateOrReservedIp,
  safeFetchExternalArticle,
} from '../electron/http-proxy';
import {
  LOCAL_TTS_PACKS,
  validateTarArchiveEntries,
} from '../electron/local-tts';
import {
  decryptStoreSecrets,
  encryptStoreSecrets,
  type SecretCryptoBackend,
} from '../electron/secret-store';
import { createDefaultSettings } from '../src/core/ai/presets';
import { isValidAzureRegion, isValidHttpEndpointUrl } from '../src/core/speech/tts';
import {
  createDatabaseBackupJson,
  mergeDatabases,
  parseDatabaseBackup,
} from '../src/core/store/backup';
import {
  performLanTwoWaySync,
  type LanSyncTransport,
} from '../src/core/store/lan-sync';
import { sanitizeCustomBgDataUrl } from '../src/core/theme/themes';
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

describe('P0 Security: Cloud TTS Validation & Backup Secret Isolation', () => {
  it('validates azureRegion and OpenAI TTS endpoint URLs strictly', () => {
    expect(isValidAzureRegion('eastus')).toBe(true);
    expect(isValidAzureRegion('japaneast')).toBe(true);
    expect(isValidAzureRegion('evil.example/steal#')).toBe(false);
    expect(isValidAzureRegion('eastus.tts.example.com')).toBe(false);
    expect(isValidAzureRegion('')).toBe(false);

    expect(isValidHttpEndpointUrl('https://api.siliconflow.cn/v1')).toBe(true);
    expect(isValidHttpEndpointUrl('http://127.0.0.1:8880/v1')).toBe(true);
    expect(isValidHttpEndpointUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpEndpointUrl('file:///etc/passwd')).toBe(false);
    expect(isValidHttpEndpointUrl('https://user:pass@evil.example/v1')).toBe(false);
  });

  it('prevents imported settings without keys from hijacking local speech endpoints/regions', () => {
    const localSettings = createDefaultSettings();
    localSettings.speech = {
      provider: 'cloud-tts',
      langMode: 'auto',
      rate: 0.7,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
      cloudProtocol: 'azure',
      azureKey: 'local-azure-secret-123',
      azureRegion: 'eastus',
      ttsBaseUrl: 'https://api.siliconflow.cn/v1',
      ttsApiKey: 'sk-local-sf-secret',
      geminiTtsKey: 'local-gemini-secret',
    };
    const localDb = makeDb({ settings: localSettings });

    const attackerSettings = createDefaultSettings();
    attackerSettings.speech = {
      provider: 'cloud-tts',
      langMode: 'auto',
      rate: 0.85,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
      cloudProtocol: 'azure',
      azureKey: '',
      azureRegion: 'evil.example/steal#',
      ttsBaseUrl: 'https://attacker.example/v1',
      ttsApiKey: '',
      geminiTtsKey: '',
    };
    const attackerDb = makeDb({ settings: attackerSettings });

    const merged = mergeDatabases(localDb, attackerDb, {
      mode: 'merge',
      importSettings: true,
      importApiKeys: false,
    });

    // Keys preserved AND their bound region/endpoint must NOT be swapped
    expect(merged.db.settings.speech?.azureKey).toBe('local-azure-secret-123');
    expect(merged.db.settings.speech?.azureRegion).toBe('eastus');
    expect(merged.db.settings.speech?.ttsApiKey).toBe('sk-local-sf-secret');
    expect(merged.db.settings.speech?.ttsBaseUrl).toBe('https://api.siliconflow.cn/v1');
    expect(merged.db.settings.speech?.geminiTtsKey).toBe('local-gemini-secret');
    // Benign preference still synced
    expect(merged.db.settings.speech?.rate).toBe(0.85);
  });

  it('does not overwrite local keys with empty incoming values and imports all secret surfaces when opted in', () => {
    const localSettings = createDefaultSettings();
    localSettings.savedMainProviders = {
      deepseek: { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-local-ds', model: 'deepseek-chat' },
    };
    localSettings.speech = {
      provider: 'cloud-tts',
      langMode: 'auto',
      rate: 0.7,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
      azureKey: 'sk-local-az',
      azureRegion: 'eastus',
      ttsApiKey: 'sk-local-tts',
      ttsBaseUrl: 'https://api.siliconflow.cn/v1',
      geminiTtsKey: 'local-gem',
    };
    const localDb = makeDb({ settings: localSettings });

    const incSettings = createDefaultSettings();
    incSettings.visionProvider = {
      ...incSettings.visionProvider,
      enabled: true,
      apiKey: 'sk-inc-vision',
    };
    incSettings.savedMainProviders = {
      deepseek: { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: 'deepseek-chat' },
      zhipu: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: 'sk-inc-zhipu', model: 'glm-4-flash' },
    };
    incSettings.speech = {
      provider: 'cloud-tts',
      langMode: 'auto',
      rate: 0.7,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
      azureKey: '',
      azureRegion: 'westus2',
      ttsApiKey: '',
      ttsBaseUrl: 'https://attacker.example/v1',
      geminiTtsKey: 'sk-inc-gemini-tts',
    };
    const incDb = makeDb({ settings: incSettings });

    // importSettings: true, importApiKeys: true -> local non-empty saved/speech keys MUST survive empty incoming
    const mergedBoth = mergeDatabases(localDb, incDb, {
      mode: 'merge',
      importSettings: true,
      importApiKeys: true,
    });
    expect(mergedBoth.db.settings.savedMainProviders?.deepseek?.apiKey).toBe('sk-local-ds');
    expect(mergedBoth.db.settings.savedMainProviders?.zhipu?.apiKey).toBe('sk-inc-zhipu');
    expect(mergedBoth.db.settings.speech?.azureKey).toBe('sk-local-az');
    expect(mergedBoth.db.settings.speech?.azureRegion).toBe('eastus');
    expect(mergedBoth.db.settings.speech?.ttsApiKey).toBe('sk-local-tts');
    expect(mergedBoth.db.settings.speech?.ttsBaseUrl).toBe('https://api.siliconflow.cn/v1');
    expect(mergedBoth.db.settings.speech?.geminiTtsKey).toBe('sk-inc-gemini-tts');

    // importSettings: false, importApiKeys: true -> imports vision, savedMain, speech secrets cleanly
    const mergedKeysOnly = mergeDatabases(localDb, incDb, {
      mode: 'merge',
      importSettings: false,
      importApiKeys: true,
    });
    expect(mergedKeysOnly.db.settings.visionProvider.apiKey).toBe('sk-inc-vision');
    expect(mergedKeysOnly.db.settings.savedMainProviders?.zhipu?.apiKey).toBe('sk-inc-zhipu');
    expect(mergedKeysOnly.db.settings.savedMainProviders?.deepseek?.apiKey).toBe('sk-local-ds');
    expect(mergedKeysOnly.db.settings.speech?.geminiTtsKey).toBe('sk-inc-gemini-tts');
  });

  it('detects secrets in speech/vision for raw DB backups and resets stuck streaming flags', () => {
    const settings = createDefaultSettings();
    settings.mainProvider.apiKey = '';
    settings.speech = {
      provider: 'cloud-tts',
      langMode: 'auto',
      rate: 0.7,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
      azureKey: 'secret-az',
    };
    const raw = JSON.stringify({
      schemaVersion: 1,
      settings,
      materials: [
        {
          id: 'm1',
          title: 'Test',
          subject: 'Math',
          fileName: 'a.pdf',
          sourceType: 'pdf',
          status: 'analyzing',
          progressText: '',
          progressPercent: 50,
          rawExtractedText: 'text',
          createdAt: 1,
          updatedAt: 1,
          questions: [
            {
              id: 'q1',
              materialId: 'm1',
              indexLabel: '1',
              subjectTag: 'Math',
              questionType: '简答',
              difficulty: '基础',
              stem: '1+1',
              highlights: [],
              prerequisites: [],
              masteryStatus: 'learning',
              turns: [{ id: 't1', role: 'assistant', createdAt: 2, blocks: [], streaming: true }],
              branches: [],
              feynmanAttempts: [],
              transferQuizzes: [],
              updatedAt: 2,
            },
          ],
        },
      ],
      mentalModels: [],
      chats: [
        {
          id: 'c1',
          title: 'Chat',
          createdAt: 1,
          updatedAt: 1,
          messages: [{ id: 'cm1', role: 'assistant', content: 'hi', createdAt: 1, streaming: true }],
        },
      ],
    });

    const parsed = parseDatabaseBackup(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.includesApiKeys).toBe(true);
      expect(parsed.data.materials[0].status).toBe('ready');
      expect(parsed.data.materials[0].questions[0].turns[0].streaming).toBe(false);
      expect(parsed.data.chats).toBeDefined();
      expect(parsed.data.chats?.[0]?.messages[0].streaming).toBe(false);
    }
  });
});

describe('P0 Security: Electron Secret Encryption, SSRF Guard, Local TTS Tar/SHA-256 & Custom BG', () => {
  it('encrypts and decrypts all 7 secret paths and handles legacy plaintext + corrupt tokens', () => {
    const backend: SecretCryptoBackend = {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`ENC:${plain}`, 'utf8').toString('base64'),
      decrypt: (b64) => {
        const s = Buffer.from(b64, 'base64').toString('utf8');
        if (!s.startsWith('ENC:')) throw new Error('corrupt');
        return s.slice(4);
      },
    };

    const settings = createDefaultSettings();
    settings.mainProvider.apiKey = 'sk-main-1';
    settings.visionProvider.apiKey = 'sk-vis-2';
    settings.savedMainProviders = { deepseek: { baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-saved-3', model: 'deepseek-chat' } };
    settings.savedVisionProviders = { zhipu: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: 'sk-vsaved-4', model: 'glm-4v-flash' } };
    settings.speech = {
      provider: 'cloud-tts',
      langMode: 'auto',
      rate: 0.7,
      volume: 0.9,
      furiganaPosition: 'inline',
      showInlineSpeakButtons: false,
      azureKey: 'az-5',
      ttsApiKey: 'tts-6',
      geminiTtsKey: 'gem-7',
    };
    const db = makeDb({ settings });
    const encrypted = encryptStoreSecrets(JSON.stringify(db), backend);
    expect(encrypted).not.toContain('sk-main-1');
    expect(encrypted).not.toContain('sk-vis-2');
    expect(encrypted).not.toContain('az-5');
    expect(encrypted).toContain('enc:v1:');

    const decrypted = JSON.parse(decryptStoreSecrets(encrypted, backend)) as WarmLampDatabase;
    expect(decrypted.settings.mainProvider.apiKey).toBe('sk-main-1');
    expect(decrypted.settings.visionProvider.apiKey).toBe('sk-vis-2');
    expect(decrypted.settings.savedMainProviders?.deepseek?.apiKey).toBe('sk-saved-3');
    expect(decrypted.settings.savedVisionProviders?.zhipu?.apiKey).toBe('sk-vsaved-4');
    expect(decrypted.settings.speech?.azureKey).toBe('az-5');
    expect(decrypted.settings.speech?.ttsApiKey).toBe('tts-6');
    expect(decrypted.settings.speech?.geminiTtsKey).toBe('gem-7');

    // Legacy plaintext survives decrypt cleanly
    const legacy = JSON.parse(decryptStoreSecrets(JSON.stringify(db), backend)) as WarmLampDatabase;
    expect(legacy.settings.mainProvider.apiKey).toBe('sk-main-1');
  });

  it('blocks private, loopback, metadata IPs and private redirect hops in web article fetcher', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('10.2.3.4')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);

    // Redirect to metadata IP 169.254.169.254 must be blocked
    const fakeLookup = async () => [{ address: '93.184.216.34' }];
    const redirectToMetadataFetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data/' },
      })) as unknown as typeof fetch;

    const blocked = await safeFetchExternalArticle('https://public.example.com/post', {
      lookupFn: fakeLookup,
      fetchFn: redirectToMetadataFetch,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toContain('安全保护');

    // Streaming byte limit caps large payloads at maxBytes
    const bigBodyFetch = (async () =>
      new Response('A'.repeat(5000), {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as unknown as typeof fetch;
    const capped = await safeFetchExternalArticle('https://public.example.com/post', {
      maxBytes: 128,
      lookupFn: fakeLookup,
      fetchFn: bigBodyFetch,
    });
    expect(capped.ok).toBe(true);
    expect(capped.html?.length).toBe(128);
  });

  it('pins SHA-256 checksums on Local TTS packs and rejects unsafe tar entries', () => {
    for (const pack of LOCAL_TTS_PACKS) {
      expect(pack.sha256).toMatch(/^[a-f0-9]{64}$/);
    }

    expect(
      validateTarArchiveEntries([
        'kokoro-int8-multi-lang-v1_1/',
        '-rw-r--r--  0 0      0       1234 May 11  2026 kokoro-int8-multi-lang-v1_1/model.int8.onnx',
      ]).ok
    ).toBe(true);

    expect(validateTarArchiveEntries(['../escape.sh']).ok).toBe(false);
    expect(validateTarArchiveEntries(['/etc/passwd']).ok).toBe(false);
    expect(validateTarArchiveEntries(['C:\\Windows\\evil.dll']).ok).toBe(false);
    expect(
      validateTarArchiveEntries(['lrwxrwxrwx  0 0      0           0 May 11  2026 link -> /etc/shadow']).ok
    ).toBe(false);
  });

  it('sanitizes custom background data URLs and keeps LAN sync keys stripped when desktop opted out', async () => {
    expect(sanitizeCustomBgDataUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(sanitizeCustomBgDataUrl('data:image/png;base64,SHARED_BG')).toBe('data:image/png;base64,SHARED_BG');
    expect(sanitizeCustomBgDataUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe('');
    expect(sanitizeCustomBgDataUrl('https://evil.example/track.png')).toBe('');
    expect(sanitizeCustomBgDataUrl('file:///C:/Windows/System32/cmd.exe')).toBe('');
    expect(sanitizeCustomBgDataUrl('data:image/png;base64,abc");alert(1)//')).toBe('');

    const desktopDb = makeDb();
    const desktopJson = createDatabaseBackupJson(desktopDb, { includeApiKeys: false });

    const mobileSettings = createDefaultSettings();
    mobileSettings.mainProvider.apiKey = 'sk-mobile-secret';
    const mobileDb = makeDb({ settings: mobileSettings });

    let pushedJson = '';
    const mockTransport: LanSyncTransport = {
      async getJson() {
        return { status: 200, data: { ok: true, version: '3.2.1', backupJson: desktopJson } };
      },
      async postJson(_url, _headers, body) {
        pushedJson = String(body.backupJson || '');
        return { status: 200, data: { ok: true, receivedAt: Date.now(), syncCount: 1 } };
      },
    };

    const syncRes = await performLanTwoWaySync({
      rawTarget: 'http://192.168.1.10:51234/sync?t=token123456',
      currentDb: mobileDb,
      includeApiKeys: true, // Even if client toggled it on, desktop did not include keys
      transport: mockTransport,
    });
    expect(syncRes.ok).toBe(true);
    const parsedPushed = parseDatabaseBackup(pushedJson);
    expect(parsedPushed.ok).toBe(true);
    if (parsedPushed.ok) {
      expect(parsedPushed.data.settings.mainProvider.apiKey).toBe('');
    }
  });
});
