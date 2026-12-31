/**
 * 纯 JavaScript 实现的 RFC 6238 TOTP（HMAC-SHA1 / SHA-256 / SHA-512）。
 * 不依赖 WebCrypto，因此在 file://、局域网 HTTP、HTTPS、WebView 中都能生成验证码。
 * 常量由素数平方根 / 立方根按 FIPS 180-4 的定义实时推导，避免手写常量出错。
 */

export type TotpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export interface TotpLike {
  secret: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}

export interface TokenDraft {
  issuer: string;
  account: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: 6 | 8;
  period: number;
}

export interface ImportResult {
  drafts: TokenDraft[];
  skipped: number;
  kind: 'otpauth' | 'migration' | 'secret';
}

export const ALGORITHMS: TotpAlgorithm[] = ['SHA1', 'SHA256', 'SHA512'];
export const ALGORITHM_LABEL: Record<TotpAlgorithm, string> = {
  SHA1: 'SHA-1',
  SHA256: 'SHA-256',
  SHA512: 'SHA-512',
};

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: false });

/* ----------------------------- 常量推导 ----------------------------- */

function integerRoot(n: bigint, k: number): bigint {
  if (n < 2n) return n;
  const kk = BigInt(k);
  const bits = n.toString(2).length;
  let lo = 1n;
  let hi = 1n << BigInt(Math.ceil(bits / k));
  while (lo < hi) {
    const mid = (lo + hi + 1n) >> 1n;
    if (mid ** kk <= n) lo = mid;
    else hi = mid - 1n;
  }
  return lo;
}

function firstPrimes(count: number): number[] {
  const primes: number[] = [];
  let n = 2;
  while (primes.length < count) {
    let isPrime = true;
    for (const p of primes) {
      if (p * p > n) break;
      if (n % p === 0) {
        isPrime = false;
        break;
      }
    }
    if (isPrime) primes.push(n);
    n += 1;
  }
  return primes;
}

const PRIMES = firstPrimes(80);

/** 取 sqrt(p) 或 cbrt(p) 的小数部分，并放大 2^bits 倍后取整 */
function fracRootConstants(count: number, root: 2 | 3, bits: number): bigint[] {
  const scale = 1n << BigInt(bits);
  const mask = scale - 1n;
  return PRIMES.slice(0, count).map(
    (p) => integerRoot(BigInt(p) << BigInt(bits * root), root) & mask,
  );
}

const SHA256_K = fracRootConstants(64, 3, 32).map(Number);
const SHA256_H = fracRootConstants(8, 2, 32).map(Number);
const SHA512_K = fracRootConstants(80, 3, 64);
const SHA512_H = fracRootConstants(8, 2, 64);

/* ------------------------------- 哈希 ------------------------------- */

function padMessage(msg: Uint8Array, blockSize: number, lengthBytes: number): Uint8Array {
  const len = msg.length;
  const total = Math.ceil((len + 1 + lengthBytes) / blockSize) * blockSize;
  const out = new Uint8Array(total);
  out.set(msg);
  out[len] = 0x80;
  let bitLen = BigInt(len) * 8n;
  for (let i = 0; i < lengthBytes && bitLen > 0n; i += 1) {
    out[total - 1 - i] = Number(bitLen & 0xffn);
    bitLen >>= 8n;
  }
  return out;
}

