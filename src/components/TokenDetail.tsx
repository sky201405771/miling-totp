import { Check, Clock3, Copy, KeyRound, Pencil, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { formatCode, getCountdown, getTokenCode, maskCode, ALGORITHM_LABEL } from '../lib/totp';
import type { Token } from '../lib/types';
import { useCopyAction } from '../hooks/useCopyAction';
import { TokenTile } from './TokenTile';
import { TotpRing } from './TotpRing';

interface TokenDetailProps {
  token: Token;
  now: number;
  hidden: boolean;
  onCopy: (code: string) => Promise<boolean>;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onRequestDelete: () => void;
}

export function TokenDetail({
  token,
  now,
  hidden,
  onCopy,
  onToggleFavorite,
  onEdit,
  onRequestDelete,
}: TokenDetailProps) {
  const code = getTokenCode(token, now);
  const { progress, remainingMs } = getCountdown(token.period, now);
  const { copied, trigger } = useCopyAction(() => onCopy(code));
  const urgent = remainingMs <= 5000;
  const remainingPercent = Math.max(0, Math.min(100, (1 - progress) * 100));
  const created = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(token.createdAt));

  return (
    <div className="detail">
      <section className={`hero ${urgent ? 'is-urgent' : ''}`} aria-label="当前令牌">
        <div className="hero__glow" aria-hidden="true" />
        <div className="hero__grid" aria-hidden="true" />

        <header className="hero__top">
          <div className="hero__identity">
            <TokenTile issuer={token.issuer} account={token.account} size="lg" />
            <div className="hero__names">
              <div className="hero__issuer-row">
                <h2>{token.issuer}</h2>
                {token.favorite && (
                  <span className="hero__fav-badge">
                    <Star size={12} fill="currentColor" aria-hidden="true" /> 已收藏
                  </span>
                )}
              </div>
              <p>{token.account || '未填写账户'}</p>
            </div>
          </div>
          <div className="hero__tools">
            <button
              type="button"
              className={`icon-btn icon-btn--hero ${token.favorite ? 'is-active' : ''}`}
              onClick={onToggleFavorite}
              aria-label={token.favorite ? '取消收藏' : '收藏令牌'}
              title={token.favorite ? '取消收藏' : '收藏令牌'}
            >
              <Star size={18} fill={token.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--hero"
              onClick={onEdit}
              aria-label="编辑令牌"
              title="编辑令牌"
            >
              <Pencil size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--hero icon-btn--danger"
              onClick={onRequestDelete}
              aria-label="删除令牌"
              title="删除令牌"
            >
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="hero__body">
          <div className="hero__code-block">
            <span className="eyebrow">当前验证码</span>
            <button
              type="button"
              className={`hero__code ${copied ? 'is-copied' : ''} ${hidden ? 'is-masked' : ''}`}
              onClick={() => void trigger()}
              aria-label={copied ? '验证码已复制' : '复制当前验证码'}
              title={hidden ? '验证码已隐藏，点击仍可复制' : '点击复制验证码'}
            >
              {hidden ? maskCode(code) : formatCode(code)}
            </button>
            <div className="hero__actions">
              <button
                type="button"
                className={`btn btn--primary btn--lg hero__copy-btn ${copied ? 'is-copied' : ''}`}
                onClick={() => void trigger()}
              >
                {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                {copied ? '已复制' : '复制验证码'}
              </button>
              <span className="hero__hint">
                <Clock3 size={14} aria-hidden="true" />
                复制后 30 秒自动清除剪贴板
              </span>
            </div>
          </div>

          <div className="hero__timer">
            <TotpRing period={token.period} now={now} size={156} stroke={5} large />
            <span className="hero__timer-label">每 {token.period} 秒刷新</span>
          </div>
        </div>

        <footer className="hero__footer">
          <div className="hero__progress" aria-hidden="true">
            <span style={{ width: `${remainingPercent}%` }} />
          </div>
          <div className="hero__meta">
            <span>
              {ALGORITHM_LABEL[token.algorithm]} · {token.digits} 位 · {token.period} 秒周期
            </span>
            <span className="hero__meta-key">
              <kbd>C</kbd> 快速复制
            </span>
          </div>
        </footer>
      </section>

      <div className="detail__grid">
        <section className="detail-card">
          <h3>
            <span className="detail-card__icon">
              <KeyRound size={16} aria-hidden="true" />
            </span>
            令牌信息
          </h3>
          <dl className="meta-list">
            <div>
              <dt>服务</dt>
              <dd>{token.issuer}</dd>
            </div>
            <div>
              <dt>账户</dt>
              <dd>{token.account || '未填写'}</dd>
            </div>
            <div>
              <dt>算法</dt>
              <dd>{ALGORITHM_LABEL[token.algorithm]}</dd>
            </div>
            <div>
              <dt>验证码位数</dt>
              <dd>{token.digits} 位</dd>
            </div>
            <div>
              <dt>刷新周期</dt>
              <dd>{token.period} 秒</dd>
            </div>
            <div>
              <dt>添加日期</dt>
              <dd>{created}</dd>
            </div>
          </dl>
        </section>

        <section className="detail-card detail-card--tips">
          <h3>
            <span className="detail-card__icon">
              <ShieldCheck size={16} aria-hidden="true" />
            </span>
            安全提示
          </h3>
          <ul className="tips">
            <li>
              <strong>验证码只在本机生成。</strong>
              <span>密令不联网、不同步，也不会把密钥发送到任何服务器。</span>
            </li>
            <li>
              <strong>不要截图或转发验证码。</strong>
              <span>任何拿到验证码的人都可以在有效期内登录你的账户。</span>
            </li>
            <li>
              <strong>定期导出加密备份。</strong>
              <span>更换设备或重装系统前，请先在「设置」中导出备份文件。</span>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
