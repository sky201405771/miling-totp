import { decodeBase32, normalizeBase32, type TotpAlgorithm } from './totp';
import { generateId, type Token } from './types';
import { base64ToBytes, bytesToBase64, hasWebCrypto } from './vault';

/**
 * 手机 → 手表 的一次性加密同步。
 * 手表显示 8 位配对码，手机用配对码派生密钥加密令牌后经 Wear OS Data Layer 发送；
 * 手表用同一配对码解密。Google 的设备通道里只经过密文。
 */

export const SYNC_PAYLOAD_VERSION = 1;
export const SYNC_KDF_ITERATIONS = 120_000;
export const SYNC_CODE_LENGTH = 8;
const SYNC_SALT = 'miling-watch-sync-v1';
const SYNC_AAD = 'miling-watch-sync-v1';

export interface SyncToken {
  issuer: string;
  account: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: 6 | 8;
  period: number;
  favorite: boolean;
}

interface SyncEnvelope {
  v: 1;
  iv: string;
  data: string;
}

export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncError';
  }
}

/** 生成 8 位数字配对码（每次打开同步页都会刷新）。 */
export function createPairingCode(): string {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    c.getRandomValues(buffer);
    return String(buffer[0] % 100_000_000).padStart(SYNC_CODE_LENGTH, '0');
  }
  return String(Math.floor(Math.random() * 100_000_000)).padStart(SYNC_CODE_LENGTH, '0');
}

/** 去掉输入中的空格、连字符等非数字字符，并截断到 8 位。 */
export function normalizePairingCode(input: string): string {
  return String(input ?? '')
    .replace(/\D+/g, '')
    .slice(0, SYNC_CODE_LENGTH);
}

export function isPairingCode(input: string): boolean {
  return /^\d{8}$/.test(input);
}

/** 12345678 → "1234 5678"，仅用于展示。 */
export function formatPairingCode(input: string): string {
  const digits = normalizePairingCode(input);
  if (digits.length <= 4) return digits;
  return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

async function deriveSyncKey(code: string): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new SyncError('当前设备不支持加密同步');
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: encoder.encode(SYNC_SALT),
      iterations: SYNC_KDF_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function toSyncTokens(tokens: Token[]): SyncToken[] {
  return tokens.map((token) => ({
    issuer: token.issuer,
    account: token.account,
    secret: normalizeBase32(token.secret),
    algorithm: token.algorithm,
    digits: token.digits,
    period: token.period,
    favorite: token.favorite === true,
  }));
}

function sanitizeSyncTokens(raw: unknown): SyncToken[] {
  if (!Array.isArray(raw)) throw new SyncError('同步数据格式不正确');
  const result: SyncToken[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.secret !== 'string') continue;
    let secret: string;
    try {
      secret = normalizeBase32(record.secret);
      decodeBase32(secret);
    } catch {
      continue;
    }
    const issuer = typeof record.issuer === 'string' ? record.issuer.trim() : '';
    const account = typeof record.account === 'string' ? record.account.trim() : '';
    const algorithm: TotpAlgorithm =
      record.algorithm === 'SHA256' || record.algorithm === 'SHA512' ? record.algorithm : 'SHA1';
    const digits: 6 | 8 = record.digits === 8 ? 8 : 6;
    const periodRaw = Number(record.period);
    const period =
      Number.isFinite(periodRaw) && periodRaw >= 10 && periodRaw <= 300 ? Math.round(periodRaw) : 30;
    result.push({
      issuer: issuer || account || '未命名服务',
      account,
      secret,
      algorithm,
      digits,
      period,
      favorite: record.favorite === true,
    });
  }
  return result;
}

