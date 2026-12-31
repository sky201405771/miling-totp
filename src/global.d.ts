export {};

export interface MilingBridge {
  isDesktop: true;
  platform: string;
  version: string;
  framelessTitlebar: boolean;
  copyText: (text: string, clearAfterMs: number) => Promise<boolean>;
  saveFile: (defaultName: string, content: string) => Promise<{ saved: boolean; path?: string }>;
  setWindowTheme: (theme: 'dark' | 'light') => void;
  onLockRequested: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    miling?: MilingBridge;
    /** Wear OS 手表安装包的 watch-flag.js 会把它设为 true */
    __MILING_WEAR__?: boolean;
  }
}
