import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
const version = pkg.version || '2.4.0';

console.log('[1/3] Building web bundle & syncing Capacitor Android...');
execSync('cmd /c "npm run cap:sync"', { cwd: root, stdio: 'inherit' });

const gradlew = path.join(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
if (!fs.existsSync(gradlew)) {
  throw new Error('android/gradlew not found. Run `npx cap add android` first.');
}

console.log('[2/3] Compiling signed Android Release APK...');
execFileSync(gradlew, ['assembleRelease', '--no-daemon'], {
  cwd: path.join(root, 'android'),
  stdio: 'inherit',
  shell: true,
});

const apkSrc = path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const releaseDir = path.join(root, 'release');
fs.mkdirSync(releaseDir, { recursive: true });
const apkDest = path.join(releaseDir, `ShuQian-${version}-android.apk`);
fs.copyFileSync(apkSrc, apkDest);
console.log(`[3/3] Built APK -> ${apkDest} (${(fs.statSync(apkDest).size / (1024 * 1024)).toFixed(2)} MB)`);
