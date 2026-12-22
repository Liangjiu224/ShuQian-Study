import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export type LocalTtsPackId = 'kokoro-zh-en' | 'supertonic-3';

export interface LocalTtsPackSpec {
  id: LocalTtsPackId;
  name: string;
  shortName: string;
  engine: 'kokoro' | 'supertonic';
  folderName: string;
  sizeMB: number;
  languages: string[];
  langSummary: string;
  license: string;
  downloadUrl: string;
  sha256: string;
  defaultSid: number;
  speakers: Array<{ sid: number; label: string }>;
}

export interface LocalTtsPackStatus extends LocalTtsPackSpec {
  installed: boolean;
  installing: boolean;
  progress: number;
  statusText: string;
  diskSizeMB?: number;
  modelDir: string;
}

export const CHINA_MIRROR_SOURCES: Array<{ label: string; buildUrl: (githubUrl: string) => string }> = [
  { label: '国内镜像 #1 (gh-proxy.org)', buildUrl: (u) => `https://gh-proxy.org/${u}` },
  { label: '国内镜像 #2 (cdn.gh-proxy.org)', buildUrl: (u) => `https://cdn.gh-proxy.org/${u}` },
  { label: '国内镜像 #3 (gh-proxy.com)', buildUrl: (u) => `https://gh-proxy.com/${u}` },
  { label: '香港节点镜像 (hk.gh-proxy.com)', buildUrl: (u) => `https://hk.gh-proxy.com/${u}` },
  { label: 'GitHub 官方源', buildUrl: (u) => u },
];

export const LOCAL_TTS_PACKS: LocalTtsPackSpec[] = [
  {
    id: 'supertonic-3',
    name: '外语自然神经语音包（Supertonic 3 INT8 · 推荐首选）',
    shortName: 'Supertonic 3 外语包',
    engine: 'supertonic',
    folderName: 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11',
    sizeMB: 123,
    languages: ['ja-JP', 'en-US', 'ko-KR', 'ru-RU'],
    langSummary: '日语 / 英语 / 韩语 / 俄语 / 法德西等 31 语种（44.1kHz 清透无电流音）',
    license: 'OpenRAIL-M / MIT 免费开源',
    downloadUrl:
      'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2',
    sha256: '82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427',
    defaultSid: 1,
    speakers: [
      { sid: 0, label: '温柔女声 F1' },
      { sid: 1, label: '清亮女声 F2（推荐）' },
      { sid: 2, label: '知性女声 F3' },
      { sid: 5, label: '沉稳男声 M1' },
      { sid: 6, label: '清朗男声 M2' },
    ],
  },
  {
    id: 'kokoro-zh-en',
    name: '中文普通话语音包（Kokoro-82M INT8 · 仅学中文时可选）',
    shortName: 'Kokoro 中文包',
    engine: 'kokoro',
    folderName: 'kokoro-int8-multi-lang-v1_1',
    sizeMB: 140,
    languages: ['zh-CN', 'en-US'],
    langSummary: '国内学外语无需下载（INT8 量化中文偶有轻微底噪，已下载可随时删除释放空间）',
    license: 'Apache-2.0 开源',
    downloadUrl:
      'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2',
    sha256: '259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c',
    defaultSid: 48,
    speakers: [
      { sid: 48, label: '温润女声 (默认 #48)' },
      { sid: 45, label: '清澈女声 (#45)' },
      { sid: 50, label: '知性女声 (#50)' },
      { sid: 58, label: '沉稳男声 (#58)' },
      { sid: 60, label: '清朗男声 (#60)' },
      { sid: 0, label: '自然英文女声 (#0)' },
    ],
  },
];

interface LoadedTtsEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tts: any;
  idleTimer: NodeJS.Timeout | null;
}

const IDLE_UNLOAD_MS = 120_000; // Auto-free RAM after 2 minutes idle