function rotl32(x: number, n: number): number {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

function rotr32(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

export function sha1(message: Uint8Array): Uint8Array {
  const data = padMessage(message, 64, 8);
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < data.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      w[i] = ((data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]) >>> 0;
    }
    for (let i = 16; i < 80; i += 1) {
      w[i] = rotl32(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let i = 0; i < 80; i += 1) {
      let f: number;
      let k: number;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotl32(a, 5) + (f >>> 0) + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl32(b, 30);
      b = a;
      a = temp;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  [h0, h1, h2, h3, h4].forEach((v, i) => {
    out[i * 4] = (v >>> 24) & 0xff;
    out[i * 4 + 1] = (v >>> 16) & 0xff;
    out[i * 4 + 2] = (v >>> 8) & 0xff;
    out[i * 4 + 3] = v & 0xff;
  });
  return out;
}

export function sha256(message: Uint8Array): Uint8Array {
  const data = padMessage(message, 64, 8);
  const h = SHA256_H.slice();
  const w = new Uint32Array(64);

  for (let offset = 0; offset < data.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      w[i] = ((data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + (ch >>> 0) + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + (maj >>> 0)) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  const out = new Uint8Array(32);
  h.forEach((v, i) => {
    out[i * 4] = (v >>> 24) & 0xff;
    out[i * 4 + 1] = (v >>> 16) & 0xff;
    out[i * 4 + 2] = (v >>> 8) & 0xff;
    out[i * 4 + 3] = v & 0xff;
  });
  return out;
}

const MASK64 = (1n << 64n) - 1n;

function rotr64(x: bigint, n: bigint): bigint {
  return ((x >> n) | (x << (64n - n))) & MASK64;
}

export function sha512(message: Uint8Array): Uint8Array {
  const data = padMessage(message, 128, 16);
  const h = SHA512_H.slice();
  const w = new Array<bigint>(80);

  for (let offset = 0; offset < data.length; offset += 128) {
    for (let i = 0; i < 16; i += 1) {
      let v = 0n;
      for (let j = 0; j < 8; j += 1) v = (v << 8n) | BigInt(data[offset + i * 8 + j]);
      w[i] = v;
    }
    for (let i = 16; i < 80; i += 1) {
      const s0 = rotr64(w[i - 15], 1n) ^ rotr64(w[i - 15], 8n) ^ (w[i - 15] >> 7n);
      const s1 = rotr64(w[i - 2], 19n) ^ rotr64(w[i - 2], 61n) ^ (w[i - 2] >> 6n);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & MASK64;
    }
    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];
    for (let i = 0; i < 80; i += 1) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ (~e & MASK64 & g);
      const temp1 = (hh + S1 + ch + SHA512_K[i] + w[i]) & MASK64;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) & MASK64;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) & MASK64;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) & MASK64;
    }
    h[0] = (h[0] + a) & MASK64;
    h[1] = (h[1] + b) & MASK64;
    h[2] = (h[2] + c) & MASK64;
    h[3] = (h[3] + d) & MASK64;
    h[4] = (h[4] + e) & MASK64;
    h[5] = (h[5] + f) & MASK64;
    h[6] = (h[6] + g) & MASK64;
    h[7] = (h[7] + hh) & MASK64;
  }

  const out = new Uint8Array(64);
  h.forEach((v, i) => {
    for (let j = 0; j < 8; j += 1) {
      out[i * 8 + j] = Number((v >> BigInt(56 - j * 8)) & 0xffn);
    }
  });
  return out;
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function hmac(
  hash: (msg: Uint8Array) => Uint8Array,
  blockSize: number,
  key: Uint8Array,
  message: Uint8Array,
): Uint8Array {
  let k = key.length > blockSize ? hash(key) : key;
  const padded = new Uint8Array(blockSize);
  padded.set(k, 0);
  k = padded;
  const inner = new Uint8Array(blockSize);
  const outer = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i += 1) {
    inner[i] = k[i] ^ 0x36;
    outer[i] = k[i] ^ 0x5c;
  }
  const innerDigest = hash(concatBytes(inner, message));
  return hash(concatBytes(outer, innerDigest));
}

export function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  return hmac(sha1, 64, key, message);
}
export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  return hmac(sha256, 64, key, message);
}
export function hmacSha512(key: Uint8Array, message: Uint8Array): Uint8Array {
  return hmac(sha512, 128, key, message);
}

/* ------------------------------ Base32 ------------------------------ */

const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function normalizeBase32(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/g, '');
}

export function decodeBase32(input: string): Uint8Array {
  const clean = normalizeBase32(input);
  if (!clean) throw new Error('请输入密钥');
  if (!/^[A-Z2-7]+$/.test(clean)) {
    throw new Error('密钥格式不正确：只能包含 A–Z 和 2–7');
  }
  if (clean.length % 8 === 1 || clean.length % 8 === 3 || clean.length % 8 === 6) {
    throw new Error('密钥长度不正确，请检查是否复制完整');
  }
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    buffer = ((buffer << 5) | B32_ALPHABET.indexOf(ch)) & 0x0fff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >>> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  const out = Uint8Array.from(bytes);
  if (out.length < 10) {
    throw new Error('密钥过短：至少需要 16 位 Base32 字符（80 位）');
  }
  return out;
}

