import { useState, type FormEvent } from 'react';
import { AlertCircle, LoaderCircle, LockKeyhole, ShieldCheck, Unlock } from 'lucide-react';
import { VaultCryptoError } from '../lib/vault';
import { LogoMark } from './Brand';
import { PasswordInput } from './PasswordInput';

interface LockScreenProps {
  cryptoAvailable: boolean;
  onUnlock: (password: string) => Promise<void>;
}

export function LockScreen({ cryptoAvailable, onUnlock }: LockScreenProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !cryptoAvailable) return;
    if (!password) {
      setError('请输入主密码');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onUnlock(password);
    } catch (err) {
      if (err instanceof VaultCryptoError && err.code === 'wrong-password') {
        setError('主密码不正确，请重新输入');
      } else {
        setError(err instanceof Error && err.message ? err.message : '解锁失败，请重试');
      }
      setShake((value) => value + 1);
      setBusy(false);
    }
  }

  return (
    <div className="gate gate--lock">
      <div className="gate__bg" aria-hidden="true">
        <span className="orb orb--a" />
        <span className="orb orb--b" />
        <span className="gate__grid" />
      </div>

      <div className="lock__brand">
        <LogoMark size={30} />
        <span>密令</span>
      </div>

      <main className="lock-card">
        <div key={shake} className={`lock-card__logo ${shake ? 'is-shaking' : ''}`}>
          <LogoMark size={64} />
          <span className="lock-card__badge" aria-hidden="true">
            <LockKeyhole size={15} />
          </span>
        </div>
        <span className="eyebrow">保险库已锁定</span>
        <h1>欢迎回来</h1>
        <p className="lock-card__desc">输入主密码，解锁这台设备上的令牌。</p>

        {!cryptoAvailable && (
          <div className="banner banner--warn">
            <AlertCircle size={17} aria-hidden="true" />
            <span>当前环境不支持解密接口，请通过 HTTPS 页面、Windows 版或安卓版打开。</span>
          </div>
        )}

        <form className="lock-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <label className="field">
            <span className="sr-only">主密码</span>
            <PasswordInput
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="输入主密码"
              autoComplete="current-password"
              autoFocus
              disabled={busy || !cryptoAvailable}
            />
          </label>

          {error && (
            <div className="banner banner--error" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="btn btn--primary btn--lg btn--block"
            disabled={busy || !cryptoAvailable}
          >
            {busy ? (
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
            ) : (
              <Unlock size={18} aria-hidden="true" />
            )}
            {busy ? '正在解锁…' : '解锁保险库'}
          </button>
        </form>

        <div className="lock-card__note">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>主密码仅在本机用于解密。密令没有服务器，也无法帮你找回或重置主密码。</span>
        </div>
      </main>

      <p className="gate__foot">密令 · 离线 TOTP 两步验证器</p>
    </div>
  );
}
