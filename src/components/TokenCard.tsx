import { Check, Copy, Star } from 'lucide-react';
import { formatCode, getTokenCode, maskCode } from '../lib/totp';
import type { Token } from '../lib/types';
import { useCopyAction } from '../hooks/useCopyAction';
import { TokenTile } from './TokenTile';
import { TotpRing } from './TotpRing';

interface TokenCardProps {
  token: Token;
  now: number;
  hidden: boolean;
  onOpen: () => void;
  onCopy: (code: string) => Promise<boolean>;
}

export function TokenCard({ token, now, hidden, onOpen, onCopy }: TokenCardProps) {
  const code = getTokenCode(token, now);
  const { copied, trigger } = useCopyAction(() => onCopy(code));

  return (
    <article className={`token-card ${hidden ? 'is-masked' : ''}`}>
      <button
        type="button"
        className="token-card__head"
        onClick={onOpen}
        aria-label={`查看 ${token.issuer} 的详情`}
      >
        <TokenTile issuer={token.issuer} account={token.account} size="md" />
        <span className="token-card__identity">
          <span className="token-card__issuer">
            {token.issuer}
            {token.favorite && <Star size={12} className="fav-mark" fill="currentColor" aria-label="已收藏" />}
          </span>
          <span className="token-card__account">{token.account || '未填写账户'}</span>
        </span>
        <TotpRing period={token.period} now={now} size={44} stroke={4} />
      </button>
      <button
        type="button"
        className={`token-card__code ${copied ? 'is-copied' : ''}`}
        onClick={() => void trigger()}
        aria-label={copied ? '验证码已复制' : `复制 ${token.issuer} 的验证码`}
      >
        <span className={`token-code ${hidden ? 'token-code--masked' : ''}`}>
          {hidden ? maskCode(code) : formatCode(code)}
        </span>
        <span className="token-card__copy">
          {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
          <span>{copied ? '已复制' : '复制'}</span>
        </span>
      </button>
    </article>
  );
}
