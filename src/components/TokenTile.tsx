import { getBrand } from '../lib/brand';

interface TokenTileProps {
  issuer: string;
  account?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export function TokenTile({ issuer, account = '', size = 'md' }: TokenTileProps) {
  const brand = getBrand(issuer, account);
  const len = Array.from(brand.label).length;
  return (
    <span
      className={`token-tile token-tile--${size}`}
      data-len={len > 3 ? 3 : len}
      style={{
        background: brand.background,
        color: brand.foreground,
        borderColor: brand.border ?? 'transparent',
      }}
      aria-hidden="true"
    >
      {brand.label}
    </span>
  );
}
