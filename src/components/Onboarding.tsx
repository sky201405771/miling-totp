import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Info,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { passwordStrength } from '../lib/password';
import { BrandLock } from './Brand';
import { PasswordInput } from './PasswordInput';

interface OnboardingProps {
  cryptoAvailable: boolean;
  onSetup: (password: string | null) => Promise<void>;
}

export function Onboarding({ cryptoAvailable, onSetup }: OnboardingProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'create' | 'skip' | null>(null);
  const strength = passwordStrength(password);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyAction) return;
    setError(null);
    if (password.length < 6) {
      setError('主密码至少需要 6 位字符');
      return;
    }
    if (password !== confirm) {
      setError('两次输入的主密码不一致，请重新确认');
      return;
    }
    setBusyAction('create');
    try {
      await onSetup(password);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '创建保险库失败，请重试');
      setBusyAction(null);
    }
  }

  async function handleSkip() {
    if (busyAction) return;
    setError(null);
    setBusyAction('skip');
    try {
      await onSetup(null);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '初始化失败，请检查存储权限后重试');
      setBusyAction(null);
    }
  }

  return (
    <div className="gate gate--setup">
      <div className="gate__bg" aria-hidden="true">
        <span className="orb orb--a" />
        <span className="orb orb--b" />
        <span className="orb orb--c" />
        <span className="gate__grid" />
      </div>

      <div className="setup">
        <section className="setup__intro">
          <BrandLock />

          <div className="setup__copy">
            <span className="setup__eyebrow">
              <i aria-hidden="true" />
              离线两步验证器
            </span>
            <h1>
              两步验证，
              <br />
              <span className="grad-text">握在自己手里。</span>
            </h1>
            <p>
              为 GitHub、Google、阿里云等账户生成动态验证码。没有账号体系，没有云端同步，也没有任何网络请求。
            </p>
          </div>

          <ul className="setup__features">
            <li>
              <span className="feature-icon">
                <WifiOff size={18} aria-hidden="true" />
              </span>
              <div>
                <strong>完全离线</strong>
                <span>验证码在本机实时计算</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <ShieldCheck size={18} aria-hidden="true" />
              </span>
              <div>
                <strong>AES-256 加密</strong>
                <span>主密码不会离开你的设备</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <ArrowLeftRight size={18} aria-hidden="true" />
              </span>
              <div>
                <strong>手机 / Windows</strong>
                <span>加密备份一键迁移</span>
              </div>
            </li>
          </ul>
        </section>

        <section className="setup__panel" aria-label="创建保险库">
          <div className="auth-card">
            <div className="auth-card__top">
              <span className="auth-card__icon">
                <LockKeyhole size={21} aria-hidden="true" />
              </span>
              <span className="auth-card__step">第 1 步 · 保护你的令牌</span>
            </div>
            <h2>创建本地保险库</h2>
            <p className="auth-card__desc">
              设置一个只有你知道的主密码。它只在本机用于加密，不会上传，也无法找回。
            </p>

            {cryptoAvailable ? (
              <form className="auth-form" onSubmit={(event) => void handleCreate(event)} noValidate>
                <label className="field">
                  <span className="field__label">主密码</span>
                  <PasswordInput
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="至少 6 位，建议字母数字组合"
                    autoComplete="new-password"
                    disabled={Boolean(busyAction)}
                  />
                  {password && (
                    <div className={`strength strength--${strength.level}`} aria-live="polite">
                      <span className="strength__bars" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="strength__label">密码强度：{strength.label}</span>
                    </div>
                  )}
                </label>
                <label className="field">
                  <span className="field__label">确认主密码</span>
                  <PasswordInput
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    placeholder="再次输入主密码"
                    autoComplete="new-password"
                    disabled={Boolean(busyAction)}
                  />
                </label>

                {error && (
                  <div className="banner banner--error" role="alert">
                    <AlertCircle size={17} aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={Boolean(busyAction)}>
                  {busyAction === 'create' ? (
                    <LoaderCircle size={18} className="spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck size={18} aria-hidden="true" />
                  )}
                  {busyAction === 'create' ? '正在创建加密保险库…' : '启用主密码并开始'}
                </button>
              </form>
            ) : (
              <>
                <div className="banner banner--warn">
                  <AlertCircle size={17} aria-hidden="true" />
                  <span>
                    当前页面未提供加密接口（需要 HTTPS 或本地应用）。你仍可使用离线验证码，但无法启用主密码。
                  </span>
                </div>
                {error && (
                  <div className="banner banner--error" role="alert">
                    <AlertCircle size={17} aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}
              </>
            )}

            {cryptoAvailable && (
              <div className="auth-divider" aria-hidden="true">
                <span>或</span>
              </div>
            )}

            <button
              type="button"
              className={`btn btn--lg btn--block ${cryptoAvailable ? 'btn--ghost' : 'btn--primary'}`}
              onClick={() => void handleSkip()}
              disabled={Boolean(busyAction)}
            >
              {busyAction === 'skip' ? (
                <LoaderCircle size={18} className="spin" aria-hidden="true" />
              ) : null}
              {busyAction === 'skip' ? '正在准备…' : '暂不设置主密码，直接使用'}
              {busyAction !== 'skip' && <ArrowRight size={17} aria-hidden="true" />}
            </button>

            {cryptoAvailable && (
              <p className="auth-card__foot">
                <Info size={13} aria-hidden="true" />
                暂不设置时，令牌以未加密形式保存在本机；之后可随时在「设置」中开启主密码。
              </p>
            )}
          </div>
        </section>
      </div>

      <p className="gate__foot">密令不会上传、同步或备份你的任何数据 · 所有密钥只保存在这台设备</p>
    </div>
  );
}