function splitLocalPauseSegments(text: string): Array<{ text: string; pauseAfterMs: number }> {
  const src = (text || '').trim();
  if (!src) return [];
  const pauseRe = /([・·•／/｜|]+|[—…]+)/g;
  const out: Array<{ text: string; pauseAfterMs: number }> = [];
  let cursor = 0;
  for (const m of src.matchAll(pauseRe)) {
    const idx = m.index ?? 0;
    const part = src.slice(cursor, idx).trim();
    const sym = m[1];
    const pauseMs = /[—…]/.test(sym) ? 460 : 380;
    if (part && /[\p{L}\p{N}]/u.test(part)) {
      out.push({ text: part, pauseAfterMs: pauseMs });
    }
    cursor = idx + sym.length;
  }
  const tail = src.slice(cursor).trim();
  if (tail && /[\p{L}\p{N}]/u.test(tail)) {
    out.push({ text: tail, pauseAfterMs: 0 });
  } else if (out.length > 0) {
    out[out.length - 1].pauseAfterMs = 0;
  }
  return out.length ? out : [{ text: src, pauseAfterMs: 0 }];
}

function trimEdgeSilenceAndFade(samples: Float32Array, sampleRate: number, threshold = 0.006, padMs = 55): Float32Array {
  let start = 0;
  let end = samples.length - 1;
  while (start < end && Math.abs(samples[start]) < threshold) start++;
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  if (end <= start) return samples;
  const pad = Math.round((sampleRate * padMs) / 1000);
  const s = Math.max(0, start - pad);
  const e = Math.min(samples.length, end + pad);
  const clipped = new Float32Array(samples.subarray(s, e));
  // Normalize overly quiet short diffusion segments gently so every vowel in `あ・い・う・え・お` stays even
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < clipped.length; i++) {
    const v = Math.abs(clipped[i]);
    if (v > peak) peak = v;
    sumSq += clipped[i] * clipped[i];
  }
  const rms = Math.sqrt(sumSq / Math.max(1, clipped.length));
  if (rms > 0.0005 && rms < 0.045 && peak > 0.002) {
    const gain = Math.min(4.5, Math.min(0.82 / peak, 0.085 / rms));
    for (let i = 0; i < clipped.length; i++) {
      clipped[i] = Math.max(-0.96, Math.min(0.96, clipped[i] * gain));
    }
  }
  // 5ms smooth fade-in / fade-out prevents clicks when concatenating paused syllables
  const fadeLen = Math.min(Math.round(sampleRate * 0.005), Math.floor(clipped.length / 4));
  for (let i = 0; i < fadeLen; i++) {
    const gain = i / fadeLen;
    clipped[i] *= gain;
    clipped[clipped.length - 1 - i] *= gain;
  }
  return clipped;
}

function stabilizeShortUtterance(text: string, engine: 'kokoro' | 'supertonic', lang?: string): string {
  const t = text.trim();
  if (!t || engine !== 'supertonic') return t;
  // Supertonic 3 diffusion can occasionally under-voice bare 1-2 character inputs without terminal punctuation
  // (e.g. `あ` -> rms 0.002 vs `あ。` -> rms 0.077). Appending a quiet period stabilizes pronunciation!
  if (t.length <= 2 && !/[。！？.!?]$/.test(t)) {
    return (lang || '').toLowerCase().startsWith('ja') ? `${t}。` : `${t}.`;
  }
  return t;
}

function encodeFloat32ToWavBuffer(samples: Float32Array, sampleRate: number): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), offset);
    offset += 2;
  }
  return buf;
}

function getDirSizeBytes(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += getDirSizeBytes(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function findPackRoot(baseDir: string, spec: LocalTtsPackSpec): string | null {
  const direct = path.join(baseDir, spec.folderName);
  const candidates = [direct];
  if (fs.existsSync(baseDir)) {
    for (const ent of fs.readdirSync(baseDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const full = path.join(baseDir, ent.name);
      if (!candidates.includes(full)) candidates.push(full);
    }
  }
  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue;
    if (spec.engine === 'kokoro') {
      const hasModel = fs.existsSync(path.join(dir, 'model.int8.onnx')) || fs.existsSync(path.join(dir, 'model.onnx'));
      if (hasModel && fs.existsSync(path.join(dir, 'voices.bin')) && fs.existsSync(path.join(dir, 'tokens.txt'))) {
        return dir;
      }
    } else if (spec.engine === 'supertonic') {
      const hasDur =
        fs.existsSync(path.join(dir, 'duration_predictor.int8.onnx')) ||
        fs.existsSync(path.join(dir, 'duration_predictor.onnx'));
      if (hasDur && fs.existsSync(path.join(dir, 'tts.json')) && fs.existsSync(path.join(dir, 'voice.bin'))) {
        return dir;
      }
    }
  }
  return null;
}

export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const rs = fs.createReadStream(filePath);
    rs.on('data', (chunk) => hash.update(chunk));
    rs.on('error', reject);
    rs.on('end', () => resolve(hash.digest('hex').toLowerCase()));
  });
}

