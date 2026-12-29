import { execSync } from 'child_process';
import {
  readFileSync,
  copyFileSync,
  unlinkSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  mkdirSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// Redirect npm cache/logs ra /tmp để tránh EACCES trên ~/.npm (bị root-owned).
const npmCache = '/tmp/dspi-npm-cache';
mkdirSync(npmCache, { recursive: true });
process.env.npm_config_cache = npmCache;

function npm(command) {
  execSync(`npm ${command}`, { stdio: 'inherit' });
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = pkg.version;
const tag = `v${version}`;
const tarball = `dspi-${version}.tgz`;
const latestTarball = 'dspi-latest.tgz';

console.log(`🚀 Releasing ${tag} ...`);

// 1. Build dist (typecheck, build plugins, vp pack)
console.log('🔨 Building...');
npm('run build');

// 2. Pack npm tarball theo trường "files" trong package.json
console.log('📦 Packing...');
npm('pack');

// 3. Copy sang tên cố định dspi-latest.tgz (asset stable cho link latest)
console.log('📋 Copying to dspi-latest.tgz...');
copyFileSync(tarball, latestTarball);

// 4. Lấy release notes từ section [Unreleased] của CHANGELOG.md
const changelog = readFileSync('CHANGELOG.md', 'utf8');
const m = changelog.match(/### \[Unreleased\]\n([\s\S]*?)(?=\n### \[)/);
let notes = m ? m[1].trim() : `Release ${tag}`;
if (!notes) notes = `Release ${tag}`;

const notesDir = mkdtempSync(join(tmpdir(), 'dspi-release-'));
const notesPath = join(notesDir, 'release-notes.md');
writeFileSync(notesPath, notes, 'utf8');

// 5. Tạo (hoặc cập nhật nếu đã tồn tại) GitHub Release, gắn 2 asset, đánh dấu --latest
console.log('🌐 Creating GitHub release...');
try {
  execSync(
    `gh release create ${tag} ${tarball} ${latestTarball} --title "${tag}" --notes-file "${notesPath}" --latest`,
    { stdio: 'inherit' }
  );
} catch {
  console.log('⚠️ Release đã tồn tại, cập nhật asset + notes...');
  execSync(`gh release upload ${tag} ${tarball} ${latestTarball} --clobber`, {
    stdio: 'inherit',
  });
  execSync(`gh release edit ${tag} --title "${tag}" --notes-file "${notesPath}" --latest`, {
    stdio: 'inherit',
  });
}

// 6. Dọn dẹp asset latest tạm (giữ lại tarball versioned)
unlinkSync(latestTarball);
rmSync(notesDir, { recursive: true, force: true });

console.log(`✅ Release ${tag} đã tạo trên GitHub (đánh dấu latest).`);
