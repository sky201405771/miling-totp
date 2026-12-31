import { useEffect, useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlertCircle, CheckCircle2, LoaderCircle, RefreshCw, Watch } from 'lucide-react';
import type { Token } from '../lib/types';
import {
  encryptSyncPayload,
  formatPairingCode,
  formatWatchAddress,
  isPairingCode,
  normalizePairingCode,
  parseWatchAddress,
} from '../lib/watchSync';
import {
  discoverWatchDevices,
  sendVaultToWatch,
  watchSyncAvailable,
  type WatchDevice,
} from '../lib/watchSyncNative';
import { Overlay } from './Overlay';

type Phase = 'checking' | 'ready' | 'unavailable' | 'sent';

interface WatchSyncDialogProps {
  tokens: Token[];
  onClose: () => void;
}

export function WatchSyncDialog({ tokens, onClose }: WatchSyncDialogProps) {
  const [phase, setPhase] = useState<Phase>('checking');
  const [devices, setDevices] = useState<WatchDevice[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDiscovering(false);
    if (scan === 0) setPhase('checking');
    void (async () => {
      const ok = await watchSyncAvailable();
      if (cancelled) return;
      if (!ok) {
        setPhase('unavailable');
        return;
      }
      setPhase('ready');
      setDiscovering(true);
      const found = await discoverWatchDevices();
      if (cancelled) return;
      setDevices(found);
      setDiscovering(false);
      if (found.length > 0) {
        setAddress((current) =>
          current.trim() ? current : formatWatchAddress(found[0].host, found[0].port),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scan]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || phase !== 'ready') return;
    setError(null);
    if (!isPairingCode(code)) {
      setError('请输入手表上显示的 8 位配对码');
      return;
    }
    const target = parseWatchAddress(address);
    if (!target) {
      setError('请输入手表地址（例如 192.168.1.23:47820），可在手表「从手机同步」页面查看');
      return;
    }
    if (tokens.length === 0) {
      setError('当前没有可同步的令牌');
      return;
    }
    setBusy(true);
    try {
      const payload = await encryptSyncPayload(tokens, code);
      await sendVaultToWatch(target.host, target.port, payload);
      setPhase('sent');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '发送失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  const selectedTarget = parseWatchAddress(address);

  return (
    <Overlay onClose={busy ? undefined : onClose} labelledBy="watch-sync-title" className="sheet--dialog" autoFocus>
      <form className="dialog" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="dialog__head">
          <span className="dialog__icon dialog__icon--accent">
            <Watch size={22} aria-hidden="true" />
          </span>
          <h2 id="watch-sync-title">同步到手表</h2>
          <p>
            让手机和手表连接同一个 Wi-Fi，在手表上打开「密令 → 设置 → 从手机同步」，把表盘上的 8 位配对码和地址填在下面。令牌会用配对码加密后只在局域网内发送。
          </p>
        </div>

        <div className="dialog__body">
          {phase === 'checking' && (
            <p className="dialog__note">
              <LoaderCircle size={14} className="spin" aria-hidden="true" />
              正在检查网络…
            </p>
          )}

          {phase === 'unavailable' && (
            <div className="banner banner--warn" role="status">
              <AlertCircle size={17} aria-hidden="true" />
              <span>
                {Capacitor.isNativePlatform()
                  ? '未检测到可用网络，请先让手机和手表连接同一个 Wi-Fi。'
                  : '浏览器预览不支持局域网同步，请在 Android 手机版中使用。'}
              </span>
            </div>
          )}

          {phase === 'sent' ? (
            <div className="banner banner--ok" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>
                已发送 {tokens.length} 个令牌。手表会自动接收并合并，请查看手表屏幕上的结果。
              </span>
            </div>
          ) : (
            <>
              <label className="field">
                <span className="field__label">手表上的 8 位配对码</span>
                <input
                  className="input input--pairing"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="1234 5678"
                  value={formatPairingCode(code)}
                  onChange={(event) => setCode(normalizePairingCode(event.target.value))}
                  disabled={busy || phase !== 'ready'}
                  data-autofocus
                />
              </label>
              <label className="field">
                <span className="field__label">手表地址（同一 Wi-Fi）</span>
                <input
                  className="input"
                  type="text"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="192.168.1.23:47820"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  disabled={busy || phase !== 'ready'}
                />
              </label>

              {phase === 'ready' && (
                <>
                  {devices.length > 0 && (
                    <div className="watch-found" role="group" aria-label="已发现的手表">
                      {devices.map((device) => {
                        const text = formatWatchAddress(device.host, device.port);
                        const active =
                          selectedTarget?.host === device.host && selectedTarget?.port === device.port;
                        return (
                          <button
                            key={text}
                            type="button"
                            className={`watch-found__item ${active ? 'is-active' : ''}`}
                            onClick={() => setAddress(text)}
                            disabled={busy}
                          >
                            <Watch size={14} aria-hidden="true" />
                            {text}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="dialog__note">
                    {discovering ? (
                      <>
                        <LoaderCircle size={14} className="spin" aria-hidden="true" />
                        正在查找同一 Wi-Fi 下的手表…
                      </>
                    ) : devices.length > 0 ? (
                      <>
                        <Watch size={14} aria-hidden="true" />
                        已找到 {devices.length} 台手表，点选即可填入地址。
                      </>
                    ) : (
                      <>
                        <Watch size={14} aria-hidden="true" />
                        没找到手表？请确认手表已打开「从手机同步」页并连接同一 Wi-Fi，然后重新搜索，或手动填写表盘上显示的地址。
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => setScan((value) => value + 1)}
                    disabled={busy || discovering || phase !== 'ready'}
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    重新搜索
                  </button>
                </>
              )}

              {error && (
                <div className="banner banner--error" role="alert">
                  <AlertCircle size={17} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="dialog__actions">
          {phase === 'sent' ? (
            <button type="button" className="btn btn--primary btn--lg btn--block" onClick={onClose}>
              完成
            </button>
          ) : (
            <>
              <button type="button" className="btn btn--ghost btn--lg" onClick={onClose} disabled={busy}>
                取消
              </button>
              <button type="submit" className="btn btn--primary btn--lg" disabled={busy || phase !== 'ready'}>
                {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />}
                {busy ? '发送中…' : '发送到手表'}
              </button>
            </>
          )}
        </div>
      </form>
    </Overlay>
  );
}