export function validateTarArchiveEntries(entries: string[]): { ok: boolean; error?: string } {
  for (const rawLine of entries) {
    const line = String(rawLine || '').trim();
    if (!line) continue;

    // Inspect verbose `tar -tv` mode flags: only regular files ('-') and directories ('d') are allowed
    const verboseMatch = line.match(/^([-dlhcbps])([rwxstST-]{9,})\s+/);
    let entryPath = line;
    if (verboseMatch) {
      const typeFlag = verboseMatch[1];
      if (typeFlag !== '-' && typeFlag !== 'd') {
        return { ok: false, error: `安全拦截：语音包压缩档包含非法链接或特殊文件条目（${typeFlag}）` };
      }
      // Split after the first 8 whitespace-separated header fields in verbose output if present
      const parts = line.split(/\s+/);
      entryPath = parts.length >= 9 ? parts.slice(8).join(' ') : line;
    }

    if (entryPath.includes('\0') || /\s->\s/.test(entryPath)) {
      return { ok: false, error: '安全拦截：语音包压缩档包含链接跳转或非法字符' };
    }
    if (entryPath.startsWith('/') || entryPath.startsWith('\\') || /^[a-zA-Z]:/.test(entryPath)) {
      return { ok: false, error: `安全拦截：压缩包内包含绝对路径条目（${entryPath}）` };
    }
    const segments = entryPath.split(/[\\/]+/);
    if (segments.some((seg) => seg === '..')) {
      return { ok: false, error: `安全拦截：压缩包内包含路径穿越条目（${entryPath}）` };
    }
  }
  return { ok: true };
}

function listTarEntries(archivePath: string, verbose: boolean): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const tarBin = process.platform === 'win32' ? 'tar.exe' : 'tar';
    const flag = verbose ? '-tvjf' : '-tjf';
    const child = spawn(tarBin, [flag, archivePath], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve(stdout.split(/\r?\n/));
      else reject(new Error(`校验语音包清单失败 (code ${code})：${stderr.slice(0, 200)}`));
    });
  });
}

async function extractTarBz2(archivePath: string, targetDir: string): Promise<void> {
  // Inspect archive contents BEFORE extracting anything to disk
  const [verboseLines, plainLines] = await Promise.all([
    listTarEntries(archivePath, true),
    listTarEntries(archivePath, false),
  ]);
  const vCheck = validateTarArchiveEntries(verboseLines);
  if (!vCheck.ok) throw new Error(vCheck.error || '压缩包安全检查未通过');
  const pCheck = validateTarArchiveEntries(plainLines);
  if (!pCheck.ok) throw new Error(pCheck.error || '压缩包路径安全检查未通过');

  return new Promise((resolve, reject) => {
    fs.mkdirSync(targetDir, { recursive: true });
    const tarBin = process.platform === 'win32' ? 'tar.exe' : 'tar';
    const child = spawn(tarBin, ['-xjf', archivePath, '-C', targetDir], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`解压语音包失败 (code ${code})：${stderr.slice(0, 200)}`));
    });
  });
}

function mapLangToSupertonic(lang?: string): string {
  const low = (lang || 'en').toLowerCase();
  if (low.startsWith('ja')) return 'ja';
  if (low.startsWith('ko')) return 'ko';
  if (low.startsWith('ru')) return 'ru';
  if (low.startsWith('fr')) return 'fr';
  if (low.startsWith('de')) return 'de';
  if (low.startsWith('es')) return 'es';
  if (low.startsWith('en')) return 'en';
  return 'en';
}

export class LocalTtsManager {
  private readonly getDataDir: () => string;
  private readonly onProgress?: (payload: { packId: LocalTtsPackId; progress: number; statusText: string; installing: boolean }) => void;
  private loaded = new Map<LocalTtsPackId, LoadedTtsEntry>();
  private loading = new Map<LocalTtsPackId, Promise<unknown>>();
  private activeDownloads = new Map<LocalTtsPackId, { abort: AbortController; progress: number; statusText: string }>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private sdkCache: any = null;
  private sdkLoadError: string | null = null;