export function encodeBase32(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += B32_ALPHABET[(buffer >>> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += B32_ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/* ------------------------------- TOTP ------------------------------- */

function getDigest(algorithm: TotpAlgorithm, key: Uint8Array, message: Uint8Array): Uint8Array {
  switch (algorithm) {
    case 'SHA1':
      return hmacSha1(key, message);
    case 'SHA256':
      return hmacSha256(key, message);
    case 'SHA512':
      return hmacSha512(key, message);
    default:
      throw new Error('不支持的哈希算法');
  }
}

export function hotp(
  key: Uint8Array,
  counter: number | bigint,
  digits: number,
  algorithm: TotpAlgorithm = 'SHA1',
): string {
  if (![6, 8].includes(digits)) throw new Error('仅支持 6 位或 8 位验证码');
  const message = new Uint8Array(8);
  let value = BigInt(counter);
  for (let i = 7; i >= 0; i -= 1) {
    message[i] = Number(value & 0xffn);
    value >>= 8n;
  }
  const digest = getDigest(algorithm, key, message);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    (((digest[offset] & 0x7f) << 24) >>> 0) +
    (digest[offset + 1] << 16) +
    (digest[offset + 2] << 8) +
    digest[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export function totp(
  secretOrKey: string | Uint8Array,
  timeMs: number,
  period = 30,
  digits = 6,
  algorithm: TotpAlgorithm = 'SHA1',
): string {
  const key = typeof secretOrKey === 'string' ? decodeBase32(secretOrKey) : secretOrKey;
  const counter = Math.floor(timeMs / 1000 / period);
  return hotp(key, counter, digits, algorithm);
}

const codeCache = new Map<string, string>();

/** 供界面使用：按时间步缓存结果，每 250ms 重渲染时不会重复计算 HMAC */
export function getTokenCode(token: TotpLike, nowMs: number): string {
  const counter = Math.floor(nowMs / 1000 / token.period);
  const cacheKey = `${token.secret}|${token.algorithm}|${token.digits}|${token.period}|${counter}`;
  const hit = codeCache.get(cacheKey);
  if (hit) return hit;
  const code = totp(
    decodeBase32(token.secret),
    counter * token.period * 1000,
    token.period,
    token.digits,
    token.algorithm,
  );
  if (codeCache.size > 400) codeCache.clear();
  codeCache.set(cacheKey, code);
  return code;
}

export function getCountdown(period: number, nowMs: number): {
  remainingMs: number;
  seconds: number;
  progress: number;
} {
  const periodMs = period * 1000;
  const elapsed = ((nowMs % periodMs) + periodMs) % periodMs;
  const remainingMs = periodMs - elapsed;
  return {
    remainingMs,
    seconds: Math.ceil(remainingMs / 1000),
    progress: elapsed / periodMs,
  };
}

/* --------------------------- otpauth 解析 --------------------------- */

function normalizeAlgorithm(raw: string | null | undefined): TotpAlgorithm {
  const value = (raw || 'SHA1').toUpperCase().replace(/[-_]/g, '');
  if (value === 'SHA1') return 'SHA1';
  if (value === 'SHA256') return 'SHA256';
  if (value === 'SHA512') return 'SHA512';
  throw new Error(`不支持的哈希算法：${raw}`);
}

function normalizeDigits(raw: string | number | null | undefined): 6 | 8 {
  if (raw === null || raw === undefined || raw === '') return 6;
  const value = Number(raw);
  if (value === 6 || value === 8) return value;
  throw new Error('仅支持 6 位或 8 位验证码');
}

function normalizePeriod(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined || raw === '') return 30;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 10 || value > 300) {
    throw new Error('刷新周期需在 10–300 秒之间');
  }
  return Math.round(value);
}

export function parseOtpAuthUri(uri: string): TokenDraft {
  const raw = uri.trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('otpauth 链接格式不正确');
  }
  if (url.protocol.toLowerCase() !== 'otpauth:') {
    throw new Error('这不是 otpauth 链接');
  }
  if (url.hostname.toLowerCase() !== 'totp') {
    throw new Error('仅支持基于时间的 TOTP，不支持 HOTP 计数器令牌');
  }

  const secret = normalizeBase32(url.searchParams.get('secret') || '');
  decodeBase32(secret);

  let label = url.pathname.replace(/^\/+/, '');
  try {
    label = decodeURIComponent(label);
  } catch {
    /* 保留原始 label */
  }
  label = label.trim();

  let labelIssuer = '';
  let account = label;
  const colon = label.indexOf(':');
  if (colon >= 0) {
    labelIssuer = label.slice(0, colon).trim();
    account = label.slice(colon + 1).trim();
  }

  const issuer = (url.searchParams.get('issuer') || labelIssuer || '').trim();
  if (issuer && account.toLowerCase().startsWith(`${issuer.toLowerCase()}:`)) {
    account = account.slice(issuer.length + 1).trim();
  }

  return {
    issuer: issuer || account || '未命名服务',
    account,
    secret,
    algorithm: normalizeAlgorithm(url.searchParams.get('algorithm')),
    digits: normalizeDigits(url.searchParams.get('digits')),
    period: normalizePeriod(url.searchParams.get('period')),
  };
}

/* ------------------------- 迁移二维码（Google） ------------------------- */

function readVarint(buf: Uint8Array, start: number): { value: bigint; pos: number } {
  let value = 0n;
  let shift = 0n;
  let pos = start;
  while (pos < buf.length) {
    const byte = buf[pos];
    pos += 1;
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, pos };
    shift += 7n;
    if (shift > 70n) break;
  }
  throw new Error('迁移二维码数据不完整');
}

function readBytes(buf: Uint8Array, start: number): { bytes: Uint8Array; pos: number } {
  const { value, pos } = readVarint(buf, start);
  const length = Number(value);
  if (!Number.isSafeInteger(length) || length < 0 || pos + length > buf.length) {
    throw new Error('迁移二维码数据长度异常');
  }
  return { bytes: buf.subarray(pos, pos + length), pos: pos + length };
}

function skipField(buf: Uint8Array, pos: number, wire: number): number {
  if (wire === 0) return readVarint(buf, pos).pos;
  if (wire === 1) return pos + 8;
  if (wire === 2) return readBytes(buf, pos).pos;
  if (wire === 5) return pos + 4;
  throw new Error('迁移二维码包含无法识别的字段');
}

function parseMigrationEntry(buf: Uint8Array): TokenDraft | null {
  let secretBytes: Uint8Array | null = null;
  let name = '';
  let issuer = '';
  let algorithm = 0;
  let digits = 0;
  let type = 0;
  let pos = 0;

  while (pos < buf.length) {
    const tag = readVarint(buf, pos);
    pos = tag.pos;
    const field = Number(tag.value >> 3n);
    const wire = Number(tag.value & 7n);
    if (field === 1 && wire === 2) {
      const res = readBytes(buf, pos);
      secretBytes = res.bytes;
      pos = res.pos;
    } else if (field === 2 && wire === 2) {
      const res = readBytes(buf, pos);
      name = decoder.decode(res.bytes);
      pos = res.pos;
    } else if (field === 3 && wire === 2) {
      const res = readBytes(buf, pos);
      issuer = decoder.decode(res.bytes);
      pos = res.pos;
    } else if (field === 4 && wire === 0) {
      const res = readVarint(buf, pos);
      algorithm = Number(res.value);
      pos = res.pos;
    } else if (field === 5 && wire === 0) {
      const res = readVarint(buf, pos);
      digits = Number(res.value);
      pos = res.pos;
    } else if (field === 6 && wire === 0) {
      const res = readVarint(buf, pos);
      type = Number(res.value);
      pos = res.pos;
    } else {
      pos = skipField(buf, pos, wire);
    }
  }

  if (!secretBytes || secretBytes.length < 10) return null;
  if (type === 1) return null; // HOTP
  if (type !== 0 && type !== 2) return null;

  let alg: TotpAlgorithm;
  if (algorithm === 0 || algorithm === 1) alg = 'SHA1';
  else if (algorithm === 2) alg = 'SHA256';
  else if (algorithm === 3) alg = 'SHA512';
  else return null; // MD5 等不受支持

  let digitCount: 6 | 8;
  if (digits === 0 || digits === 1) digitCount = 6;
  else if (digits === 2) digitCount = 8;
  else return null;

  let account = name.trim();
  let issuerOut = issuer.trim();
  const colon = account.indexOf(':');
  if (colon > 0) {
    const prefix = account.slice(0, colon).trim();
    const rest = account.slice(colon + 1).trim();
    if (!issuerOut) issuerOut = prefix;
    account = rest;
  }

  return {
    issuer: issuerOut || account || '未命名服务',
    account,
    secret: encodeBase32(secretBytes),
    algorithm: alg,
    digits: digitCount,
    period: 30,
  };
}

export function parseMigrationUri(uri: string): { drafts: TokenDraft[]; skipped: number } {
  let url: URL;
  try {
    url = new URL(uri.trim());
  } catch {
    throw new Error('迁移二维码链接格式不正确');
  }
  const rawData = url.searchParams.get('data');
  if (!rawData) throw new Error('迁移二维码缺少数据');
  const base64 = rawData.replace(/ /g, '+').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+=*$/.test(base64)) throw new Error('迁移二维码数据不是有效的 Base64');

  let bytes: Uint8Array;
  try {
    const binary = atob(base64);
    bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  } catch {
    throw new Error('迁移二维码数据无法解码');
  }

  const drafts: TokenDraft[] = [];
  let skipped = 0;
  let pos = 0;
  while (pos < bytes.length) {
    const tag = readVarint(bytes, pos);
    pos = tag.pos;
    const field = Number(tag.value >> 3n);
    const wire = Number(tag.value & 7n);
    if (field === 1 && wire === 2) {
      const res = readBytes(bytes, pos);
      pos = res.pos;
      const draft = parseMigrationEntry(res.bytes);
      if (draft) drafts.push(draft);
      else skipped += 1;
    } else {
      pos = skipField(bytes, pos, wire);
    }
  }
  if (drafts.length === 0) {
    throw new Error(skipped > 0 ? '迁移二维码中没有受支持的 TOTP 令牌' : '迁移二维码中没有令牌');
  }
  return { drafts, skipped };
}

