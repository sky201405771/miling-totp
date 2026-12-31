import { Check, Copy, Pencil, Star, Trash2, X } from 'lucide-react';
import { ALGORITHM_LABEL, formatCode, getTokenCode, maskCode } from '../lib/totp';
import type { Token } from '../lib/types';
import { useCopyAction } from '../hooks/useCopyAction';
import { Overlay } from './Overlay';
import { TokenTile } from './TokenTile';

interface TokenSheetProps {
  token: Token;
  now: number;
  hidden: boolean;
  onClose: () => void;
  onCopy: (code: string) => Promise<boolean>;
  onToggleFavorite: () => void;
  onEdit: () => void;
  onRequestDelete: () => void;
}

export function TokenSheet({
  token,
  now,
  hidden,
  onClose,
  onCopy,
  onToggleFavorite,
  onEdit,
  onRequestDelete,
}: TokenSheetProps) {
  const code = getTokenCode(token, now);
  const { copied, trigger } = useCopyAction(() => onCopy(code));
  const created = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(token.createdAt));

  return (
    <Overlay
      onClose={onClose}
      labelledBy="token-sheet-title"
      className="sheet--token"
      fullOnMobile
      autoFocus
    >
      <header className="sheet-head sheet-head--center">
        <span className="sheet-head__spacer" aria-hidden="true" />
        <h2 id="token-sheet-title">令牌详情</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="token-sheet__body">
        <div className="token-sheet__identity">
          <TokenTile issuer={token.issuer} account={token.account} size="xl" />
          <h3>{token.issuer}</h3>
          <p>{token.account || '未填写账户'}</p>
        </div>

        <button
          type="button"
          className={`token-sheet__code ${copied ? 'is-copied' : ''} ${hidden ? 'is-masked' : ''}`}
          onClick={() => void trigger()}
          aria-label={copied ? '验证码已复制' : '复制验证码'}
        >
          <span className="token-code">{hidden ? maskCode(code) : formatCode(code)}</span>
          <span className="token-sheet__copy">
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copied ? '已复制' : '复制'}
          </span>
        </button>

        <dl className="info-list">
          <div>
            <dt>算法</dt>
            <dd>{ALGORITHM_LABEL[token.algorithm]}</dd>
          </div>
          <div>
            <dt>位数</dt>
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

        <div className="token-sheet__actions">
          <button type="button" className="btn btn--soft btn--block" onClick={onToggleFavorite}>
            <Star size={17} fill={token.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
            {token.favorite ? '取消收藏' : '收藏令牌'}
          </button>
          <button type="button" className="btn btn--soft btn--block" onClick={onEdit}>
            <Pencil size={17} aria-hidden="true" />
            编辑令牌
          </button>
          <button type="button" className="btn btn--danger-ghost btn--block" onClick={onRequestDelete}>
            <Trash2 size={17} aria-hidden="true" />
            删除令牌
          </button>
        </div>

        <p className="token-sheet__note">密钥仅保存在本机，删除后无法恢复。</p>
      </div>
    </Overlay>
  );
}
