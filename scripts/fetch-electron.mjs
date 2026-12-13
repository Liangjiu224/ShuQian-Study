import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const VERSION = '35.2.2';
const FILE_NAME = `electron-v${VERSION}-win32-x64.zip`;
const MIRRORS = [
  `https://cdn.npmmirror.com/binaries/electron/${VERSION}/${FILE_NAME}`,
  `https://mirrors.huaweicloud.com/electron/${VERSION}/${FILE_NAME}`,
];

const root = process.cwd();
const outZip = path.join(root, 'release', FILE_NAME);
const distDir = path.join(root, 'node_modules', 'electron', 'dist');
fs.mkdirSync(path.dirname(outZip), { recursive: true });

function headSize(url) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: 'HEAD' }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return headSize(res.headers.location).then(resolve, reject);
      }
      const len = Number(res.headers['content-length']);
      if (!len) reject(new Error(`No content-length from ${url} (${res.statusCode})`));
      else resolve(len);
    });
    req.on('error', reject);
    req.end();
  });
}

function downloadRange(url, start, end) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { Range: `bytes=${start}-${end}` }, timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return downloadRange(res.headers.location, start, end).then(resolve, reject);
      }
      if (res.statusCode !== 206 && res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} on ${url}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (buf.length !== end - start + 1) {
          reject(new Error(`Short range read: got ${buf.length}, expected ${end - start + 1}`));
        } else {
          resolve(buf);
        }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => {
      req.destroy(new Error('Range timeout'));
    });
    req.on('error', reject);
  });
}

const totalSize = await headSize(MIRRORS[0]);
console.log(`[fetch-electron] Target ${FILE_NAME}: ${(totalSize / 1024 / 1024).toFixed(2)} MB`);

const CHUNK_SIZE = 2 * 1024 * 1024;
const tasks = [];
for (let start = 0; start < totalSize; start += CHUNK_SIZE) {
  const end = Math.min(totalSize - 1, start + CHUNK_SIZE - 1);
  tasks.push({ index: tasks.length, start, end });
}

const fd = fs.openSync(outZip, 'w');
let completed = 0;
let completedBytes = 0;
let cursor = 0;
const t0 = Date.now();

async function worker(workerId) {
  while (true) {
    const idx = cursor++;
    if (idx >= tasks.length) return;
    const { start, end } = tasks[idx];
    let done = false;
    for (let attempt = 0; attempt < 6 && !done; attempt++) {
      const mirror = MIRRORS[(workerId + attempt) % MIRRORS.length];
      try {
        const buf = await downloadRange(mirror, start, end);
        fs.writeSync(fd, buf, 0, buf.length, start);
        completed++;
        completedBytes += buf.length;
        done = true;
        if (completed % 5 === 0 || completed === tasks.length) {
          const dt = (Date.now() - t0) / 1000;
          const speedKb = Math.round(completedBytes / dt / 1024);
          const pct = Math.round((completedBytes / totalSize) * 100);
          console.log(`[fetch-electron] ${pct}% (${completed}/${tasks.length} chunks, ${speedKb} KB/s)`);
        }
      } catch (err) {
        if (attempt === 5) throw err;
      }
    }
  }
}

const CONCURRENCY = 20;
await Promise.all(Array.from({ length: CONCURRENCY }, (_, i) => worker(i)));
fs.closeSync(fd);

const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`[fetch-electron] Downloaded in ${elapsed}s! Extracting to node_modules/electron/dist...`);

if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true });
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${outZip.replace(/'/g, "''")}', '${distDir.replace(/'/g, "''")}')`,
  ],
  { stdio: 'inherit' }
);
fs.writeFileSync(path.join(root, 'node_modules', 'electron', 'path.txt'), 'electron.exe', 'utf-8');
fs.rmSync(outZip, { force: true });

if (!fs.existsSync(path.join(distDir, 'electron.exe'))) {
  throw new Error('electron.exe missing after extraction!');
}
console.log('[fetch-electron] Ready: node_modules/electron/dist/electron.exe');
