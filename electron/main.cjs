/* 密令 · Windows 桌面端主进程（Electron） */
'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  clipboard,
  dialog,
  ipcMain,
  nativeTheme,
  shell,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const APP_NAME = '密令';
const TITLEBAR_HEIGHT = 38;
const THEME = {
  dark: { bg: '#070a10', bar: '#0b1018', symbol: '#cfd9e6', window: '#0f1622' },
  light: { bg: '#f2f5f3', bar: '#fbfcfc', symbol: '#1e2b2b', window: '#1b2a2a' },
};

/** @type {BrowserWindow | null} */
let mainWindow = null;
let currentTheme = 'dark';
let clipboardTimer = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function resolveDistIndex() {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'index.html'),
    path.join(process.resourcesPath || '', 'app', 'dist', 'index.html'),
  ];
  return candidates.find((file) => fs.existsSync(file)) || candidates[0];
}

function resolveWindowIcon() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'app', 'build', 'icon.png'),
  ];
  return candidates.find((file) => fs.existsSync(file));
}

function createWindow() {
  const indexFile = resolveDistIndex();
  if (!fs.existsSync(indexFile)) {
    dialog.showErrorBox(
      APP_NAME,
      '未找到界面文件 dist/index.html。\n请先在项目目录执行 npm run build，再启动桌面端。',
    );
    app.quit();
    return;
  }

  const palette = THEME[currentTheme];
  const icon = resolveWindowIcon();

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 380,
    minHeight: 560,
    show: false,
    title: '密令 · 离线 TOTP 验证器',
    backgroundColor: palette.bg,
    icon,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: palette.bar,
      symbolColor: palette.symbol,
      height: TITLEBAR_HEIGHT,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.setMenu(null);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // 所有外链一律拒绝在应用内打开，也不交给系统浏览器（应用完全离线）。
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });

  // 屏蔽权限申请（剪贴板写入走 preload 桥，不需要网页权限）。
  mainWindow.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  // 快捷键：Ctrl+Shift+L 立即锁定；F12 / Ctrl+Shift+I 打开开发者工具（仅开发态）。
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    const key = (input.key || '').toLowerCase();
    if (ctrl && input.shift && key === 'l') {
      event.preventDefault();
      mainWindow?.webContents.send('miling:lock-request');
      return;
    }
    if (!app.isPackaged) {
      if (key === 'f12' || (ctrl && input.shift && key === 'i')) {
        event.preventDefault();
        mainWindow?.webContents.toggleDevTools();
      }
      if (key === 'f5' || (ctrl && key === 'r')) {
        event.preventDefault();
        mainWindow?.webContents.reload();
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadFile(indexFile);
}

function registerIpc() {
  ipcMain.on('miling:get-info', (event) => {
    event.returnValue = {
      version: app.getVersion(),
      platform: process.platform,
    };
  });

  ipcMain.handle('miling:copy', (_event, text, clearAfterMs) => {
    if (typeof text !== 'string' || text.length === 0) return false;
    clipboard.writeText(text);
    if (clipboardTimer) {
      clearTimeout(clipboardTimer);
      clipboardTimer = null;
    }
    const delay = Number(clearAfterMs);
    if (Number.isFinite(delay) && delay > 0) {
      clipboardTimer = setTimeout(() => {
        clipboardTimer = null;
        try {
          if (clipboard.readText() === text) clipboard.clear();
        } catch {
          /* 读取剪贴板失败时放弃清除，不影响主流程 */
        }
      }, Math.min(delay, 300000));
    }
    return true;
  });

  ipcMain.handle('miling:save-file', async (event, defaultName, content) => {
    if (typeof content !== 'string') return { saved: false };
    const senderWindow = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    const safeName = String(defaultName || 'miling-backup.miling')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
      .slice(0, 120);
    let target = path.join(app.getPath('documents'), safeName);
    if (!target.toLowerCase().endsWith('.miling')) target += '.miling';

    const { canceled, filePath } = await dialog.showSaveDialog(senderWindow, {
      title: '保存加密备份',
      defaultPath: target,
      buttonLabel: '保存备份',
      filters: [{ name: '密令加密备份', extensions: ['miling'] }],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    });
    if (canceled || !filePath) return { saved: false, canceled: true };

    let finalPath = filePath;
    if (!finalPath.toLowerCase().endsWith('.miling')) finalPath += '.miling';
    try {
      await fs.promises.writeFile(finalPath, content, 'utf8');
      return { saved: true, path: finalPath };
    } catch (error) {
      return { saved: false, error: String(error && error.message ? error.message : error) };
    }
  });

  ipcMain.on('miling:set-theme', (_event, theme) => {
    if (theme !== 'dark' && theme !== 'light') return;
    currentTheme = theme;
    nativeTheme.themeSource = theme;
    const palette = THEME[theme];
    if (!mainWindow) return;
    try {
      mainWindow.setBackgroundColor(palette.bg);
      mainWindow.setTitleBarOverlay({
        color: palette.bar,
        symbolColor: palette.symbol,
        height: TITLEBAR_HEIGHT,
      });
    } catch {
      /* 个别 Linux 窗口管理器不支持标题栏覆盖层，忽略即可 */
    }
  });
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

if (gotLock) {
  app.whenReady().then(() => {
    app.setAppUserModelId('com.miling.totp');
    Menu.setApplicationMenu(null);
    registerIpc();
    createWindow();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    if (clipboardTimer) clearTimeout(clipboardTimer);
  });

  // 未使用的 shell 引用保留给未来的系统浏览器打开能力；当前应用不联网。
  void shell;
}
