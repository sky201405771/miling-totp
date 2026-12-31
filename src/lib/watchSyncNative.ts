import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * 原生「WatchSync」插件：同一 Wi-Fi 局域网同步通道（不依赖 Google Play 服务）。
 * - 手表端：启动本地 HTTP 接收服务，手机把密文 POST 过来后由 JS 轮询取出；
 * - 手机端：UDP 广播发现同一 Wi-Fi 下的手表，或由用户手动填写地址后发送密文。
 * 加解密在 watchSync.ts 中用配对码完成，原生层接触不到明文。
 */
export interface WatchDevice {
  host: string;
  port: number;
}

export interface WatchServerInfo {
  port: number;
  addresses: string[];
}

export interface WatchInbox {
  payload: string | null;
  from: string;
  updatedAt: number;
}

interface WatchSyncNativePlugin {
  available(): Promise<{ available: boolean }>;
  startServer(): Promise<{ port: number; addresses: string[] }>;
  stopServer(): Promise<{ ok: boolean }>;
  pollInbox(): Promise<{ payload: string | null; from?: string; updatedAt?: number }>;
  discover(): Promise<{ devices: { host: string; port: number }[] }>;
  send(options: { host: string; port: number; payload: string }): Promise<{ ok: boolean }>;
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

/** 当前设备是否有可用的网络连接（用于判断能否进行局域网同步）。 */
export async function watchSyncAvailable(): Promise<boolean> {
  if (Capacitor.getPlatform() !== 'android') return false;
  try {
    const res = await WatchSyncNative.available();
    return res?.available === true;
  } catch {
    return false;
  }
}

/** 手表端：启动本地接收服务，返回端口与当前设备的局域网地址。 */
export async function startWatchSyncServer(): Promise<WatchServerInfo> {
  try {
    const res = await WatchSyncNative.startServer();
    const port = Number(res?.port) || 0;
    const addresses = Array.isArray(res?.addresses)
      ? res.addresses.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];
    if (!port) throw new Error('missing port');
    return { port, addresses };
  } catch (error) {
    throw new Error(
      messageOf(error, '无法启动本地同步服务：请确认手表已连接 Wi-Fi 后重试'),
    );
  }
}

/** 手表端：关闭本地接收服务。 */
export async function stopWatchSyncServer(): Promise<void> {
  try {
    await WatchSyncNative.stopServer();
  } catch {
    /* 页面卸载时取消失败无需提示 */
  }
}

/** 手表端：取出最近一次收到的同步密文（没有则为 null）。 */
export async function pollWatchInbox(): Promise<WatchInbox> {
  try {
    const res = await WatchSyncNative.pollInbox();
    return {
      payload: typeof res?.payload === 'string' && res.payload ? res.payload : null,
      from: typeof res?.from === 'string' ? res.from : '',
      updatedAt: Number(res?.updatedAt) || 0,
    };
  } catch (error) {
    throw new Error(messageOf(error, '读取手机同步数据失败'));
  }
}

/** 手机端：广播发现同一 Wi-Fi 下正在等待同步的手表。 */
export async function discoverWatchDevices(): Promise<WatchDevice[]> {
  try {
    const res = await WatchSyncNative.discover();
    const list = Array.isArray(res?.devices) ? res.devices : [];
    return list
      .filter((item) => item && typeof item.host === 'string' && item.host && Number(item.port) > 0)
      .map((item) => ({ host: item.host, port: Number(item.port) }));
  } catch {
    return [];
  }
}

/** 手机端：把加密后的同步载荷通过局域网发送到手表。 */
export async function sendVaultToWatch(
  host: string,
  port: number,
  payload: string,
): Promise<void> {
  try {
    await WatchSyncNative.send({ host, port, payload });
  } catch (error) {
    throw new Error(
      messageOf(
        error,
        '无法连接手表：请确认两台设备连接同一 Wi-Fi，且手表停留在「从手机同步」页面',
      ),
    );
  }
}
