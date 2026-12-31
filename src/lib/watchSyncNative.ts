import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * 原生「WatchSync」插件：只负责把密文放进 Wear OS Data Layer / 从 Data Layer 读出。
 * 加解密在 watchSync.ts 中用配对码完成，原生层接触不到明文。
 */
interface WatchSyncNativePlugin {
  available(): Promise<{ available: boolean }>;
  publish(options: { payload: string }): Promise<{ ok: boolean }>;
  read(): Promise<{ payload: string | null; updatedAt: number }>;
}

const WatchSyncNative = registerPlugin<WatchSyncNativePlugin>('WatchSync');

function messageOf(error: unknown, fallback: string): string {
  if (error && typeof error === 'object') {
    const record = error as { message?: unknown; errorMessage?: unknown };
    const message = record.message || record.errorMessage;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  if (typeof error === 'string' && error.trim()) return error.trim();
  return fallback;
}

/** 检查设备是否具备与手表通信的条件（Android + 可用的 Google Play 服务）。 */
export async function watchSyncAvailable(): Promise<boolean> {
  if (Capacitor.getPlatform() !== 'android') return false;
  try {
    const res = await WatchSyncNative.available();
    return res?.available === true;
  } catch {
    return false;
  }
}

/** 手机端调用：把加密后的同步载荷放入 Data Layer。 */
export async function publishVaultToWatch(payload: string): Promise<void> {
  try {
    await WatchSyncNative.publish({ payload });
  } catch (error) {
    throw new Error(
      messageOf(
        error,
        '无法与手表通信：请确认手表已配对并开启蓝牙，且手机已安装 Google Play 服务',
      ),
    );
  }
}

/** 手表端调用：读取最近一次手机发送的同步载荷（没有则为 null）。 */
export async function readVaultFromPhone(): Promise<{ payload: string | null; updatedAt: number }> {
  try {
    const res = await WatchSyncNative.read();
    return {
      payload: typeof res?.payload === 'string' && res.payload ? res.payload : null,
      updatedAt: Number(res?.updatedAt) || 0,
    };
  } catch (error) {
    throw new Error(messageOf(error, '无法读取手机数据：请确认手表已与手机配对且开启蓝牙'));
  }
}
