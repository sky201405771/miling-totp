import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.miling.totp',
  appName: '密令',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#070a10',
    webContentsDebuggingEnabled: false,
  },
};

export default config;
