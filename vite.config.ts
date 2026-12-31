import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

function walkFiles(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

/**
 * 构建结束后把 dist 内所有静态资源注入 Service Worker 的预缓存列表，
 * 这样网页版第一次打开后即使完全断网也能重新启动。
 */
function injectServiceWorkerPrecache(): Plugin {
  return {
    name: 'miling-sw-precache',
    apply: 'build',
    closeBundle() {
      const outDir = path.resolve(projectRoot, 'dist');
      const swPath = path.join(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const files = walkFiles(outDir)
        .filter((file) => file !== 'sw.js')
        .sort();
      const fingerprint = crypto
        .createHash('sha256')
        .update(files.map((file) => `${file}:${fs.statSync(path.join(outDir, file)).size}`).join('|'))
        .digest('hex')
        .slice(0, 10);
      const source = fs.readFileSync(swPath, 'utf8');
      const next = source
        .replace('/* __PRECACHE_MANIFEST__ */ [\'index.html\', \'manifest.webmanifest\']', JSON.stringify(files))
        .replace("'__BUILD_ID__'", JSON.stringify(fingerprint));
      fs.writeFileSync(swPath, next, 'utf8');
    },
  };
}

/**
 * 在 <head> 最前面插入手表标记脚本。默认 public/watch-flag.js 为空；
 * Wear OS 安装包通过 flavor 资源覆盖同名文件，把它设为 window.__MILING_WEAR__ = true。
 * 用 apply: 'build' 避免开发服务器与 HMR 注入顺序冲突。
 */
function injectWatchFlag(): Plugin {
  return {
    name: 'miling-watch-flag',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const tag = '<script src="./watch-flag.js"></script>';
        if (html.includes(tag)) return html;
        return html.replace(/<head[^>]*>/i, (match) => `${match}\n    ${tag}`);
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), injectWatchFlag(), injectServiceWorkerPrecache()],
  build: {
    outDir: 'dist',
    target: 'es2020',
    assetsInlineLimit: 0,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
