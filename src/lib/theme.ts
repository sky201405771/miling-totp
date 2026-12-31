import type { ThemePref } from './types';

export interface UiPrefs {
  theme: ThemePref;
}

const DEFAULT_PREFS: UiPrefs = { theme: 'system' };

export function readUiPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem('miling.prefs.v1');
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const theme = (parsed as { theme?: unknown }).theme;
      if (theme === 'dark' || theme === 'light' || theme === 'system') {
        return { theme };
      }
    }
  } catch {
    /* 忽略损坏的偏好 */
  }
  return { ...DEFAULT_PREFS };
}

export function writeUiPrefs(prefs: UiPrefs): void {
  try {
    localStorage.setItem('miling.prefs.v1', JSON.stringify(prefs));
  } catch {
    /* 偏好写入失败不影响使用 */
  }
}

export function resolveTheme(pref: ThemePref): 'dark' | 'light' {
  if (pref === 'dark' || pref === 'light') return pref;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function applyTheme(theme: 'dark' | 'light'): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#080b11' : '#f2f5f3');
}
