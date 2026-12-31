import { useId } from 'react';
import { getCountdown } from '../lib/totp';

interface TotpRingProps {
  period: number;
  now: number;
  size?: number;
  stroke?: number;
  large?: boolean;
  className?: string;
}

export function TotpRing({ period, now, size = 44, stroke = 4, large = false, className = '' }: TotpRingProps) {
  const gradientId = `ring-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const { seconds, remainingMs, progress } = getCountdown(period, now);
  const urgent = remainingMs <= 5000;
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * Math.min(1, Math.max(0, progress));

  return (
    <div
      className={`ring ${large ? 'ring--large' : ''} ${urgent ? 'is-urgent' : ''} ${className}`}
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`剩余 ${seconds} 秒`}
    >
      <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="9" y1="7" x2="40" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--ring-a)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ring-b)' }} />
          </linearGradient>
        </defs>
        <circle className="ring__track" cx="24" cy="24" r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="ring__value"
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 24 24)"
        />
      </svg>
      <div className="ring__label">
        <span className="ring__num">{seconds}</span>
        <span className="ring__unit">秒</span>
      </div>
    </div>
  );
}
