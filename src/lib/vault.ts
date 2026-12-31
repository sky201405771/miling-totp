import type { VaultData } from './types';
import { normalizeVaultData } from './types';

export const VAULT_STORAGE_KEY = 'miling.vault.v1';
export const PREFS_STORAGE_KEY = 'miling.prefs.v1';
export const BACKUP_FORMAT = 'miling-backup';
export const KDF_ITERATIONS = 310_000;
const AAD = new TextEncoder().encode('miling-vault-v1');

export interface EncryptedRecord {
  v: 1;
  encrypted: true;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string;
  };
  iv: string;
  ciphertext: string;
}

export interface PlainRecord {
  v: 1;
  encrypted: false;
  data: VaultData;
}

export type StoredVault = EncryptedRecord | PlainRecord;

export interface VaultSession {
  key: CryptoKey;
  salt: Uint8Array;
  iterations: number;
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: 1;
  app: '密令';
  createdAt: string;
  vault: EncryptedRecord;
}

export class VaultCryptoError extends Error {
  code: 'wrong-password' | 'corrupt' | 'unsupported' | 'no-crypto';

  constructor(code: VaultCryptoError['code'], message: string) {
    super(message);
    this.name = 'VaultCryptoError';
    this.code = code;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function hasWebCrypto(): boolean {
  return typeof globalThis.crypto !== 'undefined' && !!globalThis.crypto.subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertSubtle(): void {
  if (!hasWebCrypto()) {
    throw new VaultCryptoError(
      'no-crypto',
      '当前环境不支持加密接口，请通过 HTTPS、桌面版或安卓版使用主密码功能',
    );
  }
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function createSession(password: string): Promise<VaultSession> {
  assertSubtle();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  return { key, salt, iterations: KDF_ITERATIONS };
}

export async function encryptWithSession(
  data: VaultData,
  session: VaultSession,
): Promise<EncryptedRecord> {
  assertSubtle();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(data));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: AAD },
    session.key,
    plaintext,
  );
  return {
    v: 1,
    encrypted: true,
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: session.iterations,
      salt: bytesToBase64(session.salt),
    },
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptRecord(
  record: EncryptedRecord,
  password: string,
): Promise<{ data: VaultData; session: VaultSession }> {
  assertSubtle();
  try {
    const salt = base64ToBytes(record.kdf.salt);
    const iv = base64ToBytes(record.iv);
    const ciphertext = base64ToBytes(record.ciphertext);
    const iterations = record.kdf.iterations;
    if (
      record.kdf.name !== 'PBKDF2' ||
      record.kdf.hash !== 'SHA-256' ||
      !Number.isInteger(iterations) ||
      iterations < 10_000 ||
      iterations > 5_000_000
    ) {
      throw new VaultCryptoError('unsupported', '备份使用了不受支持的加密参数');
    }
    const key = await deriveKey(password, salt, iterations);
    let plaintext: ArrayBuffer;
    try {
      plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: AAD as BufferSource },
    key,
    ciphertext as BufferSource,
      );
    } catch {
      throw new VaultCryptoError('wrong-password', '主密码不正确，请重新输入');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(decoder.decode(plaintext));
    } catch {
      throw new VaultCryptoError('corrupt', '保险库内容已损坏，无法读取');
    }
    const data = normalizeVaultData(parsed);
    return { data, session: { key, salt, iterations } };
  } catch (error) {
    if (error instanceof VaultCryptoError) throw error;
    throw new VaultCryptoError('corrupt', '加密数据格式不正确或已损坏');
  }
}

export function isEncryptedRecord(value: unknown): value is EncryptedRecord {
  return (
    isRecord(value) &&
    value.v === 1 &&
    value.encrypted === true &&
    isRecord(value.kdf) &&
    typeof value.kdf.salt === 'string' &&
    typeof value.iv === 'string' &&
    typeof value.ciphertext === 'string'
  );
}

export function isPlainRecord(value: unknown): value is PlainRecord {
  return isRecord(value) && value.v === 1 && value.encrypted === false && isRecord(value.data);
}

export function isStoredVault(value: unknown): value is StoredVault {
  return isEncryptedRecord(value) || isPlainRecord(value);
}

export function readStoredVault(): StoredVault | null {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isStoredVault(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeStoredVault(record: StoredVault): void {
  try {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    throw new Error('保存失败：本机存储空间不足或被浏览器禁用');
  }
}

export function removeStoredVault(): void {
  try {
    localStorage.removeItem(VAULT_STORAGE_KEY);
  } catch {
    /* 忽略 */
  }
}

export function createBackupFile(record: EncryptedRecord): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: 1,
    app: '密令',
    createdAt: new Date().toISOString(),
    vault: record,
  };
}

export function parseBackupText(text: string): BackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new VaultCryptoError('corrupt', '这不是有效的密令备份文件');
  }
  if (
    !isRecord(parsed) ||
    parsed.format !== BACKUP_FORMAT ||
    parsed.version !== 1 ||
    !isEncryptedRecord(parsed.vault)
  ) {
    throw new VaultCryptoError('corrupt', '备份文件格式不正确或版本不受支持');
  }
  return {
    format: BACKUP_FORMAT,
    version: 1,
    app: '密令',
    createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
    vault: parsed.vault,
  };
}

export async function encryptForBackup(data: VaultData, password: string): Promise<BackupFile> {
  const session = await createSession(password);
  const record = await encryptWithSession(data, session);
  return createBackupFile(record);
}

export function prefsStorageAvailable(): boolean {
  try {
    localStorage.setItem('miling.test', '1');
    localStorage.removeItem('miling.test');
    return true;
  } catch {
    return false;
  }
}
