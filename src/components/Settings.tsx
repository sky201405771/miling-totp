import { useRef, useState } from 'react';
import {
  Download,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  TimerReset,
  Trash2,
  Upload,
  Watch,
  X,
} from 'lucide-react';
import type { ThemePref, VaultSettings } from '../lib/types';
import { AUTO_LOCK_OPTIONS } from '../lib/types';
import { ConfirmDialog } from './Dialogs';
import { Overlay } from './Overlay';

interface SettingsProps {
  encrypted: boolean;
  cryptoAvailable: boolean;
  settings: VaultSettings;
  tokenCount: number;
  themePref: ThemePref;
  onClose: () => void;
  onThemeChange: (theme: ThemePref) => void;
  onUpdateSettings: (patch: Partial<VaultSettings>) => void | Promise<void>;
  onEnablePassword: () => void;
  onDisablePassword: () => void;
  onExportBackup: () => void;
  onImportFile: (file: File) => void;
  onClearTokens: () => Promise<void>;
  showWatchSync?: boolean;
  onSyncWatch?: () => void;
}

const THEME_OPTIONS: { value: ThemePref; label: string; icon: typeof Monitor }[] = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
];

export function Settings({
  encrypted,
  cryptoAvailable,
  settings,
  tokenCount,
  themePref,
  onClose,
  onThemeChange,
  onUpdateSettings,
  onEnablePassword,
  onDisablePassword,
  onExportBackup,
  onImportFile,
  onClearTokens,
  showWatchSync = false,
  onSyncWatch,
}: SettingsProps) {
  const [clearOpen, setClearOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const passwordControllable = cryptoAvailable;

  return (
    <Overlay onClose={onClose} labelledBy="settings-title" className="sheet--settings" fullOnMobile>
      <header className="sheet-head sheet-head--center">
        <span className="sheet-head__spacer" aria-hidden="true" />
        <h2 id="settings-title">设置</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭设置">
          <X size={20} aria-hidden="true" />
        </button>
      </header>

      <div className="sheet-body settings">
        <section className="settings-section">
          <h3>安全</h3>
          <div className="settings-card">
            <div className="settings-row">
              <span className="row-icon row-icon--accent">
                <ShieldCheck size={18} aria-hidden="true" />
              </span>
              <div className="settings-row__text">
                <strong>
                  主密码保护
                  <span className={`badge ${encrypted ? 'badge--ok' : ''}`}>{encrypted ? '已开启' : '未开启'}</span>
                </strong>
                <span>
                  {encrypted
                    ? '令牌以 AES-256-GCM 加密保存在本机'
                    : '令牌以未加密形式保存在本机'}
                </span>
              </div>
              <button
                type="button"
                className={`btn btn--sm ${encrypted ? 'btn--soft' : 'btn--primary'}`}
                onClick={encrypted ? onDisablePassword : onEnablePassword}
                disabled={!passwordControllable}
                title={!passwordControllable ? '当前环境不支持加密接口' : undefined}
              >
                {encrypted ? '关闭' : '开启'}
              </button>
            </div>

            <div className="settings-row">
              <span className="row-icon">
                <TimerReset size={18} aria-hidden="true" />
              </span>
              <div className="settings-row__text">
                <strong>自动锁定</strong>
                <span>
                  {encrypted
                    ? '闲置一段时间后自动上锁'
                    : '开启主密码保护后可用'}
                </span>
              </div>
              <select
                className="select select--sm"
                value={settings.autoLockSeconds}
                onChange={(event) =>
                  void onUpdateSettings({ autoLockSeconds: Number(event.target.value) })
                }
                disabled={!encrypted}
                aria-label="自动锁定时间"
              >
                {AUTO_LOCK_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-row">
              <span className="row-icon">
                <EyeOff size={18} aria-hidden="true" />
              </span>
              <div className="settings-row__text">
                <strong>隐藏验证码</strong>
                <span>默认用圆点遮挡，适合在公共场合使用</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.hideCodes}
                aria-label="隐藏验证码"
                className={`switch ${settings.hideCodes ? 'is-on' : ''}`}
                onClick={() => void onUpdateSettings({ hideCodes: !settings.hideCodes })}
              >
                <span />
              </button>
            </div>
          </div>
        </section>

        {showWatchSync && (
          <section className="settings-section">
            <h3>手表</h3>
            <div className="settings-card">
              <div className="settings-row">
                <span className="row-icon row-icon--accent">
                  <Watch size={18} aria-hidden="true" />
                </span>
                <div className="settings-row__text">
                  <strong>同步到手表</strong>
                  <span>用 8 位配对码加密，经同一 Wi-Fi 发送到手表</span>
                </div>
                <button type="button" className="btn btn--soft btn--sm" onClick={onSyncWatch}>
                  同步
                </button>
              </div>
            </div>
          </section>
        )}

        <section className="settings-section">
          <h3>外观</h3>
          <div className="theme-picker" role="group" aria-label="主题">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = themePref === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  className={`theme-option ${active ? 'is-active' : ''}`}
                  onClick={() => onThemeChange(option.value)}
                  aria-pressed={active}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="settings-section">
          <h3>数据与备份</h3>
          <div className="settings-card">
            <div className="settings-row">
              <span className="row-icon">
                <Download size={18} aria-hidden="true" />
              </span>
              <div className="settings-row__text">
                <strong>导出加密备份</strong>
                <span>独立密码加密，可跨设备迁移</span>
              </div>
              <button type="button" className="btn btn--soft btn--sm" onClick={onExportBackup}>
                导出
              </button>
            </div>

            <div className="settings-row">
              <span className="row-icon">
                <Upload size={18} aria-hidden="true" />
              </span>
              <div className="settings-row__text">
                <strong>导入备份</strong>
                <span>从 .miling 文件合并令牌，重复项自动跳过</span>
              </div>
              <button
                type="button"
                className="btn btn--soft btn--sm"
                onClick={() => importInputRef.current?.click()}
              >
                导入
              </button>
              <input
                ref={importInputRef}
                type="file"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onImportFile(file);
                  event.target.value = '';
                }}
              />
            </div>

            <div className="settings-row">
              <span className="row-icon row-icon--danger">
                <Trash2 size={18} aria-hidden="true" />
              </span>
              <div className="settings-row__text">
                <strong>清空全部令牌</strong>
                <span>删除本机 {tokenCount} 个令牌，保留主密码与设置</span>
              </div>
              <button
                type="button"
                className="btn btn--danger-ghost btn--sm"
                onClick={() => setClearOpen(true)}
                disabled={tokenCount === 0}
              >
                清空
              </button>
            </div>
          </div>
        </section>

        <section className="settings-section">
          <h3>关于</h3>
          <div className="about-card">
            <span className="about-card__icon">
              <LockKeyhole size={20} aria-hidden="true" />
            </span>
            <div>
              <strong>密令 · 离线 TOTP 验证器</strong>
              <p>
                所有令牌只保存在这台设备上，应用不发起任何网络请求。支持 SHA-1、SHA-256、SHA-512
                算法，以及 6 位和 8 位验证码。
              </p>
              <span className="about-card__meta">
                版本 1.2.0 · 作者：sky小羲
                <br />
                AES-256-GCM · PBKDF2 310,000 次
              </span>
            </div>
          </div>
        </section>

        <p className="settings__foot">
          <KeyRound size={13} aria-hidden="true" />
          没有账号、没有云端、没有追踪。你的密钥只属于你。
        </p>
      </div>

      {clearOpen && (
        <ConfirmDialog
          title="清空全部令牌？"
          description={
            <>
              将永久删除本机上的 <strong>{tokenCount}</strong> 个令牌。
              {encrypted ? '主密码和偏好设置会保留。' : '此操作无法撤销。'}
              建议先导出加密备份。
            </>
          }
          confirmLabel="清空全部令牌"
          busyLabel="正在清空…"
          onClose={() => setClearOpen(false)}
          onConfirm={async () => {
            await onClearTokens();
            setClearOpen(false);
          }}
        />
      )}
    </Overlay>
  );
}
