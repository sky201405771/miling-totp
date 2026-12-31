import { useCallback, useRef, useState } from 'react';
import {
  createEmptyVault,
  generateId,
  normalizeVaultData,
  tokenFingerprint,
  type Token,
  type VaultData,
  type VaultSettings,
} from '../lib/types';
import {
  createSession,
  decryptRecord,
  encryptForBackup,
  encryptWithSession,
  hasWebCrypto,
  isEncryptedRecord,
  parseBackupText,
  readStoredVault,
  removeStoredVault,
  VaultCryptoError,
  writeStoredVault,
  type BackupFile,
  type EncryptedRecord,
  type StoredVault,
  type VaultSession,
} from '../lib/vault';

export type VaultStatus = 'setup' | 'locked' | 'unlocked';

interface VaultState {
  status: VaultStatus;
  data: VaultData | null;
  encrypted: boolean;
  record: StoredVault | null;
}

function loadInitialState(): VaultState {
  const record = readStoredVault();
  if (!record) {
    return { status: 'setup', data: null, encrypted: false, record: null };
  }
  if (isEncryptedRecord(record)) {
    return { status: 'locked', data: null, encrypted: true, record };
  }
  try {
    const data = normalizeVaultData(record.data);
    return { status: 'unlocked', data, encrypted: false, record };
  } catch {
    removeStoredVault();
    return { status: 'setup', data: null, encrypted: false, record: null };
  }
}

export interface VaultApi {
  status: VaultStatus;
  data: VaultData | null;
  encrypted: boolean;
  cryptoAvailable: boolean;
  setupVault: (password: string | null) => Promise<void>;
  unlock: (password: string) => Promise<void>;
  lock: () => void;
  updateData: (updater: (prev: VaultData) => VaultData) => Promise<VaultData>;
  updateSettings: (patch: Partial<VaultSettings>) => Promise<void>;
  enablePassword: (currentPassword: string | null, nextPassword: string) => Promise<void>;
  disablePassword: (currentPassword: string) => Promise<void>;
  exportBackup: (password: string) => Promise<BackupFile>;
  importBackup: (text: string, password: string) => Promise<{ added: number; duplicates: number }>;
  clearTokens: () => Promise<void>;
}

