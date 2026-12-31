package com.miling.totp;

import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.wearable.DataItem;
import com.google.android.gms.wearable.DataItemBuffer;
import com.google.android.gms.wearable.DataMap;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.PutDataRequest;
import com.google.android.gms.wearable.Wearable;

/**
 * 密令 · 手机与 Wear OS 手表之间的加密同步通道。
 * 本插件只负责把已经用配对码加密好的字符串放入 Wear OS Data Layer，或从 Data Layer 读出；
 * 明文令牌永远不会经过原生层，也不会离开两台设备之间的 Google Play 服务通道。
 */
@CapacitorPlugin(name = "WatchSync")
public class WatchSyncPlugin extends Plugin {

    private static final String PATH = "/miling_sync_v1";
    private static final String KEY_PAYLOAD = "payload";
    private static final String KEY_UPDATED_AT = "updatedAt";
    private static final int MAX_PAYLOAD_CHARS = 200_000;
    private static final String MSG_UNAVAILABLE = "未检测到可用的 Google Play 服务，无法与手表同步";
    private static final String MSG_FAILED = "与手表通信失败，请确认手表已配对并开启蓝牙";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private void resolveOnMain(PluginCall call, JSObject result) {
        mainHandler.post(() -> call.resolve(result));
    }

    private void rejectOnMain(PluginCall call, String message) {
        mainHandler.post(() -> call.reject(message));
    }

    private boolean hasPlayServices() {
        Context context = getContext();
        if (context == null) return false;
        try {
            context.getPackageManager().getPackageInfo("com.google.android.gms", 0);
            return true;
        } catch (PackageManager.NameNotFoundException error) {
            return false;
        }
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", hasPlayServices());
        call.resolve(result);
    }

    @PluginMethod
    public void publish(PluginCall call) {
        String payload = call.getString("payload");
        if (payload == null || payload.isEmpty()) {
            call.reject("同步数据为空");
            return;
        }
        if (payload.length() > MAX_PAYLOAD_CHARS) {
            call.reject("同步数据过大");
            return;
        }
        if (!hasPlayServices()) {
            call.reject(MSG_UNAVAILABLE);
            return;
        }
        try {
            PutDataMapRequest request = PutDataMapRequest.create(PATH);
            request.getDataMap().putString(KEY_PAYLOAD, payload);
            request.getDataMap().putLong(KEY_UPDATED_AT, System.currentTimeMillis());
            PutDataRequest putRequest = request.asPutDataRequest();
            putRequest.setUrgent();
            Wearable.getDataClient(getContext())
                .putDataItem(putRequest)
                .addOnSuccessListener(result -> {
                    JSObject response = new JSObject();
                    response.put("ok", true);
                    resolveOnMain(call, response);
                })
                .addOnFailureListener(error -> rejectOnMain(call, MSG_FAILED));
        } catch (Exception error) {
            call.reject(MSG_FAILED);
        }
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (!hasPlayServices()) {
            call.reject(MSG_UNAVAILABLE);
            return;
        }
        try {
            Uri uri = new Uri.Builder().scheme("wear").path(PATH).build();
            Wearable.getDataClient(getContext())
                .getDataItems(uri)
                .addOnSuccessListener(buffer -> {
                    String bestPayload = null;
                    long bestUpdatedAt = 0;
                    try {
                        for (DataItem item : buffer) {
                            if (!item.isDataValid()) continue;
                            DataMap dataMap = DataMapItem.fromDataItem(item).getDataMap();
                            String payload = dataMap.getString(KEY_PAYLOAD);
                            long updatedAt = dataMap.getLong(KEY_UPDATED_AT);
                            if (payload != null && !payload.isEmpty() && updatedAt >= bestUpdatedAt) {
                                bestPayload = payload;
                                bestUpdatedAt = updatedAt;
                            }
                        }
                    } catch (Exception ignored) {
                        // 读取失败按“没有数据”处理，由 JS 层给出提示
                    } finally {
                        buffer.release();
                    }
                    JSObject result = new JSObject();
                    result.put("payload", bestPayload);
                    result.put("updatedAt", bestUpdatedAt);
                    resolveOnMain(call, result);
                })
                .addOnFailureListener(error -> rejectOnMain(call, MSG_FAILED));
        } catch (Exception error) {
            call.reject(MSG_FAILED);
        }
    }
}
