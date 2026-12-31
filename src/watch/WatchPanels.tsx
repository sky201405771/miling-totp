import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ChevronLeft, ChevronRight, EyeOff, RefreshCw, Trash2, Watch } from 'lucide-react';
import type { Token } from '../lib/types';
import {
  createPairingCode,
  decryptSyncPayload,
  formatPairingCode,
  formatWatchAddress,
  mergeSyncedTokens,
} from '../lib/watchSync';
import {
  pollWatchInbox,
  startWatchSyncServer,
  stopWatchSyncServer,
  watchSyncAvailable,
  type WatchServerInfo,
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
            <em>同一 Wi-Fi · 配对码加密</em>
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
          密令 1.2.0 · 作者 sky小羲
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

type WatchSyncStatus = 'starting' | 'waiting' | 'ok' | 'error';

export function WatchSync({ tokens, onBack, onApplyTokens, onDone }: WatchSyncProps) {
  const [code] = useState(() => createPairingCode());
  const [availability, setAvailability] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  const [server, setServer] = useState<WatchServerInfo | null>(null);
  const [status, setStatus] = useState<WatchSyncStatus>('starting');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const tokensRef = useRef(tokens);
  const onApplyRef = useRef(onApplyTokens);

  useEffect(() => {
    tokensRef.current = tokens;
    onApplyRef.current = onApplyTokens;
  }, [tokens, onApplyTokens]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    setServer(null);
    setMessage(null);
    setStatus('starting');

    async function tick(): Promise<void> {
      if (cancelled) return;
      let payload: string | null = null;
      try {
        const inbox = await pollWatchInbox();
        payload = inbox.payload;
      } catch {
        payload = null;
      }
      if (cancelled) return;
      if (payload) {
        try {
          const incoming = await decryptSyncPayload(payload, code);
          const merged = mergeSyncedTokens(tokensRef.current, incoming);
          if (merged.added > 0 || merged.updated > 0) {
            await onApplyRef.current(merged.tokens);
            tokensRef.current = merged.tokens;
          }
          if (cancelled) return;
          setStatus('ok');
          setMessage({
            kind: 'ok',
            text: `已接收：新增 ${merged.added} 个，更新 ${merged.updated} 个`,
          });
          return;
        } catch (error) {
          if (cancelled) return;
          setStatus('waiting');
          setMessage({ kind: 'error', text: messageOf(error, '接收失败，请重试') });
        }
      }
      if (!cancelled) timer = window.setTimeout(() => void tick(), 700);
    }

    void (async () => {
      const ok = await watchSyncAvailable();
      if (cancelled) return;
      if (!ok) {
        setAvailability('unavailable');
        setStatus('error');
        return;
      }
      setAvailability('ready');
      try {
        const info = await startWatchSyncServer();
        if (cancelled) {
          void stopWatchSyncServer();
          return;
        }
        setServer(info);
        setStatus('waiting');
        timer = window.setTimeout(() => void tick(), 100);
      } catch (error) {
        if (cancelled) return;
        setStatus('error');
        setMessage({ kind: 'error', text: messageOf(error, '无法启动本地同步服务，请重试') });
      }
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      void stopWatchSyncServer();
    };
  }, [code, attempt]);

  const address =
    server && server.addresses.length > 0
      ? formatWatchAddress(server.addresses[0], server.port)
      : null;

  const unsupportedNote =
    availability === 'unavailable'
      ? Capacitor.isNativePlatform()
        ? '未检测到可用网络，请先把手表连接到与手机相同的 Wi-Fi 后重试。'
        : '浏览器预览不支持局域网同步，请在 Android 手表应用中使用。'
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
        {address && (
          <p className="watch-sync__addr" aria-label={`手表地址 ${address}`}>
            同一 Wi-Fi · {address}
          </p>
        )}
        {server && !address && (
          <p className="watch-error watch-error--soft" role="status">
            手表尚未连接 Wi-Fi，请先连接到与手机相同的网络。
          </p>
        )}
        <p className="watch-sync__note">保持此页开启，手机发送后这里会自动接收并合并。</p>

        {unsupportedNote && (
          <p className="watch-error watch-error--soft" role="status">
            {unsupportedNote}
          </p>
        )}

        {availability === 'ready' && status === 'waiting' && !message && (
          <p className="watch-sync__status" role="status">
            <span className="watch-spinner" aria-hidden="true" />
            等待手机发送…
          </p>
        )}

        {availability === 'ready' && status === 'starting' && (
          <p className="watch-sync__status" role="status">
            <span className="watch-spinner" aria-hidden="true" />
            正在启动本地接收服务…
          </p>
        )}

        {message && (
          <p
            className={message.kind === 'ok' ? 'watch-hint watch-hint--ok' : 'watch-error'}
            role={message.kind === 'ok' ? 'status' : 'alert'}
          >
            {message.text}
          </p>
        )}

        {message?.kind === 'error' && availability === 'ready' && !server && (
          <button
            type="button"
            className="watch-btn watch-btn--primary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshCw size={13} aria-hidden="true" />
            重试
          </button>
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
