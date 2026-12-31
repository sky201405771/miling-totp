import { decodeBase32, normalizeBase32, type TokenDraft, type TotpAlgorithm } from './totp';

export type ThemePref = 'system' | 'dark' | 'light';

export interface Token {
  id: string;
  issuer: string;
  account: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: 6 | 8;
  period: number;
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface VaultSettings {
  autoLockSeconds: number;
  hideCodes: boolean;
}

export interface VaultData {
  version: 1;
  tokens: Token[];
  settings: VaultSettings;
}

export const DEFAULT_AUTO_LOCK_SECONDS = 60;
export const AUTO_LOCK_OPTIONS: { value: number; label: string }[] = [
  { value: 30, label: '30 秒' },
  { value: 60, label: '1 分钟' },
  { value: 300, label: '5 分钟' },
  { value: 900, label: '15 分钟' },
  { value: 0, label: '从不' },
];

export const DEFAULT_SETTINGS: VaultSettings = {
  autoLockSeconds: DEFAULT_AUTO_LOCK_SECONDS,
  hideCodes: false,
};

export function createEmptyVault(): VaultData {
  return { version: 1, tokens: [], settings: { ...DEFAULT_SETTINGS } };
}

export function generateId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function tokenFromDraft(draft: TokenDraft, now = Date.now()): Token {
  return {
    id: generateId(),
    issuer: draft.issuer.trim() || draft.account.trim() || '未命名服务',
    account: draft.account.trim(),
    secret: normalizeBase32(draft.secret),
    algorithm: draft.algorithm,
    digits: draft.digits,
    period: draft.period,
    favorite: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function tokenFingerprint(token: Pick<Token, 'secret' | 'issuer' | 'account'>): string {
  return [
    normalizeBase32(token.secret),
    token.issuer.trim().toLowerCase(),
    token.account.trim().toLowerCase(),
  ].join('|');
}

export function sortTokens(tokens: Token[]): Token[] {
  return [...tokens].sort((a, b) => {
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    return b.createdAt - a.createdAt;
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeToken(raw: unknown): Token | null {
  if (!isRecord(raw)) return null;
  const issuer = typeof raw.issuer === 'string' ? raw.issuer.trim() : '';
  const account = typeof raw.account === 'string' ? raw.account.trim() : '';
  if (!issuer && !account) return null;
  if (typeof raw.secret !== 'string') return null;
  let secret: string;
  try {
    secret = normalizeBase32(raw.secret);
    decodeBase32(secret);
  } catch {
    return null;
  }
  const algorithm: TotpAlgorithm =
    raw.algorithm === 'SHA256' || raw.algorithm === 'SHA512' ? raw.algorithm : 'SHA1';
  const digits: 6 | 8 = raw.digits === 8 ? 8 : 6;
  const periodRaw = Number(raw.period);
  const period =
    Number.isFinite(periodRaw) && periodRaw >= 10 && periodRaw <= 300 ? Math.round(periodRaw) : 30;
  const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : generateId(),
    issuer: issuer || account,
    account,
    secret,
    algorithm,
    digits,
    period,
    favorite: raw.favorite === true,
    createdAt,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : createdAt,
  };
}

/** 校验并清理从存储或备份读入的数据，避免损坏内容进入状态 */
export function normalizeVaultData(raw: unknown): VaultData {
  if (!isRecord(raw) || !Array.isArray(raw.tokens)) {
    throw new Error('保险库数据格式不正确');
  }
  const seen = new Set<string>();
  const tokens: Token[] = [];
  for (const item of raw.tokens) {
    const token = normalizeToken(item);
    if (!token) continue;
    const fp = tokenFingerprint(token);
    if (seen.has(fp)) continue;
    seen.add(fp);
    tokens.push(token);
  }
  const rawSettings = isRecord(raw.settings) ? raw.settings : {};
  const autoLockRaw = Number(rawSettings.autoLockSeconds);
  const autoLockSeconds = AUTO_LOCK_OPTIONS.some((o) => o.value === autoLockRaw)
    ? autoLockRaw
    : DEFAULT_AUTO_LOCK_SECONDS;
  return {
    version: 1,
    tokens,
    settings: {
      autoLockSeconds,
      hideCodes: rawSettings.hideCodes === true,
    },
  };
}
