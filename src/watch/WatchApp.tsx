import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
  type ReactNode,
} from 'react';
import {
  ChevronLeft,
  KeyRound,
  LayoutList,
  Plus,
  Settings as SettingsIcon,
  Watch as WatchIcon,
} from 'lucide-react';
import type { VaultApi } from '../hooks/useVault';
import { getBrand } from '../lib/brand';
import { CLIPBOARD_CLEAR_MS, copyToClipboard, isNativePlatform } from '../lib/platform';
import { applyTheme } from '../lib/theme';
import { formatCode, getCountdown, getTokenCode, maskCode } from '../lib/totp';
import { sortTokens, tokenFromDraft, type Token } from '../lib/types';
import { WatchForm, type WatchDraft } from './WatchForm';
import { WatchSettings, WatchSync } from './WatchPanels';
import './watch.css';

type WatchScreen =
  | { name: 'home' }
  | { name: 'list' }
  | { name: 'form'; editingId: string | null }
  | { name: 'settings' }
  | { name: 'sync' };

interface ToastState {
  id: number;
  text: string;
  kind: 'ok' | 'error';
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/* ------------------------------- 环形进度 ------------------------------- */

function WatchRing({ period, now }: { period: number; now: number }) {
  const gradientId = `watch-ring-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const { remainingMs, progress } = getCountdown(period, now);
  const radius = 46.2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * Math.min(1, Math.max(0, progress));
  return (
    <svg
      className={`watch-ring ${remainingMs <= 5000 ? 'is-urgent' : ''}`}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="16" y1="10" x2="84" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--ring-a)' }} />
          <stop offset="1" style={{ stopColor: 'var(--ring-b)' }} />
        </linearGradient>
      </defs>
      <circle className="watch-ring__track" cx="50" cy="50" r={radius} />
      <circle
        className="watch-ring__value"
        cx="50"
        cy="50"
        r={radius}
        stroke={`url(#${gradientId})`}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
      />
    </svg>
  );
}

/* ------------------------------- 列表行 ------------------------------- */

interface WatchRowProps {
  token: Token;
  now: number;
  hidden: boolean;
  active: boolean;
  onSelect: () => void;
  onEdit: () => void;
}

function WatchRow({ token, now, hidden, active, onSelect, onEdit }: WatchRowProps) {
  const timer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const brand = getBrand(token.issuer, token.account);
  const code = getTokenCode(token, now);

  const clearTimer = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const handleDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    longPressed.current = false;
    start.current = { x: event.clientX, y: event.clientY };
    clearTimer();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      longPressed.current = true;
      onEdit();
    }, 520);
  };

  const handleMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const origin = start.current;
    if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) clearTimer();
  };

  const handleUp = () => {
    clearTimer();
    if (!longPressed.current) onSelect();
    longPressed.current = false;
  };

  const handleCancel = () => {
    clearTimer();
    longPressed.current = false;
  };

  return (
    <button
      type="button"
      className={`watch-row ${active ? 'is-active' : ''}`}
      aria-label={`${token.issuer}${token.account ? ` ${token.account}` : ''}，验证码 ${
        hidden ? '已隐藏' : formatCode(code)
      }${active ? '，当前令牌' : ''}。轻点切换，长按编辑`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleCancel}
      onPointerLeave={handleCancel}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <span
        className="watch-tile"
        aria-hidden="true"
        style={{
          background: brand.background,
          color: brand.foreground,
          boxShadow: brand.border ? `inset 0 0 0 1px ${brand.border}` : undefined,
        }}
      >
        {brand.label.slice(0, 3)}
      </span>
      <span className="watch-row__text">
        <strong>{token.issuer}</strong>
        {token.account ? <em>{token.account}</em> : null}
      </span>
      <span className={`watch-row__code ${hidden ? 'is-masked' : ''}`}>
        {hidden ? '•••' : formatCode(code)}
      </span>
    </button>
  );
}

/* ------------------------------- 锁定页 ------------------------------- */

