import fs from 'node:fs';
import path from 'node:path';

const RETRYABLE_WIN_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const SAFE_MEDIA_ID_RE = /^[a-z0-9_-]{8,64}$/;
const MEDIA_DIR_NAME = 'media';

export interface AtomicWriteOptions {
  mode?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  renameImpl?: (oldPath: string, newPath: string) => Promise<void>;
  writeFileImpl?: (file: string, data: string, options: fs.WriteFileOptions) => Promise<void>;
}

function isRetryableFsError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  return Boolean(code && RETRYABLE_WIN_CODES.has(code));
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sleepSyncMs(ms: number): void {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // Brief bounded spin backoff during synchronous beforeunload flush on Windows
  }
}

export async function writeFileAtomicAsync(
  filePath: string,
  content: string,
  options: AtomicWriteOptions = {}
): Promise<void> {
  const mode = options.mode ?? 0o600;
  const maxRetries = Math.max(0, options.maxRetries ?? 5);
  const retryBaseMs = Math.max(5, options.retryBaseMs ?? 35);
  const writeImpl = options.writeFileImpl ?? ((f, d, o) => fs.promises.writeFile(f, d, o));
  const renameImpl = options.renameImpl ?? ((o, n) => fs.promises.rename(o, n));

  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now().toString(36)}.tmp`;
  try {
    await writeImpl(tmpPath, content, { encoding: 'utf8', mode, flush: true });
    for (let attempt = 0; ; attempt++) {
      try {
        await renameImpl(tmpPath, filePath);
        return;
      } catch (err) {
        if (!isRetryableFsError(err) || attempt >= maxRetries) {
          throw err;
        }
        await sleepMs(retryBaseMs * (attempt + 1));
      }
    }
  } catch (err) {
    try {
      await fs.promises.rm(tmpPath, { force: true });
    } catch {
      // Ignore cleanup failure and propagate original error
    }
    throw err;
  }
}

export function writeFileAtomicSync(
  filePath: string,
  content: string,
  options: { mode?: number; maxRetries?: number; retryBaseMs?: number } = {}
): { ok: boolean; error?: string } {
  const mode = options.mode ?? 0o600;
  const maxRetries = Math.max(0, options.maxRetries ?? 4);
  const retryBaseMs = Math.max(5, options.retryBaseMs ?? 20);
  const tmpPath = `${filePath}.${process.pid}.${Date.now().toString(36)}.tmp`;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode, flush: true });
    for (let attempt = 0; ; attempt++) {
      try {
        fs.renameSync(tmpPath, filePath);
        return { ok: true };
      } catch (err) {
        if (!isRetryableFsError(err) || attempt >= maxRetries) {
          throw err;
        }
        sleepSyncMs(retryBaseMs * (attempt + 1));
      }
    }
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // Ignore cleanup failure
    }
    return { ok: false, error: (err as Error).message };
  }
}

export function sanitizeMediaId(rawId: string): string | null {
  const trimmed = String(rawId || '').trim();
  return SAFE_MEDIA_ID_RE.test(trimmed) ? trimmed : null;
}

function resolveMediaPath(dataDir: string, id: string): string {
  const safeId = sanitizeMediaId(id);
  if (!safeId) {
    throw new Error(`Invalid media ID: ${id}`);
  }
  return path.join(dataDir, MEDIA_DIR_NAME, `${safeId}.data`);
}

export async function writeMediaBlobAsync(dataDir: string, id: string, dataUrl: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const target = resolveMediaPath(dataDir, id);
    try {
      await fs.promises.access(target, fs.constants.F_OK);
      return { ok: true };
    } catch {
      // Does not exist yet; write content-addressed blob atomically
    }
    await writeFileAtomicAsync(target, dataUrl, { mode: 0o600, maxRetries: 4, retryBaseMs: 25 });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export function writeMediaBlobSync(dataDir: string, id: string, dataUrl: string): { ok: boolean; error?: string } {
  try {
    const target = resolveMediaPath(dataDir, id);
    if (fs.existsSync(target)) {
      return { ok: true };
    }
    return writeFileAtomicSync(target, dataUrl, { mode: 0o600, maxRetries: 3, retryBaseMs: 15 });
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function readMediaBlobAsync(dataDir: string, id: string): Promise<string | null> {
  const safeId = sanitizeMediaId(id);
  if (!safeId) return null;
  const target = path.join(dataDir, MEDIA_DIR_NAME, `${safeId}.data`);
  try {
    return await fs.promises.readFile(target, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export async function pruneMediaBlobsAsync(dataDir: string, keepIds: string[]): Promise<{ removed: number }> {
  const mediaDir = path.join(dataDir, MEDIA_DIR_NAME);
  const keep = new Set(keepIds.map((id) => sanitizeMediaId(id)).filter((id): id is string => Boolean(id)));
  let removed = 0;
  try {
    const entries = await fs.promises.readdir(mediaDir);
    for (const file of entries) {
      if (!file.endsWith('.data')) continue;
      const id = file.slice(0, -'.data'.length);
      if (!keep.has(id)) {
        await fs.promises.rm(path.join(mediaDir, file), { force: true }).catch(() => {});
        removed++;
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
  return { removed };
}
