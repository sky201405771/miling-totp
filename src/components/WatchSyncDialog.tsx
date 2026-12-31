import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, LoaderCircle, Watch } from 'lucide-react';
import type { Token } from '../lib/types';
import {
  encryptSyncPayload,
  formatPairingCode,
  isPairingCode,
  normalizePairingCode,
} from '../lib/watchSync';
import { publishVaultToWatch, watchSyncAvailable } from '../lib/watchSyncNative';
import { Overlay } from './Overlay';

type Phase = 'checking' | 'ready' | 'unavailable' | 'sent';

interface WatchSyncDialogProps {
  tokens: Token[];
  onClose: () => void;
}

export function WatchSyncDialog({ tokens, onClose }: WatchSyncDialogProps) {
  const [phase, setPhase] = useState<Phase>('checking');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void watchSyncAvailable().then((ok) => {
      if (!cancelled) setPhase(ok ? 'ready' : 'unavailable');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy || phase !== 'ready') return;
    setError(null);
    if (!isPairingCode(code)) {
      setError('请输入手表上显示的 8 位配对码');
      return;
    }
    if (tokens.length === 0) {
      setError('当前没有可同步的令牌');
      return;
    }
    setBusy(true);
    try {
      const payload = await encryptSyncPayload(tokens, code);
      await publishVaultToWatch(payload);
      setPhase('sent');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '发送失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Overlay onClose={busy ? undefined : onClose} labelledBy="watch-sync-title" className="sheet--dialog" autoFocus>
      <form className="dialog" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="dialog__head">
          <span className="dialog__icon dialog__icon--accent">
            <Watch size={22} aria-hidden="true" />
          </span>
          <h2 id="watch-sync-title">同步到手表</h2>
          <p>
            在手表上打开「密令 → 设置 → 从手机同步」，把表盘上的 8 位配对码填在下面。令牌会用配对码加密后再发送，传输通道只能看到密文。
          </p>
        </div>

        <div className="dialog__body">
          {phase === 'checking' && (
            <p className="dialog__note">
              <LoaderCircle size={14} className="spin" aria-hidden="true" />
              正在检查手表连接能力…
            </p>
          )}

          {phase === 'unavailable' && (
            <div className="banner banner--warn" role="status">
              <AlertCircle size={17} aria-hidden="true" />
              <span>未检测到可用的 Google Play 服务，无法通过设备通道发送。你仍可在手表上手动添加令牌。</span>
            </div>
          )}

          {phase === 'sent' ? (
            <div className="banner banner--ok" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>
                已发送 {tokens.length} 个令牌。请回到手表，保持「从手机同步」页面开启并轻点「接收手机数据」。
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
              {phase === 'ready' && (
                <p className="dialog__note">
                  <Watch size={14} aria-hidden="true" />
                  每次进入手表的同步页配对码都会刷新，请以手表当前显示为准。
                </p>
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