function WatchLock({ onUnlock }: { onUnlock: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onUnlock(password);
    } catch (err) {
      setError(messageOf(err, '解锁失败，请重试'));
      setBusy(false);
    }
  }

  return (
    <div className="watch-screen watch-lock">
      <form className="watch-scroll watch-lock__body" onSubmit={(event) => void handleSubmit(event)}>
        <span className="watch-lock__icon">
          <KeyRound size={18} aria-hidden="true" />
        </span>
        <h2>已锁定</h2>
        <label className="watch-field">
          <span>主密码</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="输入主密码"
            autoComplete="current-password"
            disabled={busy}
          />
        </label>
        {error && (
          <p className="watch-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="watch-btn watch-btn--primary" disabled={busy || !password}>
          {busy ? '解锁中…' : '解锁'}
        </button>
      </form>
    </div>
  );
}

/* ------------------------------- 主组件 ------------------------------- */

export function WatchApp({ vault }: { vault: VaultApi }) {
  const { status, data, setupVault, unlock, updateData, updateSettings } = vault;

  const rootRef = useRef<HTMLDivElement>(null);
  const [diameter, setDiameter] = useState(0);
  const [screen, setScreen] = useState<WatchScreen>({ name: 'home' });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<ToastState | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [syncOrigin, setSyncOrigin] = useState<'home' | 'settings'>('settings');

  const toastSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);
  const revealTimer = useRef<number | null>(null);
  const setupStarted = useRef(false);
  const gesture = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const wheelAt = useRef(0);

  /* 表盘尺寸：所有字号与间距都按表盘直径的百分比（--u = 1%）缩放 */
  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const measure = () => {
      const next = Math.min(element.clientWidth, element.clientHeight);
      if (next > 0) setDiameter((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, []);

  /* 手表端固定深色，并隐藏系统状态栏 */
  useEffect(() => {
    applyTheme('dark');
    if (isNativePlatform()) {
      void (async () => {
        try {
          const { StatusBar } = await import('@capacitor/status-bar');
          await StatusBar.hide().catch(() => undefined);
        } catch {
          /* 非原生环境忽略 */
        }
      })();
    }
  }, []);

  /* 首次启动：手表上不展示引导页，直接创建未加密保险库（令牌只存本机应用私有目录） */
  useEffect(() => {
    if (status !== 'setup' || setupStarted.current) return;
    setupStarted.current = true;
    setSetupError(null);
    void setupVault(null).catch((error) => {
      setupStarted.current = false;
      setSetupError(messageOf(error, '初始化失败，请重新打开应用'));
    });
  }, [status, setupVault]);

  useEffect(() => {
    if (status !== 'unlocked') return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
    };
  }, []);

  const showToast = useCallback((text: string, kind: ToastState['kind'] = 'ok') => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text, kind });
    toastTimer.current = window.setTimeout(() => setToast(null), kind === 'error' ? 2400 : 1700);
  }, []);

  const tokens = useMemo(() => sortTokens(data?.tokens ?? []), [data?.tokens]);
  const hiddenSetting = data?.settings.hideCodes ?? false;

  const activeIndex = useMemo(() => {
    const index = tokens.findIndex((token) => token.id === activeId);
    return index >= 0 ? index : 0;
  }, [tokens, activeId]);
  const activeToken = tokens[activeIndex] ?? null;

  useEffect(() => {
    if (activeToken && activeToken.id !== activeId) setActiveId(activeToken.id);
  }, [activeToken, activeId]);

  const resetReveal = useCallback(() => {
    if (revealTimer.current !== null) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
    setRevealedId(null);
  }, []);

  const selectByOffset = useCallback(
    (direction: number) => {
      if (tokens.length < 2) return;
      const next = tokens[(activeIndex + direction + tokens.length) % tokens.length];
      setActiveId(next.id);
      resetReveal();
    },
    [tokens, activeIndex, resetReveal],
  );

  const copyActive = useCallback(async () => {
    if (!activeToken) return;
    const value = getTokenCode(activeToken, Date.now());
    try {
      const result = await copyToClipboard(value, CLIPBOARD_CLEAR_MS);
      if (result.copied) {
        showToast(result.autoClear ? '已复制 · 30 秒后清除' : '已复制');
      } else {
        showToast('复制失败', 'error');
      }
    } catch {
      showToast('复制失败', 'error');
    }
  }, [activeToken, showToast]);

  const handleHeroTap = useCallback(() => {
    if (!activeToken) return;
    if (hiddenSetting && revealedId !== activeToken.id) {
      setRevealedId(activeToken.id);
      if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
      revealTimer.current = window.setTimeout(() => {
        revealTimer.current = null;
        setRevealedId(null);
      }, 20000);
      return;
    }
    void copyActive();
  }, [activeToken, hiddenSetting, revealedId, copyActive]);

  const actionsRef = useRef({ selectByOffset, handleHeroTap });
  actionsRef.current = { selectByOffset, handleHeroTap };

  /* 旋钮：Wear OS 会把旋转输入转成 wheel 事件 */
  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (screen.name !== 'home' || status !== 'unlocked') return;
    const stamp = performance.now();
    if (stamp - wheelAt.current < 360) return;
    if (Math.abs(event.deltaY) < 3) return;
    wheelAt.current = stamp;
    actionsRef.current.selectByOffset(event.deltaY > 0 ? 1 : -1);
  };

  /* 键盘方向键（方便调试与无障碍） */
  useEffect(() => {
    if (status !== 'unlocked' || screen.name !== 'home') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        actionsRef.current.selectByOffset(1);
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        actionsRef.current.selectByOffset(-1);
      } else if (event.key === 'Enter' || event.key === ' ') {
        const target = event.target as HTMLElement | null;
        if (target && ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        event.preventDefault();
        actionsRef.current.handleHeroTap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, screen.name]);

  /* 手势：轻点 = 显示 / 复制；滑动 = 上一条 / 下一条 */
  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activeToken) return;
    gesture.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* 某些 WebView 不支持捕获，不影响轻点 */
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const origin = gesture.current;
    gesture.current = null;
    if (!origin || origin.pointerId !== event.pointerId) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    const threshold = Math.max(18, diameter * 0.09);
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= threshold) {
      if (Math.abs(dy) >= Math.abs(dx)) selectByOffset(dy < 0 ? 1 : -1);
      else selectByOffset(dx < 0 ? 1 : -1);
      return;
    }
    handleHeroTap();
  };

  const handlePointerCancel = () => {
    gesture.current = null;
  };

  /* 令牌操作 */
  const handleSave = useCallback(
    async (draft: WatchDraft, editingId?: string) => {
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
        setScreen({ name: 'home' });
        resetReveal();
        showToast('已保存修改');
        return;
      }
      const token = tokenFromDraft(draft);
      await updateData((prev) => ({ ...prev, tokens: [...prev.tokens, token] }));
      setActiveId(token.id);
      setScreen({ name: 'home' });
      resetReveal();
      showToast(`已添加「${token.issuer}」`);
    },
    [updateData, resetReveal, showToast],
  );

  const handleDelete = useCallback(
    async (token: Token) => {
      const remaining = tokens.filter((item) => item.id !== token.id);
      await updateData((prev) => ({
        ...prev,
        tokens: prev.tokens.filter((item) => item.id !== token.id),
      }));
      if (activeId === token.id) setActiveId(remaining[0]?.id ?? null);
      setScreen({ name: 'home' });
      resetReveal();
      showToast(`已删除「${token.issuer}」`);
    },
    [tokens, activeId, updateData, resetReveal, showToast],
  );

  const handleToggleFavorite = useCallback(
    async (token: Token) => {
      const nextFavorite = !token.favorite;
      await updateData((prev) => ({
        ...prev,
        tokens: prev.tokens.map((item) =>
          item.id === token.id
            ? { ...item, favorite: nextFavorite, updatedAt: Date.now() }
            : item,
        ),
      }));
    },
    [updateData],
  );

  const handleToggleHide = useCallback(() => {
    void updateSettings({ hideCodes: !hiddenSetting });
    resetReveal();
  }, [updateSettings, hiddenSetting, resetReveal]);

  const handleClear = useCallback(async () => {
    await updateData((prev) => ({ ...prev, tokens: [] }));
    setActiveId(null);
    resetReveal();
    showToast('已清空全部令牌');
  }, [updateData, resetReveal, showToast]);

  const handleApplyTokens = useCallback(
    async (nextTokens: Token[]) => {
      await updateData((prev) => ({ ...prev, tokens: nextTokens }));
      if (!nextTokens.some((token) => token.id === activeId)) {
        setActiveId(nextTokens[0]?.id ?? null);
      }
      resetReveal();
    },
    [updateData, activeId, resetReveal],
  );

  const openAdd = () => setScreen({ name: 'form', editingId: null });
  const openEdit = (token: Token) => setScreen({ name: 'form', editingId: token.id });

  /* ------------------------------ 渲染 ------------------------------ */
  const style = { '--d': diameter > 0 ? `${diameter}px` : undefined } as CSSProperties;
  const editingToken =
    screen.name === 'form' && screen.editingId
      ? tokens.find((token) => token.id === screen.editingId) ?? null
      : null;

  let content: ReactNode;

  if (status === 'setup') {
    content = (
      <div className="watch-screen watch-center" role="status">
        {setupError ? (
          <>
            <p className="watch-error">{setupError}</p>
            <button
              type="button"
              className="watch-btn watch-btn--ghost"
              onClick={() => window.location.reload()}
            >
              重新加载
            </button>
          </>
        ) : (
          <>
            <span className="watch-spinner" aria-hidden="true" />
            <p className="watch-hint">正在准备…</p>
          </>
        )}
      </div>
    );
  } else if (status === 'locked') {
    content = <WatchLock onUnlock={unlock} />;
  } else if (screen.name === 'list') {
    content = (
      <div className="watch-screen">
        <header className="watch-head">
          <button
            type="button"
            className="watch-head__btn"
            onClick={() => setScreen({ name: 'home' })}
            aria-label="返回"
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <h2>令牌</h2>
          <button type="button" className="watch-head__btn" onClick={openAdd} aria-label="添加令牌">
            <Plus size={15} aria-hidden="true" />
          </button>
        </header>
        {tokens.length === 0 ? (
          <div className="watch-scroll watch-center watch-center--fill">
            <p className="watch-hint">还没有令牌</p>
            <button type="button" className="watch-btn watch-btn--primary" onClick={openAdd}>
              添加令牌
            </button>
          </div>
        ) : (
          <div className="watch-scroll watch-list">
            {tokens.map((token) => (
              <WatchRow
                key={token.id}
                token={token}
                now={now}
                hidden={hiddenSetting}
                active={token.id === activeToken?.id}
                onSelect={() => {
                  setActiveId(token.id);
                  resetReveal();
                  setScreen({ name: 'home' });
                }}
                onEdit={() => openEdit(token)}
              />
            ))}
          </div>
        )}
      </div>
    );
  } else if (screen.name === 'form') {
    content = (
      <WatchForm
        key={screen.editingId ?? 'new'}
        editing={editingToken}
        existingTokens={tokens}
        onCancel={() => setScreen({ name: 'home' })}
        onSave={handleSave}
        onDelete={handleDelete}
        onToggleFavorite={handleToggleFavorite}
      />
    );
  } else if (screen.name === 'settings') {
    content = (
      <WatchSettings
        hideCodes={hiddenSetting}
        tokenCount={tokens.length}
        onBack={() => setScreen({ name: 'home' })}
        onToggleHide={handleToggleHide}
        onSync={() => {
          setSyncOrigin('settings');
          setScreen({ name: 'sync' });
        }}
        onClear={handleClear}
      />
    );
  } else if (screen.name === 'sync') {
    content = (
      <WatchSync
        tokens={tokens}
        onBack={() => setScreen(syncOrigin === 'home' ? { name: 'home' } : { name: 'settings' })}
        onApplyTokens={handleApplyTokens}
        onDone={() => {
          setScreen({ name: 'home' });
          showToast(tokens.length > 0 ? '同步完成' : '已同步');
        }}
      />
    );
  } else {
    const code = activeToken ? getTokenCode(activeToken, now) : '';
    const masked = Boolean(activeToken) && hiddenSetting && revealedId !== activeToken?.id;
    content = (
      <div className="watch-home">
        <div
          className="watch-hero"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          {activeToken ? (
            <>
              <WatchRing period={activeToken.period} now={now} />
              <div className="watch-pages" aria-hidden="true">
                {tokens.length > 1 ? `${activeIndex + 1} / ${tokens.length}` : ''}
              </div>
              <div className="watch-hero__body">
                <div className="watch-hero__issuer">{activeToken.issuer}</div>
                {activeToken.account ? (
                  <div className="watch-hero__account">{activeToken.account}</div>
                ) : null}
                <div
                  className={`watch-hero__code ${activeToken.digits === 8 ? 'is-8' : ''} ${
                    masked ? 'is-masked' : ''
                  }`}
                  data-testid="watch-code"
                  aria-label={masked ? '验证码已隐藏' : `验证码 ${formatCode(code)}`}
                >
                  {masked ? maskCode(code) : formatCode(code)}
                </div>
                <div className="watch-hero__hint">
                  {masked ? '轻点显示' : '轻点复制 · 上下滑动'}
                </div>
              </div>
            </>
          ) : (
            <div className="watch-empty">
              <span className="watch-empty__icon">
                <WatchIcon size={18} aria-hidden="true" />
              </span>
              <h2>还没有令牌</h2>
              <p>添加一个，或从手机同步</p>
              <button type="button" className="watch-btn watch-btn--primary" onClick={openAdd}>
                <Plus size={13} aria-hidden="true" />
                添加令牌
              </button>
              <button
                type="button"
                className="watch-btn watch-btn--ghost"
                onClick={() => {
                  setSyncOrigin('home');
                  setScreen({ name: 'sync' });
                }}
              >
                从手机同步
              </button>
            </div>
          )}
        </div>

        {activeToken && (
          <>
            <button
              type="button"
              className="watch-side watch-side--left"
              onClick={() => setScreen({ name: 'list' })}
              aria-label="令牌列表"
            >
              <LayoutList size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="watch-side watch-side--right"
              onClick={() => setScreen({ name: 'settings' })}
              aria-label="设置"
            >
              <SettingsIcon size={16} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`watch ${status === 'unlocked' ? 'is-ready' : 'is-booting'}`}
      style={style}
      data-watch-screen={status === 'unlocked' ? screen.name : status}
      onWheel={handleWheel}
    >
      {content}
      {toast && (
        <div className={`watch-toast ${toast.kind === 'error' ? 'is-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}
