import { describe, expect, it } from 'vitest';
import {
  createPairingCode,
  decryptSyncPayload,
  encryptSyncPayload,
  formatPairingCode,
  isPairingCode,
  mergeSyncedTokens,
  normalizePairingCode,
  parseWatchAddress,
  formatWatchAddress,
  toSyncTokens,
  WATCH_SYNC_DEFAULT_PORT,
  type SyncToken,
} from './watchSync';
import type { Token } from './types';

function makeToken(overrides: Partial<Token> = {}): Token {
  return {
    id: 'local-1',
    issuer: 'GitHub',
    account: 'demo@example.com',
    secret: 'JBSWY3DPEHPK3PXP',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    favorite: true,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('配对码工具', () => {
  it('生成 8 位纯数字，并可以分组展示', () => {
    for (let i = 0; i < 50; i += 1) {
      const code = createPairingCode();
      expect(code).toMatch(/^\d{8}$/);
      expect(isPairingCode(code)).toBe(true);
      expect(formatPairingCode(code)).toBe(`${code.slice(0, 4)} ${code.slice(4)}`);
    }
  });

  it('规范化输入：去掉空格与字母、截断到 8 位', () => {
    expect(normalizePairingCode(' 1234-5678abc9 ')).toBe('12345678');
    expect(normalizePairingCode('12 34')).toBe('1234');
    expect(isPairingCode('1234567')).toBe(false);
    expect(isPairingCode('1234567a')).toBe(false);
  });
});

describe('同步载荷加解密', () => {
  it('用同一配对码可以还原令牌，且密文中不含明文密钥或发行方', async () => {
    const tokens = [
      makeToken(),
      makeToken({
        id: 'local-2',
        issuer: '阿里云',
        account: 'ops',
        secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        algorithm: 'SHA256',
        digits: 8,
        period: 60,
        favorite: false,
      }),
    ];
    const payload = await encryptSyncPayload(tokens, '12345678');
    expect(payload).not.toContain('JBSWY3DPEHPK3PXP');
    expect(payload).not.toContain('GitHub');
    expect(payload).not.toContain('12345678');

    const decoded = await decryptSyncPayload(payload, '12345678');
    expect(decoded).toEqual([
      {
        issuer: 'GitHub',
        account: 'demo@example.com',
        secret: 'JBSWY3DPEHPK3PXP',
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        favorite: true,
      },
      {
        issuer: '阿里云',
        account: 'ops',
        secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        algorithm: 'SHA256',
        digits: 8,
        period: 60,
        favorite: false,
      },
    ]);
    expect(toSyncTokens(tokens)).toHaveLength(2);
  });

  it('配对码不匹配或数据被篡改时拒绝解密', async () => {
    const payload = await encryptSyncPayload([makeToken()], '12345678');
    await expect(decryptSyncPayload(payload, '87654321')).rejects.toThrow(/配对码不匹配/);

    const parsed = JSON.parse(payload) as { v: number; iv: string; data: string };
    const raw = Buffer.from(parsed.data, 'base64');
    raw[raw.length - 1] ^= 0x01;
    const tampered = JSON.stringify({ ...parsed, data: raw.toString('base64') });
    await expect(decryptSyncPayload(tampered, '12345678')).rejects.toThrow(/配对码不匹配/);
  });

  it('拒绝格式错误的载荷与非法配对码', async () => {
    await expect(decryptSyncPayload('not-json', '12345678')).rejects.toThrow(/格式不正确/);
    await expect(decryptSyncPayload('{"v":2,"iv":"","data":""}', '12345678')).rejects.toThrow(/格式不正确/);
    await expect(encryptSyncPayload([makeToken()], '1234')).rejects.toThrow(/8 位数字/);
    await expect(encryptSyncPayload([makeToken()], '1234567a')).rejects.toThrow(/8 位数字/);
  });

  it('解密后过滤掉密钥非法的条目', async () => {
    const good: SyncToken = {
      issuer: 'GitHub',
      account: 'demo',
      secret: 'JBSWY3DPEHPK3PXP',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      favorite: false,
    };
    const bad = { ...good, secret: 'INVALID-@@@' };
    const encoder = new TextEncoder();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode('12345678'),
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    const key = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: encoder.encode('miling-watch-sync-v1'),
        iterations: 120_000,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt'],
    );
    const plain = encoder.encode(JSON.stringify({ v: 1, tokens: [good, bad] }));
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: encoder.encode('miling-watch-sync-v1') },
        key,
        plain,
      ),
    );
    const payload = JSON.stringify({
      v: 1,
      iv: Buffer.from(iv).toString('base64'),
      data: Buffer.from(cipher).toString('base64'),
    });
    const decoded = await decryptSyncPayload(payload, '12345678');
    expect(decoded).toHaveLength(1);
    expect(decoded[0].issuer).toBe('GitHub');
  });
});

