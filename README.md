# 密令 MiLing · 离线 TOTP 验证器

> 作者：sky小羲

**直接下载安装包**：[GitHub Releases · v1.2.0](https://github.com/sky201405771/miling-totp/releases/tag/v1.2.0)（Windows / Android 手机 / Wear OS 手表 / PWA）

一个**完全离线**的两步验证（TOTP）生成器，同一套界面同时提供 **Android 手机版**、**圆屏 Wear OS 手表版**、**Windows 桌面版**和 **PWA 网页版**。所有令牌只保存在本机，应用不连接互联网；手机与手表之间的一次性同步只走**同一个 Wi-Fi 局域网**，不依赖 Google Play 服务，且内容先用配对码加密。

- 算法：TOTP（RFC 6238）/ HOTP，支持 SHA-1、SHA-256、SHA-512，6 位与 8 位验证码，30 / 60 秒周期
- 导入：截图或图片识别二维码、粘贴 `otpauth://` 链接、粘贴 Base32 密钥、识别 Google Authenticator 迁移二维码（批量）
- 安全：主密码保护，PBKDF2-SHA256（310,000 次）+ AES-256-GCM 本地加密；剪贴板 30 秒自动清空；自动锁定
- 迁移：导出 / 导入 `.miling` 加密备份，可在 Windows、Android、PWA 之间互导
- 圆屏手表：按表盘直径等比缩放的手表专用界面（环形进度、大号验证码、滑动 / 旋钮切换）；手机可在同一 Wi-Fi 下用 8 位配对码加密后发送给手表（纯局域网，无 Google Play 服务依赖）
- 体验：深 / 浅色主题跟随系统、收藏置顶、搜索、隐藏验证码、手机与桌面自适应布局

## 交付产物（`release/`）

| 产物 | 适用平台 | 说明 |
| --- | --- | --- |
| `密令-Windows-1.2.0/`、`密令-Windows-1.2.0-x64.zip` | Windows 10 / 11（x64） | 免安装便携版，解压后双击 `MiLing.exe` |
| `密令-Android-1.2.0.apk` | Android 7.0+（minSdk 24） | 已签名的手机版 APK |
| `密令-WearOS-1.2.0.apk` | 圆屏安卓手表（Wear OS，建议 Wear OS 3+） | 独立运行的手表版 APK，不需要手机端配套应用即可使用 |
| `密令-PWA-1.2.0.zip` | 手机 / 电脑浏览器 | 静态站点包，放到任意 HTTPS 或 localhost 即可安装为 PWA |

`release/SHA256SUMS.txt` 提供各压缩包与 APK 的校验值。

## 安装与使用

### Windows

1. 解压 `密令-Windows-1.2.0-x64.zip` 到任意目录（无需安装）。
2. 双击 `MiLing.exe`。若 SmartScreen 提示"Windows 已保护你的电脑"，点击"更多信息 → 仍要运行"（本程序未购买代码签名证书）。
3. 首次启动可直接跳过主密码试用，建议在「设置 → 主密码保护」中开启加密。

桌面端快捷键：`Ctrl + Shift + L` 立即锁定保险库；在令牌列表中按 `C` 复制当前选中的验证码。

### Android 手机

1. 将 `密令-Android-1.2.0.apk` 传到手机，在文件管理器中点击安装（需允许"安装未知应用"）。
2. 应用没有统计或推送组件；仅在「同步到手表」时使用局域网（申请网络权限用于本地 HTTP 与 UDP 发现，不连接互联网）。
3. 外观、布局与 Windows / 手机浏览器一致（移动端底部导航 + 卡片列表）。

### 圆屏安卓手表（Wear OS）

1. 安装 `密令-WearOS-1.2.0.apk`。可通过电脑 `adb install 密令-WearOS-1.2.0.apk`，或把 APK 传到手表后用文件管理器打开（需在开发者选项中允许"通过 USB / 蓝牙安装"或"未知来源"）。
2. 启动后直接进入手表主界面（首次自动创建本机令牌库，无引导页）。应用为独立应用，不依赖手机端；手表图标、启动屏与界面均按圆形屏幕设计，所有内容位于圆内安全区。
3. 操作方式：

| 位置 | 操作 | 效果 |
| --- | --- | --- |
| 主界面（大验证码） | 上下或左右滑动 / 旋转表冠 | 切换到下一个 / 上一个令牌 |
| 主界面 | 轻点 | 复制当前验证码（30 秒后自动清除剪贴板）；若开启了"隐藏验证码"，第一次轻点先显示验证码 |
| 主界面左下圆钮 | 轻点 | 打开令牌列表：轻点一行切换令牌，长按一行编辑 / 收藏 / 删除 |
| 主界面右下圆钮 | 轻点 | 打开设置：隐藏验证码、从手机同步、清空全部令牌 |
| 列表右上角 `＋` | 轻点 | 手动添加令牌（支持 Base32 密钥、`otpauth://` 链接、迁移链接；点击三个胶囊按钮可切换算法 / 位数 / 周期） |

4. 手表端固定使用深色界面，并以表盘直径的百分比（`--u = 1%`）缩放全部字号与间距，适配 192px 到 480px 的圆屏（已在 192 / 240 / 320 / 454 四种尺寸下做过圆形裁切检查）。

#### 从手机同步到手表（可选）

手表可以完全独立使用；如果手机上已经录入了很多令牌，可以用一次性配对码加密传输：

1. 确保**手机和手表连接同一个 Wi-Fi**（手机开热点、手表连该热点也可以）。不需要 Google Play 服务，也不需要蓝牙。
2. 在**手表**上打开「设置 → 从手机同步」，页面会显示 8 位配对码与手表地址（如 `192.168.1.23:47820`），保持该页面开启。
3. 在**手机**上打开「设置 → 手表 → 同步到手表」，手机会自动搜索同一 Wi-Fi 下的手表并填入地址（找不到时会自动列出，也可手动填写表盘上显示的地址）；输入手表上的 8 位配对码后点击「发送到手表」。
4. 手表会自动接收并合并，屏幕上显示"已接收：新增 x 个，更新 y 个"，轻点「查看令牌」返回。

同步规则与安全说明：

- 手机端用配对码经 PBKDF2-SHA256（120,000 次）派生 256 位密钥，再用 AES-256-GCM 加密令牌列表，然后通过局域网 HTTP `POST` 发给手表地址；局域网中只经过密文，明文不会离开两台设备。
- 如果路由器开启了"AP 隔离 / 访客网络隔离"，两台设备无法互相访问，请改用同一个普通 Wi-Fi 或手机热点。
- 配对码只在当次同步页有效，离开后重新进入会生成新的配对码；配对码错误时手表会提示"配对码不匹配"并丢弃该次数据，不会改动已有令牌。
- 合并以**密钥**为身份：本机已有的相同密钥会更新名称 / 账户 / 算法等字段（保留本机收藏状态）；新密钥追加；只存在于手表上的令牌保留。手机上的改名会同步过来，但**在手机上删除不会删除手表上的令牌**。
- 同步是手机 → 手表的单向合并，手表上的改动不会回写手机。

#### 手表端的安全边界

- 手表版不提供主密码界面，令牌以未加密形式保存在应用私有目录（依赖 Wear OS 的锁屏、手腕检测与系统文件级加密保护）。如果需要主密码加密，请使用手机 / Windows 版。
- 手表版不提供导入 / 导出 `.miling` 备份的界面，以避免在小屏上操作文件选择器；迁移请使用"从手机同步"或手动添加。
- "清空全部令牌"会删除手表上的全部令牌且不可恢复。

### PWA

1. 解压 `密令-PWA-1.2.0.zip` 到任意静态服务器（需 HTTPS，或本机 `http://localhost`）。
2. 手机浏览器打开后选择"添加到主屏幕"，即可像原生应用一样全屏离线使用；Windows 上可在 Chrome / Edge 地址栏右侧点击"安装"。
3. Service Worker 会预缓存全部页面资源，断网后仍可打开；所有数据保存在浏览器本地存储中，不会上传。

> 注意：PWA 依赖浏览器配置，清除站点数据或卸载浏览器会删除令牌，请务必定期导出加密备份。

## 使用流程（手机 / 桌面）

1. **添加令牌**：点击"添加令牌"，可以
   - 上传 / 拖入 / 粘贴二维码截图（自动识别 `otpauth://` 或迁移二维码）；
   - 粘贴 `otpauth://totp/...` 链接后点击"识别链接"；
   - 手动填写发行方、账户和 Base32 密钥（支持 SHA-256 / SHA-512、8 位、周期 30 / 60 秒）。
   - 直接上传 Google Authenticator 的"转移账号"二维码截图可一次导入多个令牌（HOTP 与 MD5 令牌会被跳过并提示原因）。
2. **日常使用**：点击令牌或验证码即可复制，30 秒后自动清空剪贴板；圆环显示剩余时间，最后 5 秒变色提醒。
3. **主密码**：设置主密码后，本地存储只保存密文（AES-256-GCM），刷新或重启需要解锁；可选 30 秒 / 1 分钟 / 5 分钟 / 15 分钟无操作自动锁定。
4. **跨设备迁移**：在旧设备「设置 → 导出」生成带独立密码的 `.miling` 加密备份，在新设备「设置 → 导入」选择该文件并输入备份密码；重复令牌会自动跳过。
5. **清空**：「设置 → 清空全部令牌」会删除本机所有令牌，保留主密码与偏好设置。

## 忘记主密码怎么办

主密码只存在于你的记忆中，没有找回通道，也无法通过任何服务器恢复。如果忘记，只能清空应用数据后重新添加令牌（建议提前导出加密备份并在多处保存）。

## 从源码构建

要求：Node.js ≥ 22、JDK 21、Android SDK（platform 36、build-tools 36.0.0，仅构建 Android 时需要）。

```bash
npm install                # 安装依赖
npm run dev                # 本地开发（http://localhost:5173）
npm test                   # 运行算法、保险库与同步工具单元测试（40 项）
npm run build              # 类型检查并构建 PWA 静态资源到 dist/

npm run electron:start     # 在本机启动 Electron 桌面端
npm run package:win        # 打包 Windows x64 便携版到 release/（Linux 上也可执行）

npx cap sync android       # 将 dist/ 同步到安卓工程
cd android && ./gradlew assemblePhoneRelease assembleWearRelease
# 产物：app/build/outputs/apk/phone/release/app-phone-release.apk
#       app/build/outputs/apk/wear/release/app-wear-release.apk
```

- `android/app/build.gradle` 中定义了 `phone` 与 `wear` 两个 product flavor：两者共用同一 `applicationId`（`com.miling.totp`）与签名，不依赖 Google Play 服务或 `play-services-wearable`；`wear` 变体额外声明 `android.hardware.type.watch`、`com.google.android.wearable.standalone=true`，并用同名的 `watch-flag.js` 资源把网页层切换到手表模式。
- 同步协议：手表端在 `WatchSyncPlugin` 中开启本地 HTTP 服务（默认端口 `47820`，被占用时顺延）与 UDP 发现应答（`47821`）；手机端广播发现手表后发送密文，支持自动发现与手动填写 `IP:端口` 两种方式。
- 手表模式也可以在浏览器里预览与调试：打开 `http://localhost:5173/?watch=1`，把窗口调成方形（如 240×240、454×454）即可看到圆屏界面；`?sync=1` 可以在浏览器里预览手机端的「同步到手表」对话框。
- 打包 Windows 版时若网络访问 GitHub 较慢，可设置镜像：`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ npm run package:win`。

### 工程结构

```
src/
  lib/          TOTP 算法（纯 TS 实现 SHA/HMAC/Base32，不依赖 WebCrypto）、解析、保险库加密、平台桥
                watchSync.ts（配对码 + AES-GCM 同步载荷 + 合并规则）、watchSyncNative.ts（原生插件调用）
  hooks/        useVault（状态与加密持久化）、useCopyAction
  components/   令牌卡片、桌面详情、手机详情页、表单、设置、引导、锁屏、对话框、WatchSyncDialog
  watch/        圆屏手表界面：WatchApp（主视图 / 列表 / 锁屏）、WatchForm、WatchPanels（设置 / 同步）、watch.css
  styles.css    设计系统与响应式布局（手机 / 桌面）
electron/       main.cjs（主进程、窗口、IPC）、preload.cjs（最小安全桥）
public/         PWA 清单、Service Worker 模板、图标、watch-flag.js（手机端默认空文件）
scripts/        render_icons.py（图标渲染）、package-win.mjs（Windows 打包）
android/        Capacitor 安卓工程（phone / wear 两个 flavor、WatchSyncPlugin、离线权限、签名）
design/         图标 SVG 源文件
```

## 安全设计说明

- **算法正确性**：SHA-1 / SHA-256 / SHA-512、HMAC、Base32、HOTP / TOTP 均为纯 TypeScript 实现，结果与 `node:crypto` 及 RFC 6238 标准向量逐项比对（见 `src/lib/totp.test.ts`）。
- **本地加密**：开启主密码时，使用 WebCrypto 的 PBKDF2-SHA256（310,000 次迭代、随机 16 字节盐）派生 256 位密钥，AES-256-GCM 加密，附加认证数据 `miling-vault-v1`，每次写入使用新的 12 字节 IV。存储中不存在明文密钥。
- **备份加密**：导出时使用独立密码单独派生密钥加密，备份文件不包含主密码或主密码派生信息。
- **手机 → 手表同步**：AES-256-GCM + PBKDF2-SHA256（120,000 次，8 位配对码），附加认证数据 `miling-watch-sync-v1`；原生 `WatchSyncPlugin` 只搬运密文字符串（局域网 HTTP + UDP 发现），无法接触明文令牌，也不接入 Google Play 服务。
- **离线**：Windows 端设置 `contextIsolation`、`sandbox`、禁用 Node 集成，拒绝所有新窗口与外部导航，并拒绝网页权限申请；手机 / 手表 Android 端 Manifest 仅声明局域网同步所需的 `INTERNET`、`ACCESS_NETWORK_STATE`、`ACCESS_WIFI_STATE`，且关闭系统备份（`allowBackup=false`），允许明文 HTTP 仅用于局域网同步；Web 端 Content-Security-Policy 仅允许加载自身资源。应用不连接任何互联网服务，也没有 Google Play 服务依赖。
- **剪贴板**：复制验证码后 30 秒自动清空（仅当剪贴板内容仍为该验证码时）；解锁状态下用到的剪贴板读取仅用于比对。
- **自动锁定**：在 Windows 与 Web 端，无操作达到设定时间或页面隐藏超过设定时间会自动上锁并清空内存中的令牌；手表端依赖系统锁屏与手腕检测。

## 已知限制

- 本仓库在 Linux 环境中完成构建与测试：Windows 产物使用与已在本机验证通过的 Electron 主进程 / 预加载脚本 / 前端资源打包，并校验了 PE 版本信息与图标资源，但**未在真实 Windows 系统上启动验证**；Android 手机版与 Wear OS 版 APK 已通过签名校验与清单检查，手表界面已在 192 / 240 / 320 / 454 视口下用真实 Chromium 渲染并做圆形裁切检查、交互流程全部通过，但**未在真实手表或 Wear 模拟器上运行验证**；手机 ↔ 手表的局域网同步（HTTP 接收服务、UDP 发现、加密载荷）已编译进两个 APK，但**无法在当前环境用两台真实设备验证局域网传输**，首次使用请保持手表同步页开启并按界面提示操作（失败时界面会给出明确提示，不会破坏已有令牌）。
- Windows 可执行文件未做代码签名，首次运行可能被 SmartScreen 拦截；APK 使用项目内自签名证书（发布密钥与口令不纳入仓库，构建正式签名版需自行准备 `android/keystore/miling-release.jks` 与 `android/keystore.properties`），手机版与手表版共用同一签名，适合个人侧载，不适合上架应用商店。
- 手表版不提供主密码与备份文件导入导出，令牌在本机未加密保存（见"手表端的安全边界"）；手机版与 Windows 版的加密能力不受影响。
- 主密码保护依赖 WebCrypto：若浏览器处于非安全上下文（既非 HTTPS 也非 localhost），将无法启用主密码，此时仍可使用不加密模式；Windows 与 Android 端不受此限制。
- 不包含 HOTP 计数器令牌（导入时会跳过并提示）；不支持云同步（设计如此）。
- 图标中的品牌首字母色块为自动生成，仅用于区分不同发行方，不代表任何官方授权。

## 许可

MIT
