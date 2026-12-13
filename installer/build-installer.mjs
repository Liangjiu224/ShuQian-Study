import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const fwDir = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319';
const cscExe = path.join(fwDir, 'csc.exe');
const wpfDir = path.join(fwDir, 'WPF');

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
const version = pkg.version || '1.0.0';

const buildAssetsDir = path.join(root, 'build-assets');
const releaseDir = path.join(root, 'release');
fs.mkdirSync(buildAssetsDir, { recursive: true });
fs.mkdirSync(releaseDir, { recursive: true });

const icoPath = path.join(buildAssetsDir, 'icon.ico');
const pngPath = path.join(buildAssetsDir, 'icon.png');
const publicPngPath = path.join(root, 'public', 'icon.png');

console.log('[1/6] Generating crisp native Windows icon (icon.ico)...');
const iconToolExe = path.join(releaseDir, 'gen-icon.exe');
execFileSync(
  cscExe,
  [
    '/nologo',
    '/optimize+',
    `/out:${iconToolExe}`,
    `/r:${path.join(fwDir, 'System.Drawing.dll')}`,
    path.join(root, 'installer/gen-icon.cs'),
  ],
  { stdio: 'inherit' }
);
execFileSync(iconToolExe, [icoPath, pngPath, publicPngPath], { stdio: 'inherit' });
fs.rmSync(iconToolExe, { force: true });

console.log('[2/6] Building web bundle & Electron main/preload...');
execSync('cmd /c "npm run build"', { cwd: root, stdio: 'inherit' });

console.log('[3/6] Packaging unpacked Electron Windows application...');
const env = {
  ...process.env,
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  ELECTRON_BUILDER_BINARIES_MIRROR:
    process.env.ELECTRON_BUILDER_BINARIES_MIRROR || 'https://npmmirror.com/mirrors/electron-builder-binaries/',
};
execSync('cmd /c "npx electron-builder --win --dir"', { cwd: root, stdio: 'inherit', env });

const unpackedDir = path.join(releaseDir, 'win-unpacked');
if (!fs.existsSync(path.join(unpackedDir, 'ShuQian.exe'))) {
  throw new Error(`Expected unpacked Electron binary not found in ${unpackedDir}`);
}

console.log('[4/6] Compressing application payload into release/app-payload.zip...');
const payloadZip = path.join(releaseDir, 'app-payload.zip');
if (fs.existsSync(payloadZip)) fs.rmSync(payloadZip, { force: true });
execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-Command',
    `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${unpackedDir.replace(/'/g, "''")}', '${payloadZip.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`,
  ],
  { stdio: 'inherit' }
);

console.log('[5/6] Compiling Crisp High-DPI Clean-Whitespace WPF installer stub...');
const setupCsPath = path.join(root, 'installer/WarmLampSetup.cs');
const setupCsText = fs.readFileSync(setupCsPath, 'utf-8');
const csVerMatch = setupCsText.match(/AppVersion\s*=\s*"([^"]+)"/);
if (csVerMatch && csVerMatch[1] !== version) {
  throw new Error(`Version mismatch: package.json=${version} vs WarmLampSetup.cs=${csVerMatch[1]}`);
}
const stubExe = path.join(releaseDir, 'WarmLampStub.exe');
const journalBgPath = path.join(root, 'public/backgrounds/journal-bookmark.jpg');
const manifestPath = path.join(root, 'installer/app.manifest');
const resourceArgs = [];
if (fs.existsSync(journalBgPath)) {
  resourceArgs.push(`/resource:${journalBgPath},WarmLampJournalBg.jpg`);
}
if (fs.existsSync(icoPath)) {
  resourceArgs.push(`/resource:${icoPath},ShuQianAppIcon.ico`);
}
if (fs.existsSync(pngPath)) {
  resourceArgs.push(`/resource:${pngPath},ShuQianAppIcon.png`);
}
const manifestArgs = fs.existsSync(manifestPath)
  ? [`/win32manifest:${manifestPath}`]
  : [];
execFileSync(
  cscExe,
  [
    '/nologo',
    '/optimize+',
    '/target:winexe',
    `/win32icon:${icoPath}`,
    ...manifestArgs,
    ...resourceArgs,
    `/out:${stubExe}`,
    `/r:${path.join(wpfDir, 'PresentationFramework.dll')}`,
    `/r:${path.join(wpfDir, 'PresentationCore.dll')}`,
    `/r:${path.join(wpfDir, 'WindowsBase.dll')}`,
    `/r:${path.join(fwDir, 'System.Xaml.dll')}`,
    `/r:${path.join(fwDir, 'System.Windows.Forms.dll')}`,
    `/r:${path.join(fwDir, 'System.IO.Compression.dll')}`,
    `/r:${path.join(fwDir, 'System.IO.Compression.FileSystem.dll')}`,
    `/r:${path.join(fwDir, 'Microsoft.CSharp.dll')}`,
    path.join(root, 'installer/WarmLampSetup.cs'),
  ],
  { stdio: 'inherit' }
);

console.log('[6/6] Assembling single-file self-extracting ShuQian-Setup.exe...');
const finalSetupExe = path.join(releaseDir, `ShuQian-Setup-${version}.exe`);
const stubBuf = fs.readFileSync(stubExe);
const payloadOffset = BigInt(stubBuf.length);
const trailer = Buffer.alloc(16);
trailer.writeBigInt64LE(payloadOffset, 0);
trailer.write('WLMPZIP1', 8, 'ascii');

const outStream = fs.createWriteStream(finalSetupExe);
outStream.write(stubBuf);
await new Promise((resolve, reject) => {
  const zipStream = fs.createReadStream(payloadZip);
  zipStream.on('error', reject);
  zipStream.on('end', () => {
    outStream.write(trailer);
    outStream.end(resolve);
  });
  zipStream.pipe(outStream, { end: false });
});

// Cleanup intermediates while keeping win-unpacked for direct testing
fs.rmSync(stubExe, { force: true });
fs.rmSync(payloadZip, { force: true });

const sizeMb = (fs.statSync(finalSetupExe).size / (1024 * 1024)).toFixed(1);
console.log(`\n[SUCCESS] Built modern minimalist Windows installer:`);
console.log(`  -> ${finalSetupExe} (${sizeMb} MB)`);
