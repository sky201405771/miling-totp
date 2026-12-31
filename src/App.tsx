import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  LockKeyhole,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  WifiOff,
  X,
} from 'lucide-react';
import { useVault } from './hooks/useVault';
import {
  formatCode,
  getCountdown,
  getTokenCode,
  type TokenDraft,
} from './lib/totp';
import {
  sortTokens,
  tokenFingerprint,
  tokenFromDraft,
  type ThemePref,
  type Token,
  type VaultSettings,
} from './lib/types';
import {
  CLIPBOARD_CLEAR_MS,
  copyToClipboard,
  isNativePlatform,
  isWatchDevice,
  saveExportFile,
  supportsWatchSyncUi,
  timestampForFilename,
} from './lib/platform';
import { applyTheme, readUiPrefs, resolveTheme, writeUiPrefs, type UiPrefs } from './lib/theme';
import { ConfirmDialog, PasswordDialog, type PasswordDialogState } from './components/Dialogs';
import { EmptyArt } from './components/EmptyArt';
import { LockScreen } from './components/LockScreen';
import { Onboarding } from './components/Onboarding';
import { Settings } from './components/Settings';
import { Toast, type ToastMessage } from './components/Toast';
import { TokenCard } from './components/TokenCard';
import { TokenDetail } from './components/TokenDetail';
import { TokenForm } from './components/TokenForm';
import { TokenSheet } from './components/TokenSheet';
import { TokenTile } from './components/TokenTile';
import { WatchSyncDialog } from './components/WatchSyncDialog';
import { WatchApp } from './watch/WatchApp';
import { BrandLock } from './components/Brand';