/* --------------------------- 统一导入入口 --------------------------- */

export function isLikelyBase32(input: string): boolean {
  try {
    decodeBase32(input);
    return true;
  } catch {
    return false;
  }
}

export function parseImportPayload(payload: string): ImportResult {
  const trimmed = payload.trim();
  if (!trimmed) throw new Error('内容为空');

  if (/^otpauth:\/\//i.test(trimmed)) {
    return { drafts: [parseOtpAuthUri(trimmed)], skipped: 0, kind: 'otpauth' };
  }
  if (/^otpauth-migration:\/\//i.test(trimmed)) {
    const { drafts, skipped } = parseMigrationUri(trimmed);
    return { drafts, skipped, kind: 'migration' };
  }
  const compact = trimmed.replace(/\s+/g, '');
  if (/^[A-Za-z2-7-]+=*$/.test(compact)) {
    try {
      const secret = normalizeBase32(compact);
      decodeBase32(secret);
      return {
        drafts: [
          {
            issuer: '',
            account: '',
            secret,
            algorithm: 'SHA1',
            digits: 6,
            period: 30,
          },
        ],
        skipped: 0,
        kind: 'secret',
      };
    } catch {
      /* 继续返回统一错误 */
    }
  }
  throw new Error('无法识别：请粘贴 otpauth:// 链接、迁移二维码或 Base32 密钥');
}

export function formatCode(code: string): string {
  const mid = Math.ceil(code.length / 2);
  return `${code.slice(0, mid)} ${code.slice(mid)}`;
}

export function maskCode(code: string): string {
  return formatCode(code.replace(/\d/g, '•'));
}

export function draftToOtpAuth(draft: TokenDraft): string {
  const label = draft.account ? `${draft.issuer}:${draft.account}` : draft.issuer;
  const params = new URLSearchParams();
  params.set('secret', draft.secret);
  if (draft.issuer) params.set('issuer', draft.issuer);
  if (draft.algorithm !== 'SHA1') params.set('algorithm', draft.algorithm);
  if (draft.digits !== 6) params.set('digits', String(draft.digits));
  if (draft.period !== 30) params.set('period', String(draft.period));
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}
