import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, LoaderCircle, Star, Trash2 } from 'lucide-react';
import {
  ALGORITHM_LABEL,
  parseImportPayload,
  type TotpAlgorithm,
} from '../lib/totp';
import { tokenFingerprint, type Token } from '../lib/types';

export interface WatchDraft {
  issuer: string;
  account: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: 6 | 8;
  period: number;
}

interface WatchFormProps {
  editing: Token | null;
  existingTokens: Token[];
  onCancel: () => void;
  onSave: (draft: WatchDraft, editingId?: string) => Promise<void>;
  onDelete: (token: Token) => Promise<void>;
  onToggleFavorite: (token: Token) => Promise<void>;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function WatchForm({
  editing,
  existingTokens,
  onCancel,
  onSave,
  onDelete,
  onToggleFavorite,
}: WatchFormProps) {
  const [issuer, setIssuer] = useState(editing?.issuer ?? '');
  const [account, setAccount] = useState(editing?.account ?? '');
  const [secretInput, setSecretInput] = useState(editing?.secret ?? '');
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>(editing?.algorithm ?? 'SHA1');
  const [digits, setDigits] = useState<6 | 8>(editing?.digits ?? 6);
  const [period, setPeriod] = useState<number>(editing?.period ?? 30);
  const [linkHint, setLinkHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const confirmTimer = useRef<number | null>(null);

  const linkLike = useMemo(() => /^otpauth(-migration)?:\/\//i.test(secretInput.trim()), [secretInput]);

  function applyParsed(value: string, overwriteNames: boolean): void {
    const trimmed = value.trim();
    if (!/^otpauth(-migration)?:\/\//i.test(trimmed)) {
      setLinkHint(null);
      return;
    }
    try {
      const parsed = parseImportPayload(trimmed);
      const draft = parsed.drafts[0];
      if (!draft) {
        setLinkHint(null);
        return;
      }
      setAlgorithm(draft.algorithm);
      setDigits(draft.digits);
      setPeriod(draft.period);
      if (overwriteNames) {
        if (draft.issuer) setIssuer(draft.issuer);
        if (draft.account) setAccount(draft.account);
      }
      if (parsed.kind === 'migration') {
        setLinkHint(
          parsed.drafts.length > 1
            ? `已识别迁移码，将使用第 1 个（共 ${parsed.drafts.length} 个）`
            : '已识别迁移码',
        );
      } else {
        setLinkHint('已识别链接');
      }
    } catch {
      setLinkHint(null);
    }
  }

  function handleSecretChange(value: string): void {
    setSecretInput(value);
    setError(null);
    applyParsed(value, true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setStatus(null);

    let parsed;
    try {
      parsed = parseImportPayload(secretInput);
    } catch (err) {
      setError(messageOf(err, '请检查密钥或链接'));
      return;
    }
    const draft = parsed.drafts[0];
    if (!draft) {
      setError('没有可用的令牌数据');
      return;
    }
    const finalIssuer = issuer.trim() || draft.issuer.trim();
    const finalAccount = account.trim() || draft.account.trim();
    const fromLink = parsed.kind !== 'secret';
    const finalAlgorithm = fromLink ? draft.algorithm : algorithm;
    const finalDigits = fromLink ? draft.digits : digits;
    const finalPeriod = fromLink ? draft.period : period;

    const fp = tokenFingerprint({
      secret: draft.secret,
      issuer: finalIssuer || finalAccount || '未命名服务',
      account: finalAccount,
    });
    const duplicate = existingTokens.some(
      (token) => token.id !== editing?.id && tokenFingerprint(token) === fp,
    );
    if (duplicate) {
      setError('已存在相同的令牌，无需重复添加');
      return;
    }

    setBusy(true);
    try {
      await onSave(
        {
          issuer: finalIssuer,
          account: finalAccount,
          secret: draft.secret,
          algorithm: finalAlgorithm,
          digits: finalDigits,
          period: finalPeriod,
        },
        editing?.id,
      );
    } catch (err) {
      setError(messageOf(err, '保存失败，请重试'));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFavorite(): Promise<void> {
    if (!editing || busy) return;
    setError(null);
    try {
      await onToggleFavorite(editing);
      setStatus(editing.favorite ? '已取消收藏' : '已设为收藏');
    } catch (err) {
      setError(messageOf(err, '操作失败，请重试'));
    }
  }

  async function handleDelete(): Promise<void> {
    if (!editing || busy) return;
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      setStatus('再次轻点「确认删除」即可移除');
      if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current);
      confirmTimer.current = window.setTimeout(() => {
        setConfirmingDelete(false);
        setStatus(null);
      }, 4000);
      return;
    }
    if (confirmTimer.current !== null) window.clearTimeout(confirmTimer.current);
    setBusy(true);
    setError(null);
    try {
      await onDelete(editing);
    } catch (err) {
      setError(messageOf(err, '删除失败，请重试'));
      setBusy(false);
      setConfirmingDelete(false);
    }
  }

  return (
    <div className="watch-screen">
      <header className="watch-head">
        <button type="button" className="watch-head__btn" onClick={onCancel} aria-label="返回">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <h2>{editing ? '编辑令牌' : '添加令牌'}</h2>
        <span className="watch-head__btn watch-head__btn--ghost" aria-hidden="true" />
      </header>

      <form className="watch-scroll watch-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <label className="watch-field">
          <span>发行方</span>
          <input
            type="text"
            value={issuer}
            onChange={(event) => setIssuer(event.target.value)}
            placeholder="例如 GitHub"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
          />
        </label>
        <label className="watch-field">
          <span>账户（可选）</span>
          <input
            type="text"
            value={account}
            onChange={(event) => setAccount(event.target.value)}
            placeholder="邮箱或用户名"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
          />
        </label>
        <label className="watch-field">
          <span>密钥或 otpauth 链接</span>
          <textarea
            rows={2}
            value={secretInput}
            onChange={(event) => handleSecretChange(event.target.value)}
            placeholder="Base32 密钥或粘贴链接"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={busy}
          />
        </label>
        {linkHint && <p className="watch-hint watch-hint--ok">{linkHint}</p>}

        <div className="watch-opts" role="group" aria-label="高级选项">
          <button
            type="button"
            className="watch-opt"
            onClick={() =>
              setAlgorithm(algorithm === 'SHA1' ? 'SHA256' : algorithm === 'SHA256' ? 'SHA512' : 'SHA1')
            }
            aria-label={`哈希算法 ${ALGORITHM_LABEL[algorithm]}，轻点切换`}
            disabled={busy || linkLike}
          >
            {ALGORITHM_LABEL[algorithm]}
          </button>
          <button
            type="button"
            className="watch-opt"
            onClick={() => setDigits(digits === 6 ? 8 : 6)}
            aria-label={`验证码位数 ${digits} 位，轻点切换`}
            disabled={busy || linkLike}
          >
            {digits} 位
          </button>
          <button
            type="button"
            className="watch-opt"
            onClick={() => setPeriod(period === 30 ? 60 : 30)}
            aria-label={`刷新周期 ${period} 秒，轻点切换`}
            disabled={busy || linkLike}
          >
            {period} 秒
          </button>
        </div>

        {editing && (
          <div className="watch-form__row">
            <button
              type="button"
              className="watch-btn watch-btn--ghost"
              onClick={() => void handleToggleFavorite()}
              disabled={busy}
            >
              <Star size={13} aria-hidden="true" />
              {editing.favorite ? '取消收藏' : '收藏'}
            </button>
            <button
              type="button"
              className={`watch-btn ${confirmingDelete ? 'watch-btn--danger-solid' : 'watch-btn--danger'}`}
              onClick={() => void handleDelete()}
              disabled={busy}
            >
              <Trash2 size={13} aria-hidden="true" />
              {confirmingDelete ? '确认删除' : '删除'}
            </button>
          </div>
        )}

        {error && (
          <p className="watch-error" role="alert">
            {error}
          </p>
        )}
        {status && (
          <p className="watch-hint" role="status">
            {status}
          </p>
        )}

        <button type="submit" className="watch-btn watch-btn--primary" disabled={busy}>
          {busy && <LoaderCircle size={13} className="spin" aria-hidden="true" />}
          {busy ? '保存中…' : '保存'}
        </button>
      </form>
    </div>
  );
}
