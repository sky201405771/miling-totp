import { describe, expect, it } from 'vitest';
import { createEmptyVault, normalizeVaultData, tokenFromDraft, type VaultData } from './types';
import {
  createSession,
  decryptRecord,
  encryptForBackup,
  encryptWithSession,
  parseBackupText,
  VaultCryptoError,
  type EncryptedRecord,
} from './vault';

const draft = {
  issuer: 'GitHub',
  account: 'alice@example.com',
  secret: 'JBSWY3DPEHPK3PXP',
  algorithm: 'SHA1' as const,
  digits: 6 as const,
  period: 30,
};

function sampleVault(): VaultData {
  return {
    version: 1,
    tokens: [tokenFromDraft(draft, 1_700_000_000_000)],
    settings: { autoLockSeconds: 60, hideCodes: false },
  };
}

describe('保险库加解密', () => {
  it('使用主密码加密后可正确解密，并保持数据一致', async () => {
    const vault = sampleVault();
    const session = await createSession('Str0ng-Passw0rd!');
    const record = await encryptWithSession(vault, session);
    expect(record.encrypted).toBe(true);
    expect(record.ciphertext).not.toContain('JBSWY3DPEHPK3PXP');
    expect(record.kdf.iterations).toBe(310_000);

    const decrypted = await decryptRecord(record, 'Str0ng-Passw0rd!');
    expect(decrypted.data.tokens).toHaveLength(1);
    expect(decrypted.data.tokens[0]).toMatchObject(draft);
    expect(decrypted.data.settings).toEqual({ autoLockSeconds: 60, hideCodes: false });
  });

  it('错误密码解密失败并标记为 wrong-password', async () => {
    const session = await createSession('correct-password');
    const record = await encryptWithSession(sampleVault(), session);
    await expect(decryptRecord(record, 'wrong-password')).rejects.toMatchObject({
      name: 'VaultCryptoError',
      code: 'wrong-password',
    });
  });

  it('密文被篡改时无法通过认证', async () => {
    const session = await createSession('correct-password');
    const record = await encryptWithSession(sampleVault(), session);
    const bytes = Buffer.from(record.ciphertext, 'base64');
    bytes[bytes.length - 1] ^= 0x01;
    const tampered: EncryptedRecord = { ...record, ciphertext: bytes.toString('base64') };
    await expect(decryptRecord(tampered, 'correct-password')).rejects.toBeInstanceOf(VaultCryptoError);
  });

  it('备份文件带格式标记，可校验并解密', async () => {
    const backup = await encryptForBackup(sampleVault(), 'backup-password');
    const text = JSON.stringify(backup);
    const parsed = parseBackupText(text);
    expect(parsed.format).toBe('miling-backup');
    const decrypted = await decryptRecord(parsed.vault, 'backup-password');
    expect(decrypted.data.tokens[0].issuer).toBe('GitHub');
  });

  it('拒绝格式不正确或参数异常的备份', async () => {
    expect(() => parseBackupText('not-json')).toThrow(/有效的密令备份/);
    expect(() => parseBackupText(JSON.stringify({ format: 'other', version: 1 }))).toThrow(/格式不正确/);

    const session = await createSession('backup-password');
    const record = await encryptWithSession(sampleVault(), session);
    const weak = { ...record, kdf: { ...record.kdf, iterations: 1000 } };
    await expect(decryptRecord(weak, 'backup-password')).rejects.toMatchObject({ code: 'unsupported' });
  });
});

describe('数据清理与校验', () => {
  it('读取损坏数据时剔除非法令牌并去重', () => {
    const token = tokenFromDraft(draft, 1_000);
    const cleaned = normalizeVaultData({
      version: 1,
      tokens: [
        token,
        { ...token, id: 'duplicate' },
        { ...token, id: 'bad-secret', secret: 'not-base32!' },
        { ...token, id: 'bad-secret-2', secret: 'JBSWY3DP' },
        null,
      ],
      settings: { autoLockSeconds: 999, hideCodes: 'yes' },
    });
    expect(cleaned.tokens).toHaveLength(1);
    expect(cleaned.tokens[0].id).toBe(token.id);
    expect(cleaned.settings.autoLockSeconds).toBe(60);
    expect(cleaned.settings.hideCodes).toBe(false);
  });

  it('空保险库结构正确', () => {
    const empty = createEmptyVault();
    expect(empty.tokens).toEqual([]);
    expect(empty.settings.autoLockSeconds).toBe(60);
  });
});
