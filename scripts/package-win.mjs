#!/usr/bin/env node
/**
 * 密令 · 打包 Windows x64 便携版（免安装）
 * 产物：release/密令-Windows-1.0.0/ 与 release/密令-Windows-1.0.0-x64.zip
 * 说明：仅用纯 JS 的 resedit 写入图标与版本信息，无需 Wine，可在 Linux 上完成。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { packager } from '@electron/packager';
import * as ResEdit from 'resedit';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const ELECTRON_VERSION = String(pkg.devDependencies.electron).replace(/^[^\d]*/, '');
const RELEASE_DIR = path.join(ROOT, 'release');
const TMP_OUT = path.join(ROOT, '.pack-win');
const FINAL_NAME = `密令-Windows-${VERSION}`;
const FINAL_DIR = path.join(RELEASE_DIR, FINAL_NAME);

function log(...args) {
  console.log('[package-win]', ...args);
}

function run(cmd, args, options = {}) {
  execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...options });
}

/** 补充 packager 不支持的版权字段（resedit 纯 JS 写入 PE 资源，无需 Wine）。 */
function patchExeMetadata(exePath) {
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
  const resources = ResEdit.NtExecutableResource.from(exe);
  const [versionInfo] = ResEdit.Resource.VersionInfo.fromEntries(resources.entries);
  if (!versionInfo) return;
  const copyright = 'Copyright © 2026 sky小羲';
  for (const lang of versionInfo.getAllLanguagesForStringValues()) {
    versionInfo.setStringValues(lang, {
      CompanyName: 'sky小羲',
      FileDescription: '密令 · 离线 TOTP 验证器',
      InternalName: 'MiLing',
      LegalCopyright: copyright,
      OriginalFilename: 'MiLing.exe',
      ProductName: '密令',
    });
  }
  versionInfo.outputToResourceEntries(resources.entries);
  resources.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    throw new Error('缺少 dist/index.html，请先执行 npm run build');
  }
  if (!fs.existsSync(path.join(ROOT, 'build', 'icon.ico'))) {
    throw new Error('缺少 build/icon.ico，请先准备应用图标');
  }

  fs.rmSync(TMP_OUT, { recursive: true, force: true });
  fs.mkdirSync(TMP_OUT, { recursive: true });

  log(`Electron ${ELECTRON_VERSION} · 目标 win32 x64`);
  const appPaths = await packager({
    dir: ROOT,
    out: TMP_OUT,
    name: 'MiLing',
    executableName: 'MiLing',
    appVersion: VERSION,
    buildVersion: VERSION,
    platform: 'win32',
    arch: 'x64',
    electronVersion: ELECTRON_VERSION,
    icon: path.join(ROOT, 'build', 'icon.ico'),
    asar: true,
    overwrite: true,
    prune: false,
    ignore: [
      /^\/node_modules($|\/)/,
      /^\/android($|\/)/,
      /^\/src($|\/)/,
      /^\/public($|\/)/,
      /^\/design($|\/)/,
      /^\/assets($|\/)/,
      /^\/scripts($|\/)/,
      /^\/release($|\/)/,
      /^\/\.pack-win($|\/)/,
      /^\/index\.html$/,
      /^\/vite\.config\.ts$/,
      /^\/tsconfig\.json$/,
      /^\/package-lock\.json$/,
      /^\/README.*\.md$/,
      /^\/\.gitignore$/,
      /^\/build\/icon\.(ico|svg)$/,
      /^\/build\/.*\.(svg|map)$/,
    ],
    win32metadata: {
      CompanyName: 'sky小羲',
      FileDescription: '密令 · 离线 TOTP 验证器',
      ProductName: '密令',
      InternalName: 'MiLing',
      OriginalFilename: 'MiLing.exe',
      ShortCutName: '密令',
      ApplicationId: 'com.miling.totp',
      LegalCopyright: 'Copyright © 2026 sky小羲',
    },
  });

  const packagedDir = appPaths[0];
  if (!packagedDir || !fs.existsSync(packagedDir)) throw new Error('打包失败：未生成输出目录');
  log('已生成:', packagedDir);

  // 校验 asar 内容：必须含 dist/index.html 与 electron/main.cjs，且不含源码。
  const asar = require('@electron/asar');
  const asarFile = path.join(packagedDir, 'resources', 'app.asar');
  const entries = asar.listPackage(asarFile);
  const mustHave = ['/dist/index.html', '/electron/main.cjs', '/electron/preload.cjs'];
  for (const item of mustHave) {
    if (!entries.includes(item)) throw new Error(`app.asar 缺少 ${item}`);
  }
  const forbidden = entries.filter((item) => item.startsWith('/src/') || item.startsWith('/node_modules/'));
  if (forbidden.length) throw new Error(`app.asar 混入了不应打包的内容：${forbidden[0]}`);

  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  fs.rmSync(FINAL_DIR, { recursive: true, force: true });
  fs.cpSync(packagedDir, FINAL_DIR, { recursive: true });
  patchExeMetadata(path.join(FINAL_DIR, 'MiLing.exe'));
  log('已写入图标与版本信息');

  // 附带一份简短的 Windows 使用说明
  const readme = [
    '密令 · 离线 TOTP 验证器（Windows 便携版）',
    '================================================',
    '',
    `版本：${VERSION}（64 位，免安装）`,
    '作者：sky小羲',
    '',
    '启动：双击 MiLing.exe。',
    '数据：全部令牌只保存在本机用户目录的应用数据文件夹中，不联网、不上传。',
    '加密：在「设置 → 主密码保护」中开启后，本地数据用 AES-256-GCM 加密（PBKDF2-SHA256，310,000 次）。',
    '',
    '常用操作',
    '- 点击令牌或按 C：复制当前验证码（30 秒后自动清空剪贴板）',
    '- Ctrl + Shift + L：立即锁定保险库',
    '- 设置 → 导出：生成 .miling 加密备份，可在手机（Android）或另一台电脑上导入',
    '- 设置 → 导入：选择 .miling 文件并输入备份密码，重复令牌会自动跳过',
    '',
    '提示：卸载或迁移前请先导出备份；忘记主密码将无法恢复已加密的令牌。',
    '',
  ].join('\r\n');
  fs.writeFileSync(path.join(FINAL_DIR, '使用说明.txt'), readme, 'utf8');

  const zipPath = path.join(RELEASE_DIR, `${FINAL_NAME}-x64.zip`);
  fs.rmSync(zipPath, { force: true });
  log('压缩为', zipPath);
  const zipArgs = ['-qr', '-9', zipPath, FINAL_NAME];
  const addNote = ['-x', `${FINAL_NAME}/resources/app.asar`];
  run('zip', [...zipArgs, ...addNote], { cwd: RELEASE_DIR });
  // 大文件单独以存储方式追加，减少压缩耗时
  run('zip', ['-q', '-0', zipPath, `${FINAL_NAME}/resources/app.asar`], { cwd: RELEASE_DIR });

  const sizeMB = (fs.statSync(zipPath).size / 1048576).toFixed(1);
  log(`完成：${FINAL_DIR}`);
  log(`压缩包：${zipPath}（${sizeMB} MB）`);
}

main().catch((error) => {
  console.error('[package-win] 失败:', error);
  process.exit(1);
});