  constructor(
    getDataDir: () => string,
    onProgress?: (payload: { packId: LocalTtsPackId; progress: number; statusText: string; installing: boolean }) => void
  ) {
    this.getDataDir = getDataDir;
    this.onProgress = onProgress;
  }

  getModelsRoot(): string {
    const dir = path.join(this.getDataDir(), 'tts-models');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  getCacheRoot(): string {
    const dir = path.join(this.getDataDir(), 'tts-cache');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private loadSdk(): any {
    if (this.sdkCache) return this.sdkCache;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      this.sdkCache = require('sherpa-onnx-node');
      this.sdkLoadError = null;
      return this.sdkCache;
    } catch (err) {
      this.sdkLoadError = err instanceof Error ? err.message : String(err);
      throw new Error(`本地神经语音推理库加载失败：${this.sdkLoadError}`);
    }
  }

  isRuntimeAvailable(): { ok: boolean; error?: string } {
    try {
      this.loadSdk();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  listPacks(): LocalTtsPackStatus[] {
    const root = this.getModelsRoot();
    return LOCAL_TTS_PACKS.map((spec) => {
      const foundDir = findPackRoot(root, spec);
      const dl = this.activeDownloads.get(spec.id);
      const installed = Boolean(foundDir);
      return {
        ...spec,
        installed,
        installing: Boolean(dl),
        progress: dl ? dl.progress : installed ? 100 : 0,
        statusText: dl ? dl.statusText : installed ? '已就绪（离线可用）' : '未下载',
        diskSizeMB: foundDir ? Math.round((getDirSizeBytes(foundDir) / (1024 * 1024)) * 10) / 10 : undefined,
        modelDir: foundDir || path.join(root, spec.folderName),
      };
    });
  }

  private emitProgress(packId: LocalTtsPackId, progress: number, statusText: string, installing: boolean) {
    const dl = this.activeDownloads.get(packId);
    if (dl) {
      dl.progress = progress;
      dl.statusText = statusText;
    }
    this.onProgress?.({ packId, progress, statusText, installing });
  }

  cancelDownload(packId: LocalTtsPackId): void {
    const dl = this.activeDownloads.get(packId);
    if (dl) {
      dl.abort.abort();
      this.activeDownloads.delete(packId);
      this.emitProgress(packId, 0, '已取消下载', false);
    }
  }

  async downloadPack(packId: LocalTtsPackId): Promise<{ ok: boolean; error?: string }> {
    const spec = LOCAL_TTS_PACKS.find((p) => p.id === packId);
    if (!spec) return { ok: false, error: '未知的语音包 ID' };
    if (this.activeDownloads.has(packId)) {
      return { ok: false, error: '该语音包正在下载中，请稍候。' };
    }

    const abort = new AbortController();
    this.activeDownloads.set(packId, { abort, progress: 1, statusText: '正在连接国内高速镜像源...' });
    this.emitProgress(packId, 1, '正在连接国内高速镜像源...', true);

    const modelsRoot = this.getModelsRoot();
    const tmpArchive = path.join(modelsRoot, `.download-${spec.id}-${Date.now()}.tar.bz2`);

    try {
      let resp: Response | null = null;
      let activeMirrorLabel = '';
      let lastConnectErr = '';

      for (const mirror of CHINA_MIRROR_SOURCES) {
        if (abort.signal.aborted) break;
        const candidateUrl = mirror.buildUrl(spec.downloadUrl);
        this.emitProgress(packId, 2, `正在连接 ${mirror.label}...`, true);
        const connectCtrl = new AbortController();
        const onUserAbort = () => connectCtrl.abort();
        abort.signal.addEventListener('abort', onUserAbort, { once: true });
        const connectTimer = setTimeout(() => connectCtrl.abort(), 14_000);
        try {
          const r = await fetch(candidateUrl, {
            signal: connectCtrl.signal,
            redirect: 'follow',
            headers: { 'User-Agent': 'ShuQian-StudyApp/2.2' },
          });
          clearTimeout(connectTimer);
          abort.signal.removeEventListener('abort', onUserAbort);
          const ct = (r.headers.get('content-type') || '').toLowerCase();
          if (r.ok && r.body && !ct.includes('text/html')) {
            resp = r;
            activeMirrorLabel = mirror.label;
            break;
          }
          lastConnectErr = `${mirror.label} HTTP ${r.status}`;
        } catch (err) {
          clearTimeout(connectTimer);
          abort.signal.removeEventListener('abort', onUserAbort);
          if (abort.signal.aborted) throw err;
          lastConnectErr = `${mirror.label} 连接超时`;
        }
      }

      if (!resp || !resp.body) {
        throw new Error(`所有镜像均暂不可达（${lastConnectErr}），可点击「手动导入 .tar.bz2」离线安装`);
      }

      const totalBytes = Number(resp.headers.get('content-length') || '0') || spec.sizeMB * 1024 * 1024;
      let received = 0;
      let lastEmitAt = 0;
      const startAt = Date.now();

      const ws = fs.createWriteStream(tmpArchive);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nodeReadable = Readable.fromWeb(resp.body as any);

      nodeReadable.on('data', (chunk: Buffer) => {
        received += chunk.length;
        const now = Date.now();
        if (now - lastEmitAt > 250) {
          lastEmitAt = now;
          const pct = Math.min(88, Math.max(2, Math.round((received / Math.max(1, totalBytes)) * 88)));
          const mbDone = (received / (1024 * 1024)).toFixed(1);
          const mbAll = (totalBytes / (1024 * 1024)).toFixed(0);
          const elapsedSec = Math.max(0.5, (now - startAt) / 1000);
          const speedMBs = (received / (1024 * 1024) / elapsedSec).toFixed(1);
          this.emitProgress(packId, pct, `${activeMirrorLabel} · ${mbDone} / ${mbAll} MB (${speedMBs} MB/s)`, true);
        }
      });

      await pipeline(nodeReadable, ws, { signal: abort.signal });

      const stat = fs.statSync(tmpArchive);
      if (stat.size < 1024 * 1024) {
        throw new Error('下载的文件体积异常（可能被网络拦截），建议改用浏览器下载后点击「导入本地包」。');
      }

      this.emitProgress(packId, 90, '正在校验语音包 SHA-256 完整性...', true);
      const actualSha = await computeFileSha256(tmpArchive);
      if (actualSha !== spec.sha256.toLowerCase()) {
        throw new Error('语音包 SHA-256 校验失败（镜像文件可能损坏或被篡改），已终止安装。');
      }

      this.emitProgress(packId, 93, '校验通过，正在解压神经语音模型...', true);
      await extractTarBz2(tmpArchive, modelsRoot);
      try { fs.rmSync(tmpArchive, { force: true }); } catch { /* ignore */ }

      const found = findPackRoot(modelsRoot, spec);
      if (!found) {
        throw new Error('解压完成但未检测到完整 ONNX 模型文件，请检查压缩包完整性。');
      }

      this.unloadPack(packId);
      this.activeDownloads.delete(packId);
      this.emitProgress(packId, 100, '已就绪（离线可用）', false);
      return { ok: true };
    } catch (err) {
      try { fs.rmSync(tmpArchive, { force: true }); } catch { /* ignore */ }
      this.activeDownloads.delete(packId);
      const aborted = abort.signal.aborted;
      const msg = aborted ? '已取消下载' : err instanceof Error ? err.message : String(err);
      this.emitProgress(packId, 0, aborted ? '已取消' : `失败：${msg}`, false);
      return { ok: false, error: msg };
    }
  }

  async importPackArchive(packId: LocalTtsPackId, archivePath: string): Promise<{ ok: boolean; error?: string }> {
    const spec = LOCAL_TTS_PACKS.find((p) => p.id === packId);
    if (!spec) return { ok: false, error: '未知的语音包 ID' };
    if (!fs.existsSync(archivePath)) return { ok: false, error: '所选文件不存在' };
    if (this.activeDownloads.has(packId)) {
      return { ok: false, error: '该语音包正在下载或导入中，请等待完成或先取消后再导入。' };
    }

    const modelsRoot = this.getModelsRoot();
    this.activeDownloads.set(packId, {
      abort: new AbortController(),
      progress: 50,
      statusText: '正在解压本地语音包...',
    });
    this.emitProgress(packId, 50, '正在解压本地语音包...', true);

    try {
      await extractTarBz2(archivePath, modelsRoot);
      const found = findPackRoot(modelsRoot, spec);
      if (!found) {
        throw new Error(`解压后未找到 ${spec.shortName} 所需的 ONNX 模型文件，请确认选择了对应的官方 .tar.bz2 压缩包。`);
      }
      this.unloadPack(packId);
      this.activeDownloads.delete(packId);
      this.emitProgress(packId, 100, '已就绪（离线可用）', false);
      return { ok: true };
    } catch (err) {
      this.activeDownloads.delete(packId);
      const msg = err instanceof Error ? err.message : String(err);
      this.emitProgress(packId, 0, `导入失败：${msg}`, false);
      return { ok: false, error: msg };
    }
  }

  unloadPack(packId: LocalTtsPackId): void {
    const entry = this.loaded.get(packId);
    if (entry) {
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      this.loaded.delete(packId);
    }
  }

  unloadAll(): void {
    for (const id of [...this.loaded.keys()]) {
      this.unloadPack(id);
    }
  }

  deletePack(packId: LocalTtsPackId): { ok: boolean; error?: string } {
    const spec = LOCAL_TTS_PACKS.find((p) => p.id === packId);
    if (!spec) return { ok: false, error: '未知语音包' };
    this.cancelDownload(packId);
    this.unloadPack(packId);
    const root = this.getModelsRoot();
    const found = findPackRoot(root, spec);
    if (found) {
      try {
        fs.rmSync(found, { recursive: true, force: true });
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }
    this.emitProgress(packId, 0, '未下载', false);
    return { ok: true };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async ensureLoaded(packId: LocalTtsPackId): Promise<any> {
    const existing = this.loaded.get(packId);
    if (existing) {
      if (existing.idleTimer) clearTimeout(existing.idleTimer);
      existing.idleTimer = setTimeout(() => this.unloadPack(packId), IDLE_UNLOAD_MS);
      return existing.tts;
    }

    const inFlight = this.loading.get(packId);
    if (inFlight) return inFlight;

    const spec = LOCAL_TTS_PACKS.find((p) => p.id === packId);
    if (!spec) throw new Error('未知语音包');
    const dir = findPackRoot(this.getModelsRoot(), spec);
    if (!dir) throw new Error(`尚未下载「${spec.shortName}」，请先在设置中下载后再使用本地自然朗读。`);

    const sdk = this.loadSdk();
    const threads = Math.max(1, Math.min(4, Math.floor((os.cpus()?.length || 4) / 2)));

    const createPromise = (async () => {
      let config: Record<string, unknown>;
      if (spec.engine === 'kokoro') {
        const modelFile = fs.existsSync(path.join(dir, 'model.int8.onnx'))
          ? path.join(dir, 'model.int8.onnx')
          : path.join(dir, 'model.onnx');
        // Prefer US English + Chinese lexicons (avoid duplicate US/GB English conflicts)
        const preferredLex = ['lexicon-us-en.txt', 'lexicon-zh.txt']
          .map((f) => path.join(dir, f))
          .filter((fp) => fs.existsSync(fp));
        const lexicons = preferredLex.length
          ? preferredLex
          : fs
              .readdirSync(dir)
              .filter((f) => /^lexicon-.*\.txt$/i.test(f))
              .sort()
              .map((f) => path.join(dir, f));
        const ruleFsts = ['phone-zh.fst', 'date-zh.fst', 'number-zh.fst']
          .map((f) => path.join(dir, f))
          .filter((fp) => fs.existsSync(fp));
        const dataDir = path.join(dir, 'espeak-ng-data');
        config = {
          model: {
            kokoro: {
              model: modelFile,
              voices: path.join(dir, 'voices.bin'),
              tokens: path.join(dir, 'tokens.txt'),
              ...(lexicons.length ? { lexicon: lexicons.join(',') } : {}),
              ...(fs.existsSync(dataDir) && !lexicons.length ? { dataDir } : {}),
            },
            debug: false,
            numThreads: threads,
            provider: 'cpu',
          },
          ...(ruleFsts.length ? { ruleFsts: ruleFsts.join(',') } : {}),
          maxNumSentences: 1,
        };
      } else {
        const pick = (int8Name: string, fpName: string) =>
          fs.existsSync(path.join(dir, int8Name)) ? path.join(dir, int8Name) : path.join(dir, fpName);
        config = {
          model: {
            supertonic: {
              durationPredictor: pick('duration_predictor.int8.onnx', 'duration_predictor.onnx'),
              textEncoder: pick('text_encoder.int8.onnx', 'text_encoder.onnx'),
              vectorEstimator: pick('vector_estimator.int8.onnx', 'vector_estimator.onnx'),
              vocoder: pick('vocoder.int8.onnx', 'vocoder.onnx'),
              ttsJson: path.join(dir, 'tts.json'),
              unicodeIndexer: path.join(dir, 'unicode_indexer.bin'),
              voiceStyle: path.join(dir, 'voice.bin'),
            },
            debug: false,
            numThreads: threads,
            provider: 'cpu',
          },
          maxNumSentences: 1,
        };
      }

      const tts = await sdk.OfflineTts.createAsync(config);
      const entry: LoadedTtsEntry = {
        tts,
        idleTimer: setTimeout(() => this.unloadPack(packId), IDLE_UNLOAD_MS),
      };
      this.loaded.set(packId, entry);
      return tts;
    })();

    this.loading.set(packId, createPromise);
    try {
      return await createPromise;
    } finally {
      this.loading.delete(packId);
    }
  }

  async synthesize(params: {
    packId: LocalTtsPackId;
    text: string;
    lang?: string;
    speed?: number;
    sid?: number;
  }): Promise<{ ok: boolean; wavBase64?: string; sampleRate?: number; durationSec?: number; error?: string }> {
    const clean = (params.text || '').trim();
    if (!clean || !/[\p{L}\p{N}]/u.test(clean)) return { ok: false, error: '朗读文本为空' };

    const spec = LOCAL_TTS_PACKS.find((p) => p.id === params.packId);
    if (!spec) return { ok: false, error: '未知本地语音包' };

    try {
      const sdk = this.loadSdk();
      const tts = await this.ensureLoaded(params.packId);
      const speed = Math.max(0.45, Math.min(2.0, Number(params.speed) || 1.0));
      let sid = typeof params.sid === 'number' && !Number.isNaN(params.sid) ? params.sid : spec.defaultSid;
      // On Kokoro multi-lang v1.1, speakers 0..2 are native English and 3..102 are Chinese.
      // Automatically route English text to a native English speaker when a Chinese sid is selected.
      if (spec.engine === 'kokoro' && (params.lang || '').toLowerCase().startsWith('en') && sid >= 3) {
        sid = 0;
      }

      const genConfig =
        spec.engine === 'supertonic'
          ? new sdk.GenerationConfig({
              sid,
              speed,
              numSteps: 8,
              extra: { lang: mapLangToSupertonic(params.lang) },
            })
          : new sdk.GenerationConfig({
              sid,
              speed,
              silenceScale: 0.2,
            });

      // CRITICAL for Electron (Chromium V8 Sandbox / Memory Cage):
      // enableExternalBuffer MUST be false, otherwise V8 rejects external C++ ArrayBuffers with "TTS settlement failed".
      const pauseSegments = splitLocalPauseSegments(clean);
      let finalSamples: Float32Array;
      let sampleRate = 0;

      if (pauseSegments.length <= 1) {
        const piece = stabilizeShortUtterance(pauseSegments[0]?.text || clean, spec.engine, params.lang);
        const audio = await tts.generateAsync({
          text: piece,
          enableExternalBuffer: false,
          generationConfig: genConfig,
        });
        if (!audio?.samples?.length || !audio.sampleRate) {
          return { ok: false, error: '本地神经模型未生成有效音频' };
        }
        sampleRate = audio.sampleRate;
        finalSamples = trimEdgeSilenceAndFade(audio.samples, sampleRate, 0.004, 90);
      } else {
        const pieces: Array<{ samples: Float32Array; pauseAfterMs: number }> = [];
        for (const seg of pauseSegments) {
          const piece = stabilizeShortUtterance(seg.text, spec.engine, params.lang);
          const audio = await tts.generateAsync({
            text: piece,
            enableExternalBuffer: false,
            generationConfig: genConfig,
          });
          if (!audio?.samples?.length || !audio.sampleRate) continue;
          if (!sampleRate) sampleRate = audio.sampleRate;
          pieces.push({
            samples: trimEdgeSilenceAndFade(audio.samples, audio.sampleRate, 0.006, 55),
            pauseAfterMs: seg.pauseAfterMs,
          });
        }
        if (!pieces.length || !sampleRate) {
          return { ok: false, error: '本地神经模型未生成有效音频' };
        }
        let totalLen = 0;
        for (const p of pieces) {
          totalLen += p.samples.length + Math.round((sampleRate * p.pauseAfterMs) / 1000);
        }
        finalSamples = new Float32Array(totalLen);
        let cursor = 0;
        for (const p of pieces) {
          finalSamples.set(p.samples, cursor);
          cursor += p.samples.length + Math.round((sampleRate * p.pauseAfterMs) / 1000);
        }
      }

      const wav = encodeFloat32ToWavBuffer(finalSamples, sampleRate);
      return {
        ok: true,
        wavBase64: wav.toString('base64'),
        sampleRate,
        durationSec: Math.round((finalSamples.length / sampleRate) * 100) / 100,
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  // Persistent Disk Audio Cache for Plan B Cloud TTS (zero repeated quota burn!)
  private cacheFilePath(key: string): string {
    const hash = crypto.createHash('sha256').update(key).digest('hex').slice(0, 28);
    return path.join(this.getCacheRoot(), `${hash}.json`);
  }

  private cacheIndex: Map<string, { full: string; mtime: number; size: number }> | null = null;
  private cacheIndexRoot = '';

  private ensureCacheIndex(root: string): Map<string, { full: string; mtime: number; size: number }> {
    if (this.cacheIndex && this.cacheIndexRoot === root) {
      return this.cacheIndex;
    }
    const next = new Map<string, { full: string; mtime: number; size: number }>();
    try {
      for (const f of fs.readdirSync(root)) {
        if (!f.endsWith('.json')) continue;
        const full = path.join(root, f);
        try {
          const st = fs.statSync(full);
          next.set(full, { full, mtime: st.mtimeMs, size: st.size });
        } catch {
          // Ignore transient vanished file
        }
      }
    } catch {
      // Directory may not exist yet
    }
    this.cacheIndex = next;
    this.cacheIndexRoot = root;
    return next;
  }

  readCache(key: string): { base64: string; mime: string } | null {
    try {
      const root = this.getCacheRoot();
      const fp = this.cacheFilePath(key);
      if (!fs.existsSync(fp)) return null;
      const parsed = JSON.parse(fs.readFileSync(fp, 'utf-8')) as { base64?: string; mime?: string };
      if (!parsed.base64 || !parsed.mime) return null;
      // Refresh mtime for LRU in both fs and in-memory index
      const now = new Date();
      fs.utimesSync(fp, now, now);
      const idx = this.ensureCacheIndex(root);
      const existing = idx.get(fp);
      if (existing) {
        existing.mtime = now.getTime();
      } else {
        const size = fs.statSync(fp).size;
        idx.set(fp, { full: fp, mtime: now.getTime(), size });
      }
      return { base64: parsed.base64, mime: parsed.mime };
    } catch {
      return null;
    }
  }

  writeCache(key: string, base64: string, mime: string): void {
    try {
      const root = this.getCacheRoot();
      const fp = this.cacheFilePath(key);
      const payload = JSON.stringify({ base64, mime, savedAt: Date.now() });
      fs.writeFileSync(fp, payload, 'utf-8');
      const idx = this.ensureCacheIndex(root);
      idx.set(fp, {
        full: fp,
        mtime: Date.now(),
        size: Buffer.byteLength(payload, 'utf8'),
      });
      // Prune in-memory LRU index only when exceeding 180 clips (avoids full-dir readdir/stat per write)
      if (idx.size > 180) {
        const sorted = Array.from(idx.values()).sort((a, b) => b.mtime - a.mtime);
        for (const stale of sorted.slice(180)) {
          idx.delete(stale.full);
          try { fs.rmSync(stale.full, { force: true }); } catch { /* ignore */ }
        }
      }
    } catch {
      // Cache write failure is non-fatal
    }
  }

  getCacheStats(): { count: number; sizeMB: number } {
    try {
      const root = this.getCacheRoot();
      const idx = this.ensureCacheIndex(root);
      let bytes = 0;
      for (const entry of idx.values()) bytes += entry.size;
      return { count: idx.size, sizeMB: Math.round((bytes / (1024 * 1024)) * 10) / 10 };
    } catch {
      return { count: 0, sizeMB: 0 };
    }
  }

  clearCache(): { ok: boolean } {
    try {
      const root = this.getCacheRoot();
      for (const f of fs.readdirSync(root)) {
        if (f.endsWith('.json')) fs.rmSync(path.join(root, f), { force: true });
      }
      if (this.cacheIndex && this.cacheIndexRoot === root) {
        this.cacheIndex.clear();
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }
}
