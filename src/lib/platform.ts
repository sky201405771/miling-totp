import { Capacitor } from '@capacitor/core';
import { bytesToBase64 } from './vault';

export const CLIPBOARD_CLEAR_MS = 30_000;

export function isElectron(): boolean {
  return Boolean(window.miling?.isDesktop);
}

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

/**
 * 是否运行在圆屏手表模式：
 * 1. Wear OS 安装包注入了 window.__MILING_WEAR__（最可靠）；
 * 2. 调试/预览时可用 ?watch=1 强制进入；
 * 3. 原生安卓下方形小视口兜底（少数安装方式可能拿不到注入脚本）。
 */
export function isWatchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.__MILING_WEAR__ === true) return true;
  try {
    if (new URLSearchParams(window.location.search).get('watch') === '1') return true;
  } catch {
    /* 忽略无法解析的地址 */
  }
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width > 0 && height > 0 && width <= 520 && height <= 520 && Math.abs(width - height) <= 12) {
      return true;
    }
  }
  return false;
}

/** 手机端是否展示「同步到手表」入口：仅 Android 原生；?sync=1 用于浏览器调试预览。 */
export function supportsWatchSyncUi(): boolean {
  if (typeof window !== 'undefined') {
    try {
      if (new URLSearchParams(window.location.search).get('sync') === '1') return true;
    } catch {
      /* 忽略 */
    }
  }
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function legacyCopy(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export interface CopyResult {
  copied: boolean;
  autoClear: boolean;
}

export async function copyToClipboard(
  text: string,
  clearAfterMs = CLIPBOARD_CLEAR_MS,
): Promise<CopyResult> {
  if (window.miling?.isDesktop) {
    const ok = await window.miling.copyText(text, clearAfterMs);
    return { copied: ok, autoClear: ok && clearAfterMs > 0 };
  }

  if (Capacitor.isNativePlatform()) {
    try {
      const { Clipboard } = await import('@capacitor/clipboard');
      await Clipboard.write({ string: text });
      if (clearAfterMs > 0) {
        window.setTimeout(() => {
          void (async () => {
            try {
              const current = await Clipboard.read();
              if (current.value === text) await Clipboard.write({ string: '' });
            } catch {
              /* 应用在后台时系统可能禁止读取剪贴板，跳过自动清除 */
            }
          })();
        }, clearAfterMs);
      }
      return { copied: true, autoClear: clearAfterMs > 0 };
    } catch {
      /* 回退到浏览器接口 */
    }
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else if (!legacyCopy(text)) {
      throw new Error('copy failed');
    }
  } catch {
    if (!legacyCopy(text)) return { copied: false, autoClear: false };
  }

  if (clearAfterMs > 0) {
    window.setTimeout(() => {
      void (async () => {
        try {
          if (!navigator.clipboard?.readText) return;
          const current = await navigator.clipboard.readText();
          if (current === text) await navigator.clipboard.writeText('');
        } catch {
          /* 无剪贴板读取权限时保持原样，避免误清空其他内容 */
        }
      })();
    }, clearAfterMs);
  }
  return { copied: true, autoClear: clearAfterMs > 0 };
}

export interface SaveResult {
  saved: boolean;
  path?: string;
  shared?: boolean;
  canceled?: boolean;
}

export async function saveExportFile(defaultName: string, content: string): Promise<SaveResult> {
  if (window.miling?.isDesktop) {
    const res = await window.miling.saveFile(defaultName, content);
    return { saved: res.saved, path: res.path };
  }

  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const data = bytesToBase64(new TextEncoder().encode(content));
    const written = await Filesystem.writeFile({
      path: defaultName,
      data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: '密令加密备份',
      text: '密令加密备份文件，请在密令中使用相同密码导入。',
      files: [written.uri],
      dialogTitle: '保存或发送加密备份',
    });
    return { saved: true, shared: true };
  }

  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = defaultName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { saved: true };
}

export function timestampForFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}