describe('合并同步的令牌', () => {
  const incoming = (overrides: Partial<SyncToken> = {}): SyncToken => ({
    issuer: 'GitHub',
    account: 'demo@example.com',
    secret: 'JBSWY3DPEHPK3PXP',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    favorite: false,
    ...overrides,
  });

  it('按密钥合并：新增、更新元数据、保留本机专属令牌与收藏状态', () => {
    const local = [
      makeToken(),
      makeToken({ id: 'local-2', issuer: '本机额外', account: 'x', secret: 'GEZDGNBVGY3TQOJQ', favorite: false }),
    ];
    const { tokens, added, updated } = mergeSyncedTokens(
      local,
      [
        // 同一密钥但改名了：应更新而不是新增，且保留本机收藏
        incoming({ issuer: 'GitHub Enterprise', account: 'ops@example.com', favorite: false }),
        incoming({ issuer: 'Notion', account: 'work', secret: 'MFRGGZDFMZTWQ2LK' }),
        incoming({ issuer: 'Notion', account: 'work', secret: 'MFRGGZDFMZTWQ2LK' }),
      ],
      5000,
    );
    expect(added).toBe(1);
    expect(updated).toBe(1);
    expect(tokens).toHaveLength(3);
    expect(tokens[0]).toMatchObject({
      id: 'local-1',
      issuer: 'GitHub Enterprise',
      account: 'ops@example.com',
      favorite: true,
      createdAt: 1000,
      updatedAt: 5000,
    });
    expect(tokens[1]).toMatchObject({ id: 'local-2', issuer: '本机额外' });
    expect(tokens[2]).toMatchObject({
      issuer: 'Notion',
      account: 'work',
      secret: 'MFRGGZDFMZTWQ2LK',
      favorite: false,
    });
    expect(tokens[2].id).not.toBe('local-1');
  });

  it('没有变化时不重复计数，非法密钥被忽略', () => {
    const local = [makeToken({ favorite: false })];
    const same = mergeSyncedTokens(local, [incoming(), incoming({ issuer: '坏数据', secret: '!!!!' })], 9000);
    expect(same.added).toBe(0);
    expect(same.updated).toBe(0);
    expect(same.tokens[0].updatedAt).toBe(1000);
  });
});

describe('手表地址解析', () => {
  it('支持裸 IP、带端口与带协议的写法', () => {
    expect(parseWatchAddress('192.168.1.23')).toEqual({ host: '192.168.1.23', port: WATCH_SYNC_DEFAULT_PORT });
    expect(parseWatchAddress(' 192.168.1.23:47830 ')).toEqual({ host: '192.168.1.23', port: 47830 });
    expect(parseWatchAddress('http://10.0.0.8:47820/')).toEqual({ host: '10.0.0.8', port: 47820 });
    expect(parseWatchAddress('172.16.5.4:1')).toEqual({ host: '172.16.5.4', port: 1 });
  });

  it('拒绝空值、域名与非法地址', () => {
    expect(parseWatchAddress('')).toBeNull();
    expect(parseWatchAddress('   ')).toBeNull();
    expect(parseWatchAddress('watch.local')).toBeNull();
    expect(parseWatchAddress('192.168.1')).toBeNull();
    expect(parseWatchAddress('192.168.1.256')).toBeNull();
    expect(parseWatchAddress('192.168.1.23:0')).toBeNull();
    expect(parseWatchAddress('192.168.1.23:70000')).toBeNull();
    expect(parseWatchAddress('192.168.1.23:abc')).toBeNull();
    expect(parseWatchAddress('https://192.168.1.23:47820')).toEqual({ host: '192.168.1.23', port: 47820 });
    expect(parseWatchAddress('ftp://192.168.1.23')).toBeNull();
  });

  it('格式化地址', () => {
    expect(formatWatchAddress('192.168.1.23', 47820)).toBe('192.168.1.23:47820');
  });
});
