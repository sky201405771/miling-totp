import { createHash, createHmac, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decodeBase32,
  encodeBase32,
  formatCode,
  getTokenCode,
  hmacSha1,
  hmacSha256,
  hmacSha512,
  hotp,
  parseImportPayload,
  parseOtpAuthUri,
  sha1,
  sha256,
  sha512,
  totp,
  type TotpAlgorithm,
} from './totp';

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

describe('SHA / HMAC 实现', () => {
  it('与 Node.js crypto 的 SHA-1 / SHA-256 / SHA-512 在多种长度下完全一致', () => {
    const lengths = [0, 1, 2, 3, 7, 31, 55, 56, 57, 63, 64, 65, 111, 112, 113, 127, 128, 129, 239, 240, 241, 1000, 4096];
    for (const length of lengths) {
      const message = randomBytes(length);
      const buffer = new Uint8Array(message);
      expect(hex(sha1(buffer))).toBe(createHash('sha1').update(message).digest('hex'));
      expect(hex(sha256(buffer))).toBe(createHash('sha256').update(message).digest('hex'));
      expect(hex(sha512(buffer))).toBe(createHash('sha512').update(message).digest('hex'));
    }
  });

  it('与 Node.js crypto 的 HMAC 在随机密钥和消息下完全一致', () => {
    for (const keyLength of [1, 16, 20, 32, 63, 64, 65, 127, 128, 129, 200]) {
      for (const msgLength of [0, 1, 55, 64, 128, 300]) {
        const key = new Uint8Array(randomBytes(keyLength));
        const msg = new Uint8Array(randomBytes(msgLength));
        expect(hex(hmacSha1(key, msg))).toBe(createHmac('sha1', key).update(msg).digest('hex'));
        expect(hex(hmacSha256(key, msg))).toBe(createHmac('sha256', key).update(msg).digest('hex'));
        expect(hex(hmacSha512(key, msg))).toBe(createHmac('sha512', key).update(msg).digest('hex'));
      }
    }
  });
});

describe('RFC 6238 官方测试向量（8 位验证码，30 秒周期）', () => {
  const vectors: { time: number; codes: Record<TotpAlgorithm, string> }[] = [
    { time: 59, codes: { SHA1: '94287082', SHA256: '46119246', SHA512: '90693936' } },
    { time: 1111111109, codes: { SHA1: '07081804', SHA256: '68084774', SHA512: '25091201' } },
    { time: 1111111111, codes: { SHA1: '14050471', SHA256: '67062674', SHA512: '99943326' } },
    { time: 1234567890, codes: { SHA1: '89005924', SHA256: '91819424', SHA512: '93441116' } },
    { time: 2000000000, codes: { SHA1: '69279037', SHA256: '90698825', SHA512: '38618901' } },
    { time: 20000000000, codes: { SHA1: '65353130', SHA256: '77737706', SHA512: '47863826' } },
  ];
  const seeds: Record<TotpAlgorithm, string> = {
    SHA1: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    SHA256: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA====',
    SHA512:
      'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA=',
  };

  for (const vector of vectors) {
    it(`T=${vector.time}`, () => {
      for (const algorithm of ['SHA1', 'SHA256', 'SHA512'] as TotpAlgorithm[]) {
        expect(totp(seeds[algorithm], vector.time * 1000, 30, 8, algorithm)).toBe(vector.codes[algorithm]);
      }
    });
  }

  it('6 位验证码取 8 位结果的后 6 位', () => {
    expect(totp(seeds.SHA1, 59 * 1000, 30, 6, 'SHA1')).toBe('287082');
    expect(totp(seeds.SHA1, 1111111109 * 1000, 30, 6, 'SHA1')).toBe('081804');
  });
});

