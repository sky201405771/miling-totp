/* 密令 · Electron 预加载脚本：以最小桥接暴露窗口能力，网页无法访问 Node。 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const info = ipcRenderer.sendSync('miling:get-info') || { version: '', platform: process.platform };

contextBridge.exposeInMainWorld('miling', {
  isDesktop: true,
  platform: info.platform,
  version: info.version,
  framelessTitlebar: true,
  copyText: (text, clearAfterMs) => ipcRenderer.invoke('miling:copy', String(text), Number(clearAfterMs)),
  saveFile: (defaultName, content) =>
    ipcRenderer.invoke('miling:save-file', String(defaultName), String(content)),
  setWindowTheme: (theme) => ipcRenderer.send('miling:set-theme', theme === 'light' ? 'light' : 'dark'),
  onLockRequested: (callback) => {
    const listener = () => {
      try {
        callback();
      } catch {
        /* 忽略回调异常 */
      }
    };
    ipcRenderer.on('miling:lock-request', listener);
    return () => ipcRenderer.removeListener('miling:lock-request', listener);
  },
});