type SheetState =
  | { type: 'add'; editing?: Token | null }
  | { type: 'settings' }
  | { type: 'token'; id: string }
  | null;

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="empty">
      <EmptyArt />
      <span className="eyebrow">从这里开始</span>
      <h2>还没有令牌</h2>
      <p>添加第一个两步验证账户。验证码只在本机生成，不会上传到任何地方。</p>
      <button type="button" className="btn btn--primary btn--lg" onClick={onAdd}>
        <Plus size={18} aria-hidden="true" />
        添加第一个令牌
      </button>
      <div className="empty__chips">
        <span>
          <WifiOff size={13} aria-hidden="true" />
          完全离线
        </span>
        <span>
          <LockKeyhole size={13} aria-hidden="true" />
          本机加密
        </span>
        <span>
          <ShieldCheck size={13} aria-hidden="true" />
          加密备份
        </span>
      </div>
    </div>
  );
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function App() {
  const vault = useVault();
  const watchMode = useMemo(() => isWatchDevice(), []);
  const {
    status,
    data,
    encrypted,
    cryptoAvailable,
    setupVault,
    unlock,
    lock,
    updateData,
    updateSettings,
    enablePassword,
    disablePassword,
    exportBackup,
    importBackup,
    clearTokens,
  } = vault;

  /* ------------------------------ 主题 ------------------------------ */
  const [prefs, setPrefs] = useState<UiPrefs>(() => readUiPrefs());
  const [systemDark, setSystemDark] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const effectiveTheme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme;
  // 圆屏手表固定使用深色界面，避免小屏上浅色背景刺眼
  const appliedTheme = watchMode ? 'dark' : effectiveTheme;

  useEffect(() => {
    applyTheme(appliedTheme);
    window.miling?.setWindowTheme?.(appliedTheme);
    if (isNativePlatform() && !watchMode) {
      void (async () => {
        try {
          const { StatusBar, Style } = await import('@capacitor/status-bar');
          // 不让网页内容顶到状态栏下面，避免验证码被系统图标遮挡。
          await StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined);
          await StatusBar.setStyle({ style: effectiveTheme === 'dark' ? Style.Dark : Style.Light });
          await StatusBar.setBackgroundColor({
            color: effectiveTheme === 'dark' ? '#080b11' : '#f2f5f3',
          });
        } catch {
          /* 非安卓环境或插件不可用时忽略 */
        }
      })();
    }
  }, [appliedTheme, watchMode]);

  const changeTheme = useCallback((theme: ThemePref) => {
    setPrefs({ theme });
    writeUiPrefs({ theme });
  }, []);

  /* ------------------------------ 提示 ------------------------------ */
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastIdRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, kind: ToastMessage['kind'] = 'success') => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message, kind });
    toastTimerRef.current = window.setTimeout(
      () => setToast(null),
      kind === 'error' ? 4500 : 2800,
    );
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  /* ------------------------------ 时间 ------------------------------ */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== 'unlocked') return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [status]);

  /* --------------------------- 界面与弹层状态 --------------------------- */
  const [sheet, setSheet] = useState<SheetState>(null);
  const [dialog, setDialog] = useState<PasswordDialogState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Token | null>(null);
  const [query, setQuery] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);

  const lockNow = useCallback(() => {
    setSheet(null);
    setDialog(null);
    setDeleteTarget(null);
    setToast(null);
    lock();
  }, [lock]);

  /* ------------------------------ 自动锁定 ------------------------------ */
  const lastActivityRef = useRef(Date.now());

  useEffect(() => {
    if (status !== 'unlocked' || !encrypted) return;
    const autoLock = data?.settings.autoLockSeconds ?? 0;
    if (autoLock <= 0) return;

    lastActivityRef.current = Date.now();
    let hiddenAt: number | null = null;

    const touch = () => {
      lastActivityRef.current = Date.now();
    };
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null) {
        const away = Date.now() - hiddenAt;
        hiddenAt = null;
        if (away >= autoLock * 1000) {
          lockNow();
          return;
        }
      }
      touch();
    };

    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('keydown', touch, true);
    window.addEventListener('wheel', touch, true);
    window.addEventListener('touchstart', touch, true);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      if (!document.hidden && Date.now() - lastActivityRef.current >= autoLock * 1000) {
        lockNow();
      }
    }, 1000);

    return () => {
      window.removeEventListener('pointerdown', touch, true);
      window.removeEventListener('keydown', touch, true);
      window.removeEventListener('wheel', touch, true);
      window.removeEventListener('touchstart', touch, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, [status, encrypted, data?.settings.autoLockSeconds, lockNow]);

  // 桌面端托盘菜单“锁定”等原生请求
  useEffect(() => {
    const bridge = window.miling;
    if (!bridge?.onLockRequested) return;
    return bridge.onLockRequested(() => {
      if (status === 'unlocked' && encrypted) lockNow();
    });
  }, [status, encrypted, lockNow]);

  /* ------------------------------ 令牌列表 ------------------------------ */
  const tokens = data?.tokens ?? [];
  const sortedTokens = useMemo(() => sortTokens(tokens), [tokens]);
  const favCount = useMemo(() => sortedTokens.filter((token) => token.favorite).length, [sortedTokens]);
  const queryNorm = query.trim().toLowerCase();
  const visibleTokens = useMemo(
    () =>
      sortedTokens.filter((token) => {
        if (onlyFavorites && !token.favorite) return false;
        if (!queryNorm) return true;
        return (
          token.issuer.toLowerCase().includes(queryNorm) ||
          token.account.toLowerCase().includes(queryNorm)
        );
      }),
    [sortedTokens, onlyFavorites, queryNorm],
  );
  const activeToken = useMemo(
    () => visibleTokens.find((token) => token.id === activeId) ?? visibleTokens[0] ?? null,
    [visibleTokens, activeId],
  );
  const hidden = data?.settings.hideCodes ?? false;

  useEffect(() => {
    if (activeToken && activeToken.id !== activeId) setActiveId(activeToken.id);
  }, [activeToken, activeId]);

  useEffect(() => {
    if (onlyFavorites && favCount === 0) setOnlyFavorites(false);
  }, [onlyFavorites, favCount]);

  useEffect(() => {
    if (status !== 'unlocked') return;
    document.title = tokens.length > 0 ? `${tokens.length} 个令牌 · 密令` : '密令 · 离线 TOTP 验证器';
  }, [status, tokens.length]);

  const sheetToken = sheet?.type === 'token' ? (tokens.find((t) => t.id === sheet.id) ?? null) : null;

  const clearFilters = useCallback(() => {
    setQuery('');
    setOnlyFavorites(false);
  }, []);

  /* ------------------------------ 操作 ------------------------------ */
  const handleCopy = useCallback(
    async (token: Token, code: string): Promise<boolean> => {
      try {
        const result = await copyToClipboard(code, CLIPBOARD_CLEAR_MS);
        if (result.copied) {
          showToast(
            `已复制 ${token.issuer} 的验证码${result.autoClear ? ' · 30 秒后自动清除' : ''}`,
          );
        } else {
          showToast('复制失败，请检查剪贴板权限后重试', 'error');
        }
        return result.copied;
      } catch {
        showToast('复制失败，请检查剪贴板权限后重试', 'error');
        return false;
      }
    },
    [showToast],
  );

  const handleSaveToken = useCallback(
    async (draft: TokenDraft, editingId?: string) => {
      if (editingId) {
        await updateData((prev) => ({
          ...prev,
          tokens: prev.tokens.map((token) =>
            token.id === editingId
              ? { ...token, ...draft, favorite: token.favorite, updatedAt: Date.now() }
              : token,
          ),
        }));
        setActiveId(editingId);
        setSheet(null);
        showToast('修改已保存');
        return;
      }
      const token = tokenFromDraft(draft);
      await updateData((prev) => ({ ...prev, tokens: [...prev.tokens, token] }));
      setQuery('');
      setOnlyFavorites(false);
      setActiveId(token.id);
      setSheet(null);
      showToast(`已添加「${token.issuer}」`);
    },
    [updateData, showToast],
  );

  const handleBatchImport = useCallback(
    async (drafts: TokenDraft[]) => {
      const known = new Set(tokens.map(tokenFingerprint));
      const additions: Token[] = [];
      let duplicates = 0;
      for (const draft of drafts) {
        const fp = tokenFingerprint({
          secret: draft.secret,
          issuer: draft.issuer,
          account: draft.account,
        });
        if (known.has(fp)) {
          duplicates += 1;
          continue;
        }
        known.add(fp);
        additions.push(tokenFromDraft(draft));
      }
      if (additions.length === 0) {
        throw new Error('这些令牌已经存在，无需重复导入');
      }
      await updateData((prev) => ({ ...prev, tokens: [...prev.tokens, ...additions] }));
      setQuery('');
      setOnlyFavorites(false);
      setActiveId(additions[0].id);
      setSheet(null);
      showToast(
        `已导入 ${additions.length} 个令牌${duplicates > 0 ? `，跳过 ${duplicates} 个已存在项` : ''}`,
      );
    },
    [tokens, updateData, showToast],
  );

  const handleToggleFavorite = useCallback(
    async (token: Token) => {
      const nextFavorite = !token.favorite;
      try {
        await updateData((prev) => ({
          ...prev,
          tokens: prev.tokens.map((item) =>
            item.id === token.id
              ? { ...item, favorite: nextFavorite, updatedAt: Date.now() }
              : item,
          ),
        }));
        if (!nextFavorite && onlyFavorites) {
          const remaining = visibleTokens.filter((item) => item.id !== token.id);
          setActiveId(remaining[0]?.id ?? null);
        }
      } catch (error) {
        showToast(messageOf(error, '操作失败，请重试'), 'error');
      }
    },
    [updateData, onlyFavorites, visibleTokens, showToast],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const remaining = visibleTokens.filter((token) => token.id !== target.id);
    await updateData((prev) => ({
      ...prev,
      tokens: prev.tokens.filter((token) => token.id !== target.id),
    }));
    setDeleteTarget(null);
    setSheet(null);
    if (activeId === target.id) setActiveId(remaining[0]?.id ?? null);
    showToast(`已删除「${target.issuer}」`);
  }, [deleteTarget, visibleTokens, activeId, updateData, showToast]);

  const handleUpdateSettings = useCallback(
    async (patch: Partial<VaultSettings>) => {
      try {
        await updateSettings(patch);
      } catch (error) {
        showToast(messageOf(error, '设置保存失败，请重试'), 'error');
      }
    },
    [updateSettings, showToast],
  );

  const handleClearTokens = useCallback(async () => {
    await clearTokens();
    setQuery('');
    setOnlyFavorites(false);
    setActiveId(null);
    showToast('已清空全部令牌');
  }, [clearTokens, showToast]);

  const handleExportSubmit = useCallback(
    async (password: string) => {
      const backup = await exportBackup(password);
      const filename = `miling-backup-${timestampForFilename()}.miling`;
      const content = JSON.stringify(backup, null, 2);
      const result = await saveExportFile(filename, content);
      if (!result.saved) {
        showToast('已取消保存备份', 'info');
        return;
      }
      setDialog(null);
      if (result.shared) {
        showToast('加密备份已生成，可在分享面板中保存或发送');
      } else if (result.path) {
        showToast('加密备份已保存');
      } else {
        showToast('加密备份已开始下载');
      }
    },
    [exportBackup, showToast],
  );

  const handleImportSubmit = useCallback(
    async (text: string, password: string) => {
      const result = await importBackup(text, password);
      setDialog(null);
      setSheet(null);
      setQuery('');
      setOnlyFavorites(false);
      if (result.added > 0) {
        showToast(
          `已导入 ${result.added} 个令牌${result.duplicates > 0 ? `，跳过 ${result.duplicates} 个重复项` : ''}`,
        );
      } else {
        showToast(`没有新令牌，${result.duplicates} 个令牌已存在`, 'info');
      }
    },
    [importBackup, showToast],
  );

  const handleImportFile = useCallback(
    (file: File) => {
      if (file.size > 6 * 1024 * 1024) {
        showToast('备份文件过大（最大 6 MB）', 'error');
        return;
      }
      void file
        .text()
        .then((text) => {
          setDialog({ mode: 'import', filename: file.name || '备份文件', text });
        })
        .catch(() => showToast('无法读取备份文件，请重试', 'error'));
    },
    [showToast],
  );

  /* ------------------------------ 快捷键 ------------------------------ */
  useEffect(() => {
    if (status !== 'unlocked') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (sheet || dialog || deleteTarget) return;
      if (event.key.toLowerCase() !== 'c') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!activeToken) return;
      event.preventDefault();
      const code = getTokenCode(activeToken, Date.now());
      void handleCopy(activeToken, code);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, sheet, dialog, deleteTarget, activeToken, handleCopy]);

  /* ------------------------------ 渲染 ------------------------------ */
  const customTitlebar = Boolean(window.miling?.framelessTitlebar);
  const openAdd = () => setSheet({ type: 'add' });

  // 圆屏手表模式：使用独立的 WatchApp（自动跳过引导、固定深色、按表盘缩放）
  if (watchMode) {
    return <WatchApp vault={vault} />;
  }

  const toggleHidden = () => {
    void handleUpdateSettings({ hideCodes: !hidden });
  };

  if (status === 'setup') {
    return (
      <div className="app">
        {customTitlebar && <div className="window-dragbar" aria-hidden="true" />}
        <Onboarding cryptoAvailable={cryptoAvailable} onSetup={setupVault} />
        <Toast toast={toast} />
      </div>
    );
  }

  if (status === 'locked') {
    return (
      <div className="app">
        {customTitlebar && <div className="window-dragbar" aria-hidden="true" />}
        <LockScreen cryptoAvailable={cryptoAvailable} onUnlock={unlock} />
        <Toast toast={toast} />
      </div>
    );
  }

  return (
    <div className="app">
      {customTitlebar && <div className="window-dragbar" aria-hidden="true" />}

      {/* ============================ 桌面端 ============================ */}
      <div className="desktop-shell">
        <aside className="sidebar">
          <div className="sidebar__brand">
            <BrandLock />
            <div className="sidebar__brand-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={toggleHidden}
                aria-label={hidden ? '显示验证码' : '隐藏验证码'}
                title={hidden ? '显示验证码' : '隐藏验证码'}
              >
                {hidden ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
              {encrypted && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={lockNow}
                  aria-label="立即锁定"
                  title="立即锁定"
                >
                  <LockKeyhole size={18} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <p className="sidebar__tag">
            <i aria-hidden="true" />
            离线运行 · 数据仅存本机
          </p>

          <div className="search-box">
            <Search size={16} className="search-box__icon" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索服务或账户"
              aria-label="搜索令牌"
              autoComplete="off"
              spellCheck={false}
            />
            {query && (
              <button type="button" className="search-box__clear" onClick={() => setQuery('')} aria-label="清除搜索">
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="sidebar__filters">
            <button
              type="button"
              className={`filter-pill ${!onlyFavorites ? 'is-active' : ''}`}
              onClick={() => setOnlyFavorites(false)}
            >
              全部 <span>{sortedTokens.length}</span>
            </button>
            {favCount > 0 && (
              <button
                type="button"
                className={`filter-pill ${onlyFavorites ? 'is-active' : ''}`}
                onClick={() => setOnlyFavorites(true)}
              >
                收藏 <span>{favCount}</span>
              </button>
            )}
          </div>

          <div className="sidebar__list">
            {sortedTokens.length === 0 && (
              <div className="sidebar__empty">
                <span>还没有令牌</span>
                <p>点击下方「添加令牌」开始</p>
              </div>
            )}
            {sortedTokens.length > 0 && visibleTokens.length === 0 && (
              <div className="sidebar__empty">
                <span>没有匹配的令牌</span>
                <button type="button" className="text-btn" onClick={clearFilters}>
                  清除筛选
                </button>
              </div>
            )}
            {visibleTokens.map((token) => {
              const code = getTokenCode(token, now);
              const { seconds } = getCountdown(token.period, now);
              const isActive = activeToken?.id === token.id;
              return (
                <button
                  key={token.id}
                  type="button"
                  className={`side-token ${isActive ? 'is-active' : ''}`}
                  onClick={() => setActiveId(token.id)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <TokenTile issuer={token.issuer} account={token.account} size="sm" />
                  <span className="side-token__text">
                    <span className="side-token__issuer">
                      {token.issuer}
                      {token.favorite && (
                        <Star size={11} className="fav-mark" fill="currentColor" aria-label="已收藏" />
                      )}
                    </span>
                    <span className="side-token__account">{token.account || '未填写账户'}</span>
                  </span>
                  <span className="side-token__meta">
                    <span className="side-token__code">{hidden ? '••• •••' : formatCode(code)}</span>
                    <span className={`side-token__secs ${seconds <= 5 ? 'is-urgent' : ''}`}>{seconds}s</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="sidebar__footer">
            <button type="button" className="btn btn--primary btn--lg btn--block" onClick={openAdd}>
              <Plus size={18} aria-hidden="true" />
              添加令牌
            </button>
            <div className="sidebar__footer-row">
              <button type="button" className="side-link" onClick={() => setSheet({ type: 'settings' })}>
                <Settings2 size={16} aria-hidden="true" />
                设置
              </button>
              {encrypted ? (
                <button type="button" className="side-link" onClick={lockNow}>
                  <LockKeyhole size={16} aria-hidden="true" />
                  立即锁定
                </button>
              ) : (
                <span className="side-link side-link--muted">
                  <ShieldCheck size={16} aria-hidden="true" />
                  未设主密码
                </span>
              )}
            </div>
          </div>
        </aside>

        <main className="main">
          {activeToken ? (
            <TokenDetail
              token={activeToken}
              now={now}
              hidden={hidden}
              onCopy={(code) => handleCopy(activeToken, code)}
              onToggleFavorite={() => void handleToggleFavorite(activeToken)}
              onEdit={() => setSheet({ type: 'add', editing: activeToken })}
              onRequestDelete={() => setDeleteTarget(activeToken)}
            />
          ) : sortedTokens.length === 0 ? (
            <EmptyState onAdd={openAdd} />
          ) : (
            <div className="empty empty--filtered">
              <div className="no-results__icon">
                <Search size={26} aria-hidden="true" />
              </div>
              <h2>没有找到令牌</h2>
              <p>换个关键词，或清除筛选条件后再试。</p>
              <button type="button" className="btn btn--soft" onClick={clearFilters}>
                清除筛选
              </button>
            </div>
          )}
        </main>
      </div>

      {/* ============================ 移动端 ============================ */}
      <div className="mobile-shell">
        <div className="mobile-wrap">
          <header className="m-head">
            <div className="m-head__brand">
              <BrandLock compact />
              <span className="m-head__tag">离线验证器</span>
            </div>
            <div className="m-head__actions">
              <button
                type="button"
                className="icon-btn"
                onClick={toggleHidden}
                aria-label={hidden ? '显示验证码' : '隐藏验证码'}
              >
                {hidden ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
              </button>
              {encrypted && (
                <button type="button" className="icon-btn" onClick={lockNow} aria-label="立即锁定">
                  <LockKeyhole size={19} aria-hidden="true" />
                </button>
              )}
            </div>
          </header>

          <div className="m-title">
            <h1>我的令牌</h1>
            <p>
              {sortedTokens.length > 0
                ? `${sortedTokens.length} 个令牌 · ${encrypted ? '已加密保护' : '仅保存在本机'}`
                : '离线两步验证 · 仅存本机'}
            </p>
          </div>

          {(sortedTokens.length > 3 || query) && (
            <div className="search-box search-box--mobile">
              <Search size={16} className="search-box__icon" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索服务或账户"
                aria-label="搜索令牌"
                autoComplete="off"
                spellCheck={false}
              />
              {query && (
                <button type="button" className="search-box__clear" onClick={() => setQuery('')} aria-label="清除搜索">
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {favCount > 0 && (
            <div className="filter-chips">
              <button
                type="button"
                className={`filter-pill ${!onlyFavorites ? 'is-active' : ''}`}
                onClick={() => setOnlyFavorites(false)}
              >
                全部 <span>{sortedTokens.length}</span>
              </button>
              <button
                type="button"
                className={`filter-pill ${onlyFavorites ? 'is-active' : ''}`}
                onClick={() => setOnlyFavorites(true)}
              >
                <Star size={12} aria-hidden="true" /> 收藏 <span>{favCount}</span>
              </button>
            </div>
          )}

          {sortedTokens.length === 0 ? (
            <EmptyState onAdd={openAdd} />
          ) : visibleTokens.length === 0 ? (
            <div className="no-results">
              <div className="no-results__icon">
                <Search size={24} aria-hidden="true" />
              </div>
              <h3>没有找到令牌</h3>
              <p>换个关键词，或清除筛选条件后再试。</p>
              <button type="button" className="btn btn--soft btn--sm" onClick={clearFilters}>
                清除筛选
              </button>
            </div>
          ) : (
            <>
              <div className="token-list">
                {visibleTokens.map((token) => (
                  <TokenCard
                    key={token.id}
                    token={token}
                    now={now}
                    hidden={hidden}
                    onOpen={() => setSheet({ type: 'token', id: token.id })}
                    onCopy={(code) => handleCopy(token, code)}
                  />
                ))}
              </div>
              <p className="m-footnote">
                <ShieldCheck size={13} aria-hidden="true" />
                验证码只在本机生成 · 点击卡片可复制
              </p>
            </>
          )}
        </div>

        <nav className="bottom-nav" aria-label="主导航">
          <button
            type="button"
            className="bottom-nav__item is-active"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <ShieldCheck size={20} aria-hidden="true" />
            令牌
          </button>
          <button type="button" className="bottom-nav__fab" onClick={openAdd} aria-label="添加令牌">
            <Plus size={25} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="bottom-nav__item"
            onClick={() => setSheet({ type: 'settings' })}
          >
            <Settings2 size={20} aria-hidden="true" />
            设置
          </button>
        </nav>
      </div>

      {/* ============================ 弹层 ============================ */}
      {sheet?.type === 'add' && (
        <TokenForm
          editing={sheet.editing ?? null}
          existingTokens={tokens}
          onClose={() => setSheet(null)}
          onSubmit={handleSaveToken}
          onBatchImport={handleBatchImport}
        />
      )}

      {sheet?.type === 'settings' && (
        <Settings
          encrypted={encrypted}
          cryptoAvailable={cryptoAvailable}
          settings={data?.settings ?? { autoLockSeconds: 60, hideCodes: false }}
          tokenCount={tokens.length}
          themePref={prefs.theme}
          onClose={() => setSheet(null)}
          onThemeChange={changeTheme}
          onUpdateSettings={handleUpdateSettings}
          onEnablePassword={() => setDialog({ mode: 'enable' })}
          onDisablePassword={() => setDialog({ mode: 'disable' })}
          onExportBackup={() => setDialog({ mode: 'export' })}
          onImportFile={handleImportFile}
          onClearTokens={handleClearTokens}
          showWatchSync={supportsWatchSyncUi()}
          onSyncWatch={() => setSyncOpen(true)}
        />
      )}

      {syncOpen && <WatchSyncDialog tokens={tokens} onClose={() => setSyncOpen(false)} />}

      {sheet?.type === 'token' && sheetToken && (
        <TokenSheet
          token={sheetToken}
          now={now}
          hidden={hidden}
          onClose={() => setSheet(null)}
          onCopy={(code) => handleCopy(sheetToken, code)}
          onToggleFavorite={() => void handleToggleFavorite(sheetToken)}
          onEdit={() => setSheet({ type: 'add', editing: sheetToken })}
          onRequestDelete={() => setDeleteTarget(sheetToken)}
        />
      )}

      {dialog && (
        <PasswordDialog
          key={`${dialog.mode}-${dialog.mode === 'import' ? dialog.filename : ''}`}
          state={dialog}
          onClose={() => setDialog(null)}
          onEnable={async (nextPassword) => {
            await enablePassword(null, nextPassword);
            setDialog(null);
            showToast('主密码保护已开启');
          }}
          onDisable={async (currentPassword) => {
            await disablePassword(currentPassword);
            setDialog(null);
            showToast('主密码保护已关闭，令牌改为未加密保存', 'info');
          }}
          onExport={handleExportSubmit}
          onImport={handleImportSubmit}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title={`删除「${deleteTarget.issuer}」？`}
          description={
            <>
              删除后需要重新绑定服务才能再次生成验证码，且<strong>无法恢复</strong>。如果只是想隐藏，可以使用「隐藏验证码」。
            </>
          }
          confirmLabel="删除令牌"
          busyLabel="正在删除…"
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}

      <Toast toast={toast} />
    </div>
  );
}
