import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronLeft, ChevronRight, EyeOff, RefreshCw, Trash2, Watch } from 'lucide-react';
import type { Token } from '../lib/types';
import {
  createPairingCode,
  decryptSyncPayload,
  formatPairingCode,
  mergeSyncedTokens,
} from '../lib/watchSync';
import {
  readVaultFromPhone,
  watchSyncAvailable,
} from '../lib/watchSyncNative';

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

interface WatchSettingsProps {
  hideCodes: boolean;
  tokenCount: number;
  onBack: () => void;
  onToggleHide: () => void;
  onSync: () => void;
  onClear: () => Promise<void>;
}

export function WatchSettings({
  hideCodes,
  tokenCount,
  onBack,
  onToggleHide,
  onSync,
  onClear,
}: WatchSettingsProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  async function handleClear(): Promise<void> {
    if (busy || tokenCount === 0) return;
    if (!confirming) {
      setConfirming(true);
      setNotice('再次轻点即可清空全部令牌');
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setConfirming(false);
        setNotice(null);
      }, 4000);
      return;
    }
    if (timer.current !== null) window.clearTimeout(timer.current);
    setBusy(true);
    setNotice(null);
    try {
      await onClear();
      setConfirming(false);
    } catch (error) {
      setNotice(messageOf(error, '清空失败，请重试'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="watch-screen">
      <header className="watch-head">
        <button type="button" className="watch-head__btn" onClick={onBack} aria-label="返回">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <h2>设置</h2>
        <span className="watch-head__btn watch-head__btn--ghost" aria-hidden="true" />
      </header>

      <div className="watch-scroll watch-settings">
        <button
          type="button"
          className="watch-row"
          role="switch"
          aria-checked={hideCodes}
          aria-label="隐藏验证码"
          onClick={onToggleHide}
        >
          <span className="watch-row__icon">
            <EyeOff size={13} aria-hidden="true" />
          </span>
          <span className="watch-row__text">
            <strong>隐藏验证码</strong>
            <em>默认遮挡，轻点显示</em>
          </span>
          <span className={`watch-switch ${hideCodes ? 'is-on' : ''}`} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="watch-row"
          onClick={onSync}
          aria-label="从手机同步"
        >
          <span className="watch-row__icon">
            <Watch size={13} aria-hidden="true" />
          </span>
          <span className="watch-row__text">
            <strong>从手机同步</strong>
            <em>用 8 位配对码加密传输</em>
          </span>
          <ChevronRight size={13} className="watch-row__chev" aria-hidden="true" />
        </button>

        <button
          type="button"
          className={`watch-row ${confirming ? 'is-danger-solid' : 'is-danger'}`}
          onClick={() => void handleClear()}
          disabled={busy || tokenCount === 0}
          aria-label="清空全部令牌"
        >
          <span className="watch-row__icon">
            <Trash2 size={13} aria-hidden="true" />
          </span>
          <span className="watch-row__text">
            <strong>{confirming ? '确认清空？' : '清空全部令牌'}</strong>
            <em>{tokenCount > 0 ? `本机共 ${tokenCount} 个令牌` : '暂无令牌'}</em>
          </span>
        </button>

        {notice && (
          <p className="watch-hint" role="status">
            {notice}
          </p>
        )}

        <p className="watch-about">
          密令 1.1.0 · 作者 sky小羲
          <br />
          令牌只保存在这块手表上，不联网、不上传。
        </p>
      </div>
    </div>
  );
}

interface WatchSyncProps {
  tokens: Token[];
  onBack: () => void;
  onApplyTokens: (tokens: Token[]) => Promise<void>;
  onDone: () => void;
}

export function WatchSync({ tokens, onBack, onApplyTokens, onDone }: WatchSyncProps) {
  const [code] = useState(() => createPairingCode());
  const [availability, setAvailability] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void watchSyncAvailable().then((ok) => {
      if (!cancelled) setAvailability(ok ? 'ready' : 'unavailable');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleReceive(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const { payload } = await readVaultFromPhone();
      if (!payload) {
        setMessage({ kind: 'error', text: '还没有收到手机数据，请先在手机上发送，再轻点接收。' });
        return;
      }
      const incoming = await decryptSyncPayload(payload, code);
      const merged = mergeSyncedTokens(tokens, incoming);
      if (merged.added > 0 || merged.updated > 0) {
        await onApplyTokens(merged.tokens);
      }
      setMessage({
        kind: 'ok',
        text: `已接收：新增 ${merged.added} 个，更新 ${merged.updated} 个`,
      });
    } catch (error) {
      setMessage({ kind: 'error', text: messageOf(error, '接收失败，请重试') });
    } finally {
      setBusy(false);
    }
  }

  const unsupportedNote =
    availability === 'unavailable'
      ? Capacitor.isNativePlatform()
        ? '未检测到 Google Play 服务，无法与手机同步。请改用添加令牌。'
        : '浏览器预览不支持手表同步，请在 Android 手表应用中使用。'
      : null;

  return (
    <div className="watch-screen">
      <header className="watch-head">
        <button type="button" className="watch-head__btn" onClick={onBack} aria-label="返回">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <h2>从手机同步</h2>
        <span className="watch-head__btn watch-head__btn--ghost" aria-hidden="true" />
      </header>

      <div className="watch-scroll watch-sync">
        <p className="watch-sync__label">在手机「设置 → 同步到手表」输入配对码</p>
        <div className="watch-sync__code" aria-label={`配对码 ${formatPairingCode(code)}`}>
          {formatPairingCode(code)}
        </div>
        <p className="watch-sync__note">保持此页开启，手机上点击发送后再接收。</p>

        {unsupportedNote && (
          <p className="watch-error watch-error--soft" role="status">
            {unsupportedNote}
          </p>
        )}

        <button
          type="button"
          className="watch-btn watch-btn--primary"
          onClick={() => void handleReceive()}
          disabled={busy || availability !== 'ready'}
        >
          <RefreshCw size={13} aria-hidden="true" />
          {busy ? '接收中…' : '接收手机数据'}
        </button>

        {message && (
          <p
            className={message.kind === 'ok' ? 'watch-hint watch-hint--ok' : 'watch-error'}
            role={message.kind === 'ok' ? 'status' : 'alert'}
          >
            {message.text}
          </p>
        )}

        {message?.kind === 'ok' && (
          <button type="button" className="watch-btn watch-btn--ghost" onClick={onDone}>
            查看令牌
          </button>
        )}
      </div>
    </div>
  );
}
