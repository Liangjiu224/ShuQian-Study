const SECRET_PREFIX = 'enc:v1:';

export interface SecretCryptoBackend {
  isAvailable: () => boolean;
  encrypt: (plain: string) => string; // returns base64
  decrypt: (cipherBase64: string) => string;
}

export function createElectronSecretBackend(safeStorageApi?: {
  isEncryptionAvailable?: () => boolean;
  encryptString?: (s: string) => Buffer;
  decryptString?: (b: Buffer) => string;
} | null): SecretCryptoBackend {
  return {
    isAvailable: () => {
      try {
        return Boolean(safeStorageApi?.isEncryptionAvailable?.());
      } catch {
        return false;
      }
    },
    encrypt: (plain: string) => {
      if (!safeStorageApi?.encryptString) {
        throw new Error('safeStorage unavailable');
      }
      return safeStorageApi.encryptString(plain).toString('base64');
    },
    decrypt: (cipherBase64: string) => {
      if (!safeStorageApi?.decryptString) {
        throw new Error('safeStorage unavailable');
      }
      const buf = Buffer.from(cipherBase64, 'base64');
      return safeStorageApi.decryptString(buf);
    },
  };
}

function encodeSecretValue(val: unknown, backend: SecretCryptoBackend): unknown {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(SECRET_PREFIX)) return trimmed;
  if (!backend.isAvailable()) return val;
  try {
    return `${SECRET_PREFIX}${backend.encrypt(val)}`;
  } catch {
    return val;
  }
}

function decodeSecretValue(val: unknown, backend: SecretCryptoBackend): unknown {
  if (typeof val !== 'string') return val;
  if (!val.startsWith(SECRET_PREFIX)) return val; // Legacy plaintext migrates transparently
  if (!backend.isAvailable()) return '';
  const payload = val.slice(SECRET_PREFIX.length);
  if (!payload) return '';
  try {
    return backend.decrypt(payload);
  } catch {
    // Corrupt / cross-machine unreadable token returns empty rather than leaking ciphertext as an API key
    return '';
  }
}

function transformProviderMap(
  mapObj: unknown,
  fn: (val: unknown) => unknown
): void {
  if (!mapObj || typeof mapObj !== 'object') return;
  for (const entry of Object.values(mapObj as Record<string, unknown>)) {
    if (entry && typeof entry === 'object' && 'apiKey' in entry) {
      const rec = entry as { apiKey?: unknown };
      rec.apiKey = fn(rec.apiKey);
    }
  }
}

function transformDatabaseSecrets(
  rawJson: string,
  fn: (val: unknown) => unknown
): string {
  if (!rawJson || !rawJson.trim()) return rawJson;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return rawJson;
  }
  if (!parsed || typeof parsed !== 'object') return rawJson;

  const settings = parsed.settings as Record<string, unknown> | undefined;
  if (!settings || typeof settings !== 'object') return rawJson;

  const mainProvider = settings.mainProvider as { apiKey?: unknown } | undefined;
  if (mainProvider && typeof mainProvider === 'object') {
    mainProvider.apiKey = fn(mainProvider.apiKey);
  }

  const visionProvider = settings.visionProvider as { apiKey?: unknown } | undefined;
  if (visionProvider && typeof visionProvider === 'object') {
    visionProvider.apiKey = fn(visionProvider.apiKey);
  }

  transformProviderMap(settings.savedMainProviders, fn);
  transformProviderMap(settings.savedVisionProviders, fn);

  const speech = settings.speech as
    | { azureKey?: unknown; ttsApiKey?: unknown; geminiTtsKey?: unknown }
    | undefined;
  if (speech && typeof speech === 'object') {
    if ('azureKey' in speech) speech.azureKey = fn(speech.azureKey);
    if ('ttsApiKey' in speech) speech.ttsApiKey = fn(speech.ttsApiKey);
    if ('geminiTtsKey' in speech) speech.geminiTtsKey = fn(speech.geminiTtsKey);
  }

  return JSON.stringify(parsed);
}

export function encryptStoreSecrets(rawJson: string, backend: SecretCryptoBackend): string {
  if (!backend.isAvailable()) return rawJson;
  return transformDatabaseSecrets(rawJson, (v) => encodeSecretValue(v, backend));
}

export function decryptStoreSecrets(rawJson: string, backend: SecretCryptoBackend): string {
  return transformDatabaseSecrets(rawJson, (v) => decodeSecretValue(v, backend));
}