/** 加密为可交给原生层发送的 JSON 字符串。 */
export async function encryptSyncPayload(tokens: Token[], code: string): Promise<string> {
  if (!hasWebCrypto()) throw new SyncError('当前设备不支持加密同步');
  if (!isPairingCode(code)) throw new SyncError('配对码应为 8 位数字');
  const encoder = new TextEncoder();
  const plain = encoder.encode(JSON.stringify({ v: 1, tokens: toSyncTokens(tokens) }));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveSyncKey(code);
  const cipher = new Uint8Array(
    await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(SYNC_AAD) },
      key,
      plain,
    ),
  );
  const envelope: SyncEnvelope = { v: 1, iv: bytesToBase64(iv), data: bytesToBase64(cipher) };
  return JSON.stringify(envelope);
}

/** 解密手机发来的数据，返回清洗后的令牌列表。 */
export async function decryptSyncPayload(payloadText: string, code: string): Promise<SyncToken[]> {
  if (!hasWebCrypto()) throw new SyncError('当前设备不支持加密同步');
  if (!isPairingCode(code)) throw new SyncError('配对码应为 8 位数字');
  let envelope: SyncEnvelope;
  try {
    const parsed = JSON.parse(payloadText) as Partial<SyncEnvelope>;
    if (parsed.v !== 1 || typeof parsed.iv !== 'string' || typeof parsed.data !== 'string') {
      throw new Error('bad envelope');
    }
    envelope = parsed as SyncEnvelope;
  } catch {
    throw new SyncError('同步数据格式不正确');
  }
  const key = await deriveSyncKey(code);
  let plain: ArrayBuffer;
  try {
    plain = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(envelope.iv) as BufferSource,
        additionalData: new TextEncoder().encode(SYNC_AAD) as BufferSource,
      },
      key,
      base64ToBytes(envelope.data) as BufferSource,
    );
  } catch {
    throw new SyncError('配对码不匹配，或手机发送的数据已失效');
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new SyncError('同步数据格式不正确');
  }
  const inner = decoded as { v?: unknown; tokens?: unknown };
  if (!inner || inner.v !== 1) throw new SyncError('同步数据格式不正确');
  return sanitizeSyncTokens(inner.tokens);
}

export interface MergeResult {
  tokens: Token[];
  added: number;
  updated: number;
}

/**
 * 以密钥（Base32 规范化后）为身份合并：
 * - 本机已有相同密钥 → 用手机上的 issuer/account/算法/位数/周期覆盖，保留本机 id 与创建时间；
 * - 本机没有 → 作为新令牌追加；
 * - 仅存在于手表上的令牌保留不动（同步是并集，不是镜像）。
 */
export function mergeSyncedTokens(local: Token[], incoming: SyncToken[], now = Date.now()): MergeResult {
  const tokens = local.map((token) => ({ ...token }));
  const indexBySecret = new Map<string, number>();
  tokens.forEach((token, index) => indexBySecret.set(normalizeBase32(token.secret), index));

  let added = 0;
  let updated = 0;
  for (const item of incoming) {
    const secret = normalizeBase32(item.secret);
    let normalizedSecret: string;
    try {
      decodeBase32(secret);
      normalizedSecret = secret;
    } catch {
      continue;
    }
    const issuer = item.issuer.trim() || item.account.trim() || '未命名服务';
    const account = item.account.trim();
    const existingIndex = indexBySecret.get(normalizedSecret);
    if (existingIndex === undefined) {
      tokens.push({
        id: generateId(),
        issuer,
        account,
        secret: normalizedSecret,
        algorithm: item.algorithm,
        digits: item.digits,
        period: item.period,
        favorite: item.favorite === true,
        createdAt: now,
        updatedAt: now,
      });
      indexBySecret.set(normalizedSecret, tokens.length - 1);
      added += 1;
      continue;
    }
    const existing = tokens[existingIndex];
    const changed =
      existing.issuer !== issuer ||
      existing.account !== account ||
      existing.algorithm !== item.algorithm ||
      existing.digits !== item.digits ||
      existing.period !== item.period;
    if (changed) {
      tokens[existingIndex] = {
        ...existing,
        issuer,
        account,
        secret: normalizedSecret,
        algorithm: item.algorithm,
        digits: item.digits,
        period: item.period,
        updatedAt: now,
      };
      updated += 1;
    }
  }
  return { tokens, added, updated };
}
