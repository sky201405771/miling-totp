import { useId } from 'react';

interface LogoMarkProps {
  size?: number;
  className?: string;
}

export function LogoMark({ size = 40, className = '' }: LogoMarkProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const bg = `ml-bg-${uid}`;
  const ring = `ml-ring-${uid}`;
  return (
    <svg
      className={`logo-mark ${className}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="密令"
    >
      <defs>
        <linearGradient id={bg} x1="8" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#16453d" />
          <stop offset="0.55" stopColor="#0f2730" />
          <stop offset="1" stopColor="#0b1420" />
        </linearGradient>
        <linearGradient id={ring} x1="14" y1="12" x2="50" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#9bfbdc" />
          <stop offset="0.55" stopColor="#63e6c0" />
          <stop offset="1" stopColor="#3fc4ee" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${bg})`} />
      <rect x="0.6" y="0.6" width="62.8" height="62.8" rx="17.4" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="19" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r="19"
        fill="none"
        stroke={`url(#${ring})`}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray="93 27"
        transform="rotate(-62 32 32)"
      />
      <circle cx="32" cy="27.2" r="4.7" fill="#f2fff9" />
      <rect x="29.6" y="30.2" width="4.8" height="13" rx="2.4" fill="#f2fff9" />
    </svg>
  );
}

export function BrandLock({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand-lock ${compact ? 'brand-lock--compact' : ''}`}>
      <LogoMark size={compact ? 34 : 38} />
      <div className="brand-lock__text">
        <span className="brand-name">密令</span>
        {!compact && <span className="brand-latin">MILING · TOTP</span>}
      </div>
    </div>
  );
}