describe('Base32 与 HOTP', () => {
  it('常见密钥解码结果与 RFC 4648 一致', () => {
    expect(hex(decodeBase32('JBSWY3DPEHPK3PXP'))).toBe('48656c6c6f21deadbeef');
    const original = new Uint8Array(randomBytes(20));
    expect(hex(decodeBase32(encodeBase32(original)))).toBe(hex(original));
  });

  it('忽略空格、短横线、小写与填充', () => {
    expect(hex(decodeBase32('jbsw y3dp-ehpk3pxp===='))).toBe('48656c6c6f21deadbeef');
  });

  it('拒绝非法字符、过短密钥与非法长度', () => {
    expect(() => decodeBase32('')).toThrow();
    expect(() => decodeBase32('JBSWY3DP1HPK3PXP')).toThrow();
    expect(() => decodeBase32('JBSWY3DP')).toThrow(/过短/);
    expect(() => decodeBase32('JBSWY3DPEHPK3P')).toThrow(/长度/);
  });

  it('HOTP 计数器递增测试', () => {
    const key = decodeBase32('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(hotp(key, 0, 6)).toBe('755224');
    expect(hotp(key, 1, 6)).toBe('287082');
    expect(hotp(key, 2, 6)).toBe('359152');
  });

  it('getTokenCode 按时间步缓存并随时间更新', () => {
    const token = {
      secret: 'JBSWY3DPEHPK3PXP',
      algorithm: 'SHA1' as const,
      digits: 6 as const,
      period: 30,
    };
    const base = 1_700_000_010_000;
    const code = getTokenCode(token, base);
    expect(getTokenCode(token, base + 15_000)).toBe(code);
    expect(getTokenCode(token, base + 30_000)).toBe(totp(token.secret, base + 30_000, 30, 6, 'SHA1'));
  });

  it('formatCode 按位数分组', () => {
    expect(formatCode('123456')).toBe('123 456');
    expect(formatCode('12345678')).toBe('1234 5678');
  });
});

describe('otpauth 链接解析', () => {
  it('解析完整参数', () => {
    const draft = parseOtpAuthUri(
      'otpauth://totp/GitHub:alice%40example.com?secret=jbsw-y3dp-ehpk3pxp&issuer=GitHub&algorithm=SHA256&digits=8&period=60',
    );
    expect(draft).toEqual({
      issuer: 'GitHub',
      account: 'alice@example.com',
      secret: 'JBSWY3DPEHPK3PXP',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    });
  });

  it('没有 issuer 参数时从标签前缀提取服务名', () => {
    const draft = parseOtpAuthUri(
      'otpauth://totp/ACME%20Co:john.doe%40email.com?secret=JBSWY3DPEHPK3PXP',
    );
    expect(draft.issuer).toBe('ACME Co');
    expect(draft.account).toBe('john.doe@email.com');
    expect(draft.algorithm).toBe('SHA1');
    expect(draft.digits).toBe(6);
    expect(draft.period).toBe(30);
  });

  it('不接受 HOTP、缺密钥、非法算法与位数', () => {
    expect(() => parseOtpAuthUri('otpauth://hotp/x?secret=JBSWY3DPEHPK3PXP&counter=1')).toThrow(/HOTP/);
    expect(() => parseOtpAuthUri('otpauth://totp/x?issuer=x')).toThrow();
    expect(() => parseOtpAuthUri('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&algorithm=MD5')).toThrow();
    expect(() => parseOtpAuthUri('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&digits=7')).toThrow();
    expect(() => parseOtpAuthUri('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&period=5')).toThrow();
  });
});

function encodeVarint(value: number): number[] {
  const out: number[] = [];
  let v = value;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return out;
}

function fieldVarint(field: number, value: number): number[] {
  return [...encodeVarint((field << 3) | 0), ...encodeVarint(value)];
}

function fieldBytes(field: number, bytes: number[]): number[] {
  return [...encodeVarint((field << 3) | 2), ...encodeVarint(bytes.length), ...bytes];
}

function buildMigrationPayload(entries: { secret: Uint8Array; name: string; issuer: string; algorithm: number; digits: number; type: number }[]) {
  const encoder = new TextEncoder();
  const payload: number[] = [];
  for (const entry of entries) {
    const body = [
      ...fieldBytes(1, [...entry.secret]),
      ...fieldBytes(2, [...encoder.encode(entry.name)]),
      ...fieldBytes(3, [...encoder.encode(entry.issuer)]),
      ...fieldVarint(4, entry.algorithm),
      ...fieldVarint(5, entry.digits),
      ...fieldVarint(6, entry.type),
      ...fieldVarint(7, 0),
    ];
    payload.push(...fieldBytes(1, body));
  }
  payload.push(...fieldVarint(2, 1), ...fieldVarint(3, entries.length), ...fieldVarint(4, 0), ...fieldVarint(5, 123));
  return Buffer.from(payload).toString('base64');
}

describe('Google Authenticator 迁移二维码', () => {
  const secret = Uint8Array.from(randomBytes(20));
  const expectedSecret = encodeBase32(secret);

  it('解析批量迁移数据并保留算法与位数', () => {
    const data = buildMigrationPayload([
      { secret, name: 'GitHub:alice@example.com', issuer: 'GitHub', algorithm: 2, digits: 2, type: 2 },
      { secret, name: 'ACME Co:bob@example.com', issuer: '', algorithm: 1, digits: 1, type: 2 },
      { secret, name: 'old-hotp', issuer: 'Legacy', algorithm: 1, digits: 1, type: 1 },
    ]);
    const uri = `otpauth-migration://offline?data=${encodeURIComponent(data)}`;
    const result = parseImportPayload(uri);
    expect(result.kind).toBe('migration');
    expect(result.drafts).toHaveLength(2);
    expect(result.skipped).toBe(1);
    expect(result.drafts[0]).toEqual({
      issuer: 'GitHub',
      account: 'alice@example.com',
      secret: expectedSecret,
      algorithm: 'SHA256',
      digits: 8,
      period: 30,
    });
    expect(result.drafts[1].issuer).toBe('ACME Co');
    expect(result.drafts[1].account).toBe('bob@example.com');
    expect(result.drafts[1].digits).toBe(6);
  });

  it('跳过不支持的 MD5 令牌', () => {
    const data = buildMigrationPayload([
      { secret, name: 'Legacy', issuer: 'Old', algorithm: 4, digits: 1, type: 2 },
    ]);
    expect(() => parseImportPayload(`otpauth-migration://offline?data=${encodeURIComponent(data)}`)).toThrow(/没有受支持的 TOTP/);
  });

  it('支持纯 Base32 密钥导入', () => {
    const result = parseImportPayload('jbsw y3dp ehpk 3pxp');
    expect(result.kind).toBe('secret');
    expect(result.drafts[0].secret).toBe('JBSWY3DPEHPK3PXP');
  });

  it('拒绝无法识别的内容', () => {
    expect(() => parseImportPayload('https://example.com/not-a-token')).toThrow(/无法识别/);
  });
});
