package com.miling.totp;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 必须在 super.onCreate() 之前注册：BridgeActivity 会在父类 onCreate 中创建 Bridge 并加载页面
        registerPlugin(WatchSyncPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
