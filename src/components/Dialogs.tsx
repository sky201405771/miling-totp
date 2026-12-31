import { useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  Download,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  TriangleAlert,
  Unlock,
  Upload,
} from 'lucide-react';
import { VaultCryptoError } from '../lib/vault';
import { passwordStrength } from '../lib/password';
import { Overlay } from './Overlay';
import { PasswordInput } from './PasswordInput';

export type PasswordDialogState =
  | { mode: 'enable' }
  | { mode: 'disable' }
  | { mode: 'export' }
  | { mode: 'import'; filename: string; text: string };

interface PasswordDialogProps {
  state: PasswordDialogState;
  onClose: () => void;
  onEnable: (nextPassword: string) => Promise<void>;
  onDisable: (currentPassword: string) => Promise<void>;
  onExport: (password: string) => Promise<void>;
  onImport: (text: string, password: string) => Promise<void>;
}

function StrengthBar({ password }: { password: string }) {
  const strength = passwordStrength(password);
  if (!password) return null;
  return (
    <div className={`strength strength--${strength.level}`} aria-live="polite">
      <span className="strength__bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="strength__label">密码强度：{strength.label}</span>
    </div>
  );
}

export function PasswordDialog({
  state,
  onClose,
  onEnable,
  onDisable,
  onExport,
  onImport,
}: PasswordDialogProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const copy = (() => {
    switch (state.mode) {
      case 'enable':
        return {
          icon: <ShieldCheck size={22} aria-hidden="true" />,
          tone: 'accent',
          title: '开启主密码保护',
          description: '设置后，所有令牌都会以 AES-256-GCM 加密保存在本机，每次打开密令都需要输入主密码。',
          submit: '开启保护',
        };
      case 'disable':
        return {
          icon: <Unlock size={22} aria-hidden="true" />,
          tone: 'warn',
          title: '关闭主密码保护',
          description: '关闭后，令牌将以未加密的形式保存在这台设备上。任何能使用这台设备的人都可以查看验证码。',
          submit: '确认关闭',
        };
      case 'export':
        return {
          icon: <Download size={22} aria-hidden="true" />,
          tone: 'accent',
          title: '导出加密备份',
          description: '为备份设置一个独立密码。在手机或 Windows 上导入这份备份时，需要输入这个密码。',
          submit: '生成加密备份',
        };
      case 'import':
        return {
          icon: <Upload size={22} aria-hidden="true" />,
          tone: 'accent',
          title: '导入加密备份',
          description: `请输入备份文件「${state.filename}」的加密密码。导入的令牌会合并到当前保险库，重复项自动跳过。`,
          submit: '解锁并导入',
        };
    }
  })();

  const needsNew = state.mode === 'enable' || state.mode === 'export';
  const needsCurrent = state.mode === 'disable' || state.mode === 'import';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);

    if (needsNew) {
      if (newPassword.length < 6) {
        setError('密码至少需要 6 位字符');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('两次输入的密码不一致，请重新确认');
        return;
      }
    }
    if (needsCurrent && !currentPassword) {
      setError(state.mode === 'import' ? '请输入备份密码' : '请输入当前主密码');
      return;
    }

    setBusy(true);
    try {
      if (state.mode === 'enable') await onEnable(newPassword);
      else if (state.mode === 'disable') await onDisable(currentPassword);
      else if (state.mode === 'export') await onExport(newPassword);
      else await onImport(state.text, currentPassword);
    } catch (err) {
      if (state.mode === 'import' && err instanceof VaultCryptoError && err.code === 'wrong-password') {
        setError('备份密码不正确，请重新输入');
      } else {
        setError(err instanceof Error && err.message ? err.message : '操作失败，请重试');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Overlay onClose={busy ? undefined : onClose} labelledBy="password-dialog-title" className="sheet--dialog" autoFocus>
      <form className="dialog" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="dialog__head">
          <span className={`dialog__icon dialog__icon--${copy.tone}`}>{copy.icon}</span>
          <h2 id="password-dialog-title">{copy.title}</h2>
          <p>{copy.description}</p>
        </div>

        <div className="dialog__body">
          {state.mode === 'disable' && (
            <div className="banner banner--warn">
              <TriangleAlert size={17} aria-hidden="true" />
              <span>关闭后，令牌将不再受主密码保护。建议先导出加密备份。</span>
            </div>
          )}

          {needsCurrent && (
            <label className="field">
              <span className="field__label">{state.mode === 'import' ? '备份密码' : '当前主密码'}</span>
              <PasswordInput
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                placeholder={state.mode === 'import' ? '输入备份文件的加密密码' : '输入当前使用的主密码'}
                autoComplete="current-password"
                data-autofocus
                disabled={busy}
              />
            </label>
          )}

          {needsNew && (
            <>
              <label className="field">
                <span className="field__label">{state.mode === 'export' ? '备份密码' : '新主密码'}</span>
                <PasswordInput
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="至少 6 位，建议字母数字组合"
                  autoComplete="new-password"
                  data-autofocus
                  disabled={busy}
                />
                <StrengthBar password={newPassword} />
              </label>
              <label className="field">
                <span className="field__label">确认密码</span>
                <PasswordInput
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="再次输入密码"
                  autoComplete="new-password"
                  disabled={busy}
                />
              </label>
            </>
          )}

          {state.mode === 'enable' && (
            <p className="dialog__note">
              <KeyRound size={14} aria-hidden="true" />
              主密码只在本机用于加解密，无法找回，请务必牢记。
            </p>
          )}
          {state.mode === 'export' && (
            <p className="dialog__note">
              <KeyRound size={14} aria-hidden="true" />
              备份密码独立于主密码，请妥善保存；丢失后备份无法恢复。
            </p>
          )}

          {error && (
            <div className="banner banner--error" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost btn--lg" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button
            type="submit"
            className={`btn btn--lg ${state.mode === 'disable' ? 'btn--danger' : 'btn--primary'}`}
            disabled={busy}
          >
            {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />}
            {busy ? '处理中…' : copy.submit}
          </button>
        </div>
      </form>
    </Overlay>
  );
}

interface ConfirmDialogProps {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  tone?: 'danger' | 'primary';
  icon?: ReactNode;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  busyLabel = '处理中…',
  tone = 'danger',
  icon,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '操作失败，请重试');
      setBusy(false);
    }
  }

  const danger = tone === 'danger';

  return (
    <Overlay onClose={busy ? undefined : onClose} labelledBy="confirm-dialog-title" className="sheet--dialog" autoFocus>
      <div className="dialog">
        <div className="dialog__head">
          <span className={`dialog__icon ${danger ? 'dialog__icon--danger' : 'dialog__icon--accent'}`}>
            {icon ?? (danger ? <TriangleAlert size={22} aria-hidden="true" /> : <ShieldCheck size={22} aria-hidden="true" />)}
          </span>
          <h2 id="confirm-dialog-title">{title}</h2>
          <div className="dialog__desc">{description}</div>
        </div>

        <div className="dialog__body">
          {error && (
            <div className="banner banner--error" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost btn--lg" onClick={onClose} disabled={busy} data-autofocus>
            取消
          </button>
          <button
            type="button"
            className={`btn btn--lg ${danger ? 'btn--danger' : 'btn--primary'}`}
            onClick={() => void handleConfirm()}
            disabled={busy}
          >
            {busy && <LoaderCircle size={18} className="spin" aria-hidden="true" />}
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