export function useVault(): VaultApi {
  const [state, setState] = useState<VaultState>(loadInitialState);

  const stateRef = useRef(state);
  const dataRef = useRef<VaultData | null>(state.data);
  const encryptedRef = useRef(state.encrypted);
  const sessionRef = useRef<VaultSession | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const applyState = useCallback((next: VaultState) => {
    stateRef.current = next;
    dataRef.current = next.data;
    encryptedRef.current = next.encrypted;
    setState(next);
  }, []);

  const applyData = useCallback(
    (data: VaultData, encrypted: boolean, record: StoredVault | null) => {
      const next: VaultState = {
        status: 'unlocked',
        data,
        encrypted,
        record,
      };
      applyState(next);
    },
    [applyState],
  );

  const setupVault = useCallback(
    async (password: string | null) => {
      const data = createEmptyVault();
      if (password) {
        if (!hasWebCrypto()) {
          throw new VaultCryptoError('no-crypto', '当前环境不支持加密，请使用桌面版、安卓版或 HTTPS 页面');
        }
        const session = await createSession(password);
        const record = await encryptWithSession(data, session);
        writeStoredVault(record);
        sessionRef.current = session;
        applyData(data, true, record);
      } else {
        const record: StoredVault = { v: 1, encrypted: false, data };
        writeStoredVault(record);
        sessionRef.current = null;
        applyData(data, false, record);
      }
    },
    [applyData],
  );

  const unlock = useCallback(
    async (password: string) => {
      const record = stateRef.current.record;
      if (!record || !isEncryptedRecord(record)) throw new Error('保险库未加密');
      const result = await decryptRecord(record, password);
      sessionRef.current = result.session;
      applyData(result.data, true, record);
    },
    [applyData],
  );

  const lock = useCallback(() => {
    if (!encryptedRef.current) return;
    sessionRef.current = null;
    const record = stateRef.current.record;
    applyState({ status: 'locked', data: null, encrypted: true, record });
  }, [applyState]);

  /** 串行写入，避免快速连续修改时旧数据覆盖新数据 */
  const updateData = useCallback(
    (updater: (prev: VaultData) => VaultData): Promise<VaultData> => {
      const task = async (): Promise<VaultData> => {
        const prev = dataRef.current;
        if (!prev) throw new Error('保险库尚未解锁');
        const next = updater(prev);
        if (encryptedRef.current) {
          const session = sessionRef.current;
          if (!session) throw new Error('保险库已锁定');
          const record = await encryptWithSession(next, session);
          writeStoredVault(record);
          applyData(next, true, record);
        } else {
          const record: StoredVault = { v: 1, encrypted: false, data: next };
          writeStoredVault(record);
          applyData(next, false, record);
        }
        return next;
      };
      const run = queueRef.current.then(task, task);
      queueRef.current = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    [applyData],
  );

  const updateSettings = useCallback(
    async (patch: Partial<VaultSettings>) => {
      await updateData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    },
    [updateData],
  );

  const verifyCurrentPassword = useCallback(async (password: string) => {
    const record = stateRef.current.record;
    if (!record || !isEncryptedRecord(record)) return;
    await decryptRecord(record, password);
  }, []);

  const enablePassword = useCallback(
    async (currentPassword: string | null, nextPassword: string) => {
      if (!hasWebCrypto()) {
        throw new VaultCryptoError('no-crypto', '当前环境不支持加密，请使用桌面版、安卓版或 HTTPS 页面');
      }
      const data = dataRef.current;
      if (!data) throw new Error('保险库尚未解锁');
      if (encryptedRef.current) {
        if (!currentPassword) throw new VaultCryptoError('wrong-password', '请输入当前主密码');
        await verifyCurrentPassword(currentPassword);
      }
      const session = await createSession(nextPassword);
      const record = await encryptWithSession(data, session);
      writeStoredVault(record);
      sessionRef.current = session;
      applyData(data, true, record);
    },
    [applyData, verifyCurrentPassword],
  );

  const disablePassword = useCallback(
    async (currentPassword: string) => {
      const data = dataRef.current;
      if (!data) throw new Error('保险库尚未解锁');
      if (!encryptedRef.current) return;
      await verifyCurrentPassword(currentPassword);
      const record: StoredVault = { v: 1, encrypted: false, data };
      writeStoredVault(record);
      sessionRef.current = null;
      applyData(data, false, record);
    },
    [applyData, verifyCurrentPassword],
  );

  const exportBackup = useCallback(async (password: string): Promise<BackupFile> => {
    const data = dataRef.current;
    if (!data) throw new Error('保险库尚未解锁');
    return encryptForBackup(data, password);
  }, []);

  const importBackup = useCallback(
    async (text: string, password: string): Promise<{ added: number; duplicates: number }> => {
      const backup = parseBackupText(text);
      const { data: incoming } = await decryptRecord(backup.vault, password);
      const existing = dataRef.current;
      if (!existing) throw new Error('保险库尚未解锁');
      const known = new Set(existing.tokens.map(tokenFingerprint));
      const additions: Token[] = [];
      let duplicates = 0;
      for (const token of incoming.tokens) {
        const fp = tokenFingerprint(token);
        if (known.has(fp)) {
          duplicates += 1;
          continue;
        }
        known.add(fp);
        additions.push({
          ...token,
          id: generateId(),
          updatedAt: Date.now(),
        });
      }
      if (additions.length > 0) {
        await updateData((prev) => ({ ...prev, tokens: [...prev.tokens, ...additions] }));
      }
      return { added: additions.length, duplicates };
    },
    [updateData],
  );

  const clearTokens = useCallback(async () => {
    await updateData((prev) => ({ ...prev, tokens: [] }));
  }, [updateData]);

  return {
    status: state.status,
    data: state.data,
    encrypted: state.encrypted,
    cryptoAvailable: hasWebCrypto(),
    setupVault,
    unlock,
    lock,
    updateData,
    updateSettings,
    enablePassword,
    disablePassword,
    exportBackup,
    importBackup,
    clearTokens,
  };
}
