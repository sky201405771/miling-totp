import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  ImageUp,
  Link2,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  ALGORITHM_LABEL,
  decodeBase32,
  formatCode,
  getTokenCode,
  normalizeBase32,
  parseImportPayload,
  type TokenDraft,
  type TotpAlgorithm,
} from '../lib/totp';
import { decodeQrImage } from '../lib/qr';
import { tokenFingerprint, type Token } from '../lib/types';
import { Overlay } from './Overlay';
import { TokenTile } from './TokenTile';
import { TotpRing } from './TotpRing';

interface TokenFormProps {
  editing?: Token | null;
  existingTokens: Token[];
  onClose: () => void;
  onSubmit: (draft: TokenDraft, editingId?: string) => Promise<void>;
  onBatchImport: (drafts: TokenDraft[]) => Promise<void>;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function TokenForm({ editing, existingTokens, onClose, onSubmit, onBatchImport }: TokenFormProps) {
  const [issuer, setIssuer] = useState(editing?.issuer ?? '');
  const [account, setAccount] = useState(editing?.account ?? '');
  const [secret, setSecret] = useState(editing?.secret ?? '');
  const [algorithm, setAlgorithm] = useState<TotpAlgorithm>(editing?.algorithm ?? 'SHA1');
  const [digits, setDigits] = useState<6 | 8>(editing?.digits ?? 6);
  const [period, setPeriod] = useState<number>(editing?.period ?? 30);
  const [showSecret, setShowSecret] = useState(false);
  const [advanced, setAdvanced] = useState(
    Boolean(editing && (editing.algorithm !== 'SHA1' || editing.digits !== 6 || editing.period !== 30)),
  );

  const [link, setLink] = useState('');
  const [batch, setBatch] = useState<TokenDraft[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewNow, setPreviewNow] = useState(() => Date.now());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileHandlerRef = useRef<(file: File) => void>(() => undefined);

  const existingFp = useMemo(
    () =>
      new Set(
        existingTokens.filter((token) => token.id !== editing?.id).map((token) => tokenFingerprint(token)),
      ),
    [existingTokens, editing],
  );

  useEffect(() => {
    const timer = window.setInterval(() => setPreviewNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  // 在表单打开期间支持直接 Ctrl+V 粘贴二维码截图
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (batch || busy || decoding) return;
      const items = Array.from(event.clipboardData?.items ?? []);
      const imageItem = items.find((item) => item.kind === 'file' && item.type.startsWith('image/'));
      if (!imageItem) return;
      const file = imageItem.getAsFile();
      if (!file) return;
      event.preventDefault();
      fileHandlerRef.current(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [batch, busy, decoding]);

  const periodOptions = useMemo(() => {
    const values = [30, 60];
    if (!values.includes(period)) values.push(period);
    return values.sort((a, b) => a - b);
  }, [period]);

  const preview = useMemo(() => {
    if (!secret.trim()) return null;
    try {
      const normalized = normalizeBase32(secret);
      decodeBase32(normalized);
      return getTokenCode({ secret: normalized, algorithm, digits, period }, previewNow);
    } catch {
      return null;
    }
  }, [secret, algorithm, digits, period, previewNow]);

  const batchDuplicates = useMemo(() => {
    if (!batch) return [];
    return batch.map((draft) =>
      existingFp.has(tokenFingerprint({ secret: draft.secret, issuer: draft.issuer, account: draft.account })),
    );
  }, [batch, existingFp]);
  const newDrafts = useMemo(
    () => (batch ? batch.filter((_, index) => !batchDuplicates[index]) : []),
    [batch, batchDuplicates],
  );

  function applyDraft(draft: TokenDraft, fillMeta: boolean) {
    setSecret(draft.secret);
    if (fillMeta) {
      setIssuer(draft.issuer === '未命名服务' ? '' : draft.issuer);
      setAccount(draft.account);
      setAlgorithm(draft.algorithm);
      setDigits(draft.digits);
      setPeriod(draft.period);
      if (draft.algorithm !== 'SHA1' || draft.digits !== 6 || draft.period !== 30) setAdvanced(true);
    }
  }

  function handlePayload(text: string) {
    const result = parseImportPayload(text);
    setError(null);
    if (result.drafts.length > 1) {
      setBatch(result.drafts);
      setSkipped(result.skipped);
      setNotice(null);
      return;
    }
    const draft = result.drafts[0];
    applyDraft(draft, result.kind !== 'secret');
    setSkipped(result.skipped);
    setNotice(
      result.kind === 'secret'
        ? '已填入 Base32 密钥，请补充服务名称和账户。'
        : '已识别令牌信息，请确认无误后保存。',
    );
  }

  async function handleFile(file: File) {
    if (decoding) return;
    setDecoding(true);
    setError(null);
    setNotice(null);
    try {
      const text = await decodeQrImage(file);
      handlePayload(text);
    } catch (err) {
      setError(errorMessage(err, '二维码识别失败，请换一张截图重试'));
    } finally {
      setDecoding(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }
  fileHandlerRef.current = (file) => {
    void handleFile(file);
  };

  function handleLinkImport() {
    if (decoding) return;
    const value = link.trim();
    if (!value) {
      setError('请先粘贴 otpauth:// 链接或迁移二维码链接');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      handlePayload(value);
      setLink('');
    } catch (err) {
      setError(errorMessage(err, '链接解析失败，请检查内容是否完整'));
    }
  }

  function resetBatch() {
    setBatch(null);
    setSkipped(0);
    setError(null);
    setNotice(null);
  }

  async function handleBatchImport() {
    if (!batch || batchBusy || newDrafts.length === 0) return;
    setBatchBusy(true);
    setError(null);
    try {
      await onBatchImport(batch);
    } catch (err) {
      setError(errorMessage(err, '导入失败，请重试'));
      setBatchBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || decoding || batch) return;
    setError(null);
    setNotice(null);

    const cleanIssuer = issuer.trim();
    const cleanAccount = account.trim();
    if (!cleanIssuer) {
      setError('请填写服务名称，例如 GitHub、Google 或 阿里云');
      return;
    }
    if (!secret.trim()) {
      setError('请填写 Base32 密钥，或通过二维码截图 / 链接导入');
      return;
    }
    let normalized: string;
    try {
      normalized = normalizeBase32(secret);
      decodeBase32(normalized);
    } catch (err) {
      setError(errorMessage(err, '密钥格式不正确'));
      return;
    }
    const draft: TokenDraft = {
      issuer: cleanIssuer,
      account: cleanAccount,
      secret: normalized,
      algorithm,
      digits,
      period,
    };
    if (existingFp.has(tokenFingerprint(draft))) {
      setError('这个令牌已经存在，无需重复添加');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(draft, editing?.id);
    } catch (err) {
      setError(errorMessage(err, '保存失败，请重试'));
      setBusy(false);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!decoding) setDragOver(true);
  }
  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    if (decoding) return;
    const file = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith('image/'));
    if (!file) {
      setError('请拖入二维码图片文件');
      return;
    }
    void handleFile(file);
  }

  const title = batch ? '导入令牌' : editing ? '编辑令牌' : '添加令牌';
  const subtitle = batch
    ? '迁移二维码中的令牌'
    : editing
      ? '修改名称、账户或高级参数'
      : '二维码截图、otpauth 链接或手动输入';

  return (
    <Overlay
      onClose={onClose}
      labelledBy="token-form-title"
      className="sheet--form"
      fullOnMobile
      closeOnBackdrop={false}
    >
      <form className="token-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <header className="sheet-head">
          <button
            type="button"
            className="icon-btn"
            onClick={batch ? resetBatch : onClose}
            aria-label={batch ? '返回添加令牌' : '返回'}
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <div className="sheet-head__titles">
            <h2 id="token-form-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <span className="sheet-head__spacer" aria-hidden="true" />
        </header>

        {batch ? (
          <div className="sheet-body batch">
            <div className="batch__hero">
              <span className="batch__hero-icon">
                <Sparkles size={22} aria-hidden="true" />
              </span>
              <div>
                <h3>识别到 {batch.length} 个令牌</h3>
                <p>
                  来自迁移二维码
                  {skipped > 0 ? `，另有 ${skipped} 个不受支持的令牌将被跳过` : ''}。
                </p>
              </div>
            </div>

            {error && (
              <div className="banner banner--error" role="alert">
                <AlertCircle size={17} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <ul className="batch__list">
              {batch.map((draft, index) => (
                <li
                  key={`${draft.secret}-${index}`}
                  className={`batch__item ${batchDuplicates[index] ? 'is-duplicate' : ''}`}
                >
                  <TokenTile issuer={draft.issuer} account={draft.account} size="sm" />
                  <div className="batch__item-text">
                    <strong>{draft.issuer}</strong>
                    <span>{draft.account || '未填写账户'}</span>
                  </div>
                  {batchDuplicates[index] ? (
                    <span className="badge">已存在</span>
                  ) : (
                    <span className="badge badge--ok">新令牌</span>
                  )}
                </li>
              ))}
            </ul>

            <div className="batch__actions">
              <button type="button" className="btn btn--ghost btn--lg" onClick={resetBatch} disabled={batchBusy}>
                重新选择
              </button>
              <button
                type="button"
                className="btn btn--primary btn--lg"
                onClick={() => void handleBatchImport()}
                disabled={batchBusy || newDrafts.length === 0}
              >
                {batchBusy ? (
                  <LoaderCircle size={18} className="spin" aria-hidden="true" />
                ) : (
                  <Check size={18} aria-hidden="true" />
                )}
                {batchBusy ? '正在导入…' : `导入 ${newDrafts.length} 个新令牌`}
              </button>
            </div>
            <p className="batch__note">
              {newDrafts.length === 0
                ? '这些令牌都已经存在，无需重复导入。'
                : '已存在的令牌会自动跳过，不会覆盖现有数据。'}
            </p>
          </div>
        ) : (
          <div className="sheet-body">
            <section className="import-box" aria-label="从二维码或链接导入">
              <div
                className={`dropzone ${dragOver ? 'is-drag' : ''} ${decoding ? 'is-busy' : ''}`}
                onDragOver={handleDragOver}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleFile(file);
                  }}
                />
                <span className="dropzone__icon">
                  {decoding ? (
                    <LoaderCircle size={22} className="spin" aria-hidden="true" />
                  ) : (
                    <ImageUp size={22} aria-hidden="true" />
                  )}
                </span>
                <div className="dropzone__text">
                  <strong>{decoding ? '正在识别二维码…' : '从二维码截图导入'}</strong>
                  <span>选择截图或相册图片，也可拖入 / Ctrl+V 粘贴</span>
                </div>
                <button
                  type="button"
                  className="btn btn--soft btn--sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={decoding}
                >
                  {decoding ? '识别中' : '选择图片'}
                </button>
              </div>

              <div className="link-import">
                <div className="input-wrap">
                  <Link2 size={16} className="input-wrap__icon" aria-hidden="true" />
                  <input
                    type="text"
                    className="input input--with-icon"
                    value={link}
                    onChange={(event) => setLink(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleLinkImport();
                      }
                    }}
                    placeholder="粘贴 otpauth:// 链接"
                    aria-label="otpauth 链接"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn--soft"
                  onClick={handleLinkImport}
                  disabled={decoding || !link.trim()}
                >
                  识别链接
                </button>
              </div>

              <p className="hint-line">
                <ShieldCheck size={14} aria-hidden="true" />
                图片仅在本机识别，不会上传。支持 otpauth:// 链接与 Google Authenticator 迁移二维码。
              </p>
            </section>

            {error && (
              <div className="banner banner--error" role="alert">
                <AlertCircle size={17} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {notice && !error && (
              <div className="banner banner--ok" role="status">
                <CheckCircle2 size={17} aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            {preview && (
              <div className="preview-card" aria-label="验证码实时预览">
                <div className="preview-card__text">
                  <span className="eyebrow">实时预览</span>
                  <span className="preview-card__code">{formatCode(preview)}</span>
                </div>
                <TotpRing period={period} now={previewNow} size={44} stroke={4} />
              </div>
            )}

            <div className="form-section-title">
              <span>或手动填写</span>
            </div>

            <div className="form-grid">
              <label className="field">
                <span className="field__label">
                  服务名称 <em>*</em>
                </span>
                <input
                  type="text"
                  className="input"
                  value={issuer}
                  onChange={(event) => setIssuer(event.target.value)}
                  placeholder="例如 GitHub、Google、阿里云"
                  maxLength={40}
                  autoComplete="off"
                  autoCapitalize="words"
                  spellCheck={false}
                />
              </label>
              <label className="field">
                <span className="field__label">账户</span>
                <input
                  type="text"
                  className="input"
                  value={account}
                  onChange={(event) => setAccount(event.target.value)}
                  placeholder="邮箱或用户名（可选）"
                  maxLength={80}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </label>
            </div>

            <label className="field">
              <span className="field__label">
                密钥 <em>*</em>
              </span>
              <div className="input-wrap">
                <input
                  type={showSecret ? 'text' : 'password'}
                  className="input input--mono input--with-action"
                  value={secret}
                  onChange={(event) =>
                    setSecret(event.target.value.toUpperCase().replace(/[\s-]+/g, ''))
                  }
                  placeholder="Base32 密钥，例如 JBSWY3DPEHPK3PXP"
                  maxLength={256}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-describedby="secret-help"
                />
                <button
                  type="button"
                  className="input-action"
                  onClick={() => setShowSecret((value) => !value)}
                  aria-label={showSecret ? '隐藏密钥' : '显示密钥'}
                  title={showSecret ? '隐藏密钥' : '显示密钥'}
                >
                  {showSecret ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              <span className="field__help" id="secret-help">
                仅支持 Base32 密钥（A–Z、2–7），空格和短横线会自动忽略。
              </span>
            </label>

            <div className={`advanced ${advanced ? 'is-open' : ''}`}>
              <button
                type="button"
                className="advanced__toggle"
                onClick={() => setAdvanced((value) => !value)}
                aria-expanded={advanced}
                aria-controls="advanced-panel"
              >
                <span>
                  高级选项
                  <em>
                    {ALGORITHM_LABEL[algorithm]} · {digits} 位 · {period} 秒
                  </em>
                </span>
                <ChevronDown size={18} className="advanced__chevron" aria-hidden="true" />
              </button>
              {advanced && (
                <div className="advanced__panel" id="advanced-panel">
                  <div className="field">
                    <span className="field__label">哈希算法</span>
                    <div className="segmented" role="group" aria-label="哈希算法">
                      {(['SHA1', 'SHA256', 'SHA512'] as TotpAlgorithm[]).map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={`segmented__item ${algorithm === value ? 'is-active' : ''}`}
                          aria-pressed={algorithm === value}
                          onClick={() => setAlgorithm(value)}
                        >
                          {ALGORITHM_LABEL[value]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="advanced__row">
                    <div className="field">
                      <span className="field__label">验证码位数</span>
                      <div className="segmented" role="group" aria-label="验证码位数">
                        {([6, 8] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={`segmented__item ${digits === value ? 'is-active' : ''}`}
                            aria-pressed={digits === value}
                            onClick={() => setDigits(value)}
                          >
                            {value} 位
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="field">
                      <span className="field__label">刷新周期</span>
                      <select
                        className="select"
                        value={period}
                        onChange={(event) => setPeriod(Number(event.target.value))}
                      >
                        {periodOptions.map((value) => (
                          <option key={value} value={value}>
                            {value} 秒{value !== 30 && value !== 60 ? '（导入）' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="field__help">不确定时请保持默认：SHA-1、6 位、30 秒，绝大多数服务都使用这组参数。</p>
                </div>
              )}
            </div>
          </div>
        )}

        {!batch && (
          <footer className="form-actions">
            <button type="button" className="btn btn--ghost btn--lg" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="submit" className="btn btn--primary btn--lg" disabled={busy || decoding}>
              {busy ? (
                <LoaderCircle size={18} className="spin" aria-hidden="true" />
              ) : (
                <Check size={18} aria-hidden="true" />
              )}
              {busy ? '正在保存…' : editing ? '保存修改' : '保存令牌'}
            </button>
          </footer>
        )}
      </form>
    </Overlay>
  );
}
