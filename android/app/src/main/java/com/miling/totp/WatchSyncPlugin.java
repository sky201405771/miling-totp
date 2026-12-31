package com.miling.totp;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * 密令 · 手机与手表之间的局域网加密同步通道（同一 Wi-Fi，无 Google Play 服务依赖）。
 *
 * 手表端：开启一个只在本机 Wi-Fi 上监听的 HTTP 服务（以及 UDP 发现应答）。
 * 手机端：在局域网内广播发现手表，或由用户手动填写手表地址，然后把「已经用配对码加密好的」
 * 载荷 HTTP POST 给手表。本插件只搬运密文字符串，明文令牌永远不会经过原生层。
 */
@CapacitorPlugin(name = "WatchSync")
public class WatchSyncPlugin extends Plugin {

    private static final int DEFAULT_HTTP_PORT = 47820;
    private static final int PORT_RETRY = 10;
    private static final int DISCOVERY_PORT = 47821;
    private static final int MAX_PAYLOAD_CHARS = 200_000;
    private static final int MAX_BODY_BYTES = 400_000;
    private static final String DISCOVERY_PROBE = "MILING_WATCH_DISCOVER_V1";
    private static final String DISCOVERY_REPLY = "MILING_WATCH_HERE_V1";
    private static final String PROTOCOL_VERSION = "1";

    private static final String MSG_NO_NETWORK = "未检测到可用网络，请先连接与手表相同的 Wi-Fi";
    private static final String MSG_TIMEOUT = "连接手表超时：请确认手机与手表连接同一 Wi-Fi，且手表停留在「从手机同步」页面";
    private static final String MSG_CONNECT_FAILED = "无法连接手表：请确认两台设备连接同一 Wi-Fi，且手表停留在「从手机同步」页面";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newCachedThreadPool();
    private final Object inboxLock = new Object();

    private volatile ServerSocket serverSocket;
    private volatile DatagramSocket discoverySocket;
    private volatile int httpPort = DEFAULT_HTTP_PORT;
    private volatile String pendingPayload;
    private volatile String pendingFrom = "";
    private volatile long pendingUpdatedAt;

    private void resolveOnMain(PluginCall call, JSObject result) {
        mainHandler.post(() -> call.resolve(result));
    }

    private void rejectOnMain(PluginCall call, String message) {
        mainHandler.post(() -> call.reject(message));
    }

    private boolean hasNetwork() {
        Context context = getContext();
        if (context == null) return false;
        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network network = cm.getActiveNetwork();
        return network != null;
    }

    /** 当前设备在局域网中的 IPv4 地址（通常只有 Wi-Fi 那个）。 */
    private List<String> localAddresses() {
        List<String> result = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface nif = interfaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                String name = nif.getName();
                if (name != null && (name.startsWith("rmnet") || name.startsWith("tun") || name.startsWith("ppp"))) {
                    continue;
                }
                for (InetAddress address : Collections.list(nif.getInetAddresses())) {
                    if (address instanceof Inet4Address && !address.isLoopbackAddress() && address.isSiteLocalAddress()) {
                        String host = address.getHostAddress();
                        if (host != null && !result.contains(host)) result.add(host);
                    }
                }
            }
        } catch (Exception ignored) {
            // 无网络或权限受限时返回空列表，由界面提示用户先连接 Wi-Fi
        }
        return result;
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", hasNetwork());
        call.resolve(result);
    }

    /* ----------------------------- 手表端：接收服务 ----------------------------- */

    private void stopServerInternal() {
        ServerSocket server = serverSocket;
        serverSocket = null;
        if (server != null) {
            try {
                server.close();
            } catch (IOException ignored) {
                // 关闭失败无需处理
            }
        }
        DatagramSocket discovery = discoverySocket;
        discoverySocket = null;
        if (discovery != null) discovery.close();
    }

    private void startDiscoveryResponder() {
        try {
            DatagramSocket socket = new DatagramSocket(null);
            socket.setReuseAddress(true);
            socket.setBroadcast(true);
            socket.bind(new InetSocketAddress(DISCOVERY_PORT));
            discoverySocket = socket;
            Thread thread = new Thread(() -> {
                byte[] buffer = new byte[128];
                while (!socket.isClosed()) {
                    try {
                        DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                        socket.receive(packet);
                        String message = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8).trim();
                        if (!message.startsWith(DISCOVERY_PROBE)) continue;
                        byte[] reply = (DISCOVERY_REPLY + " " + httpPort).getBytes(StandardCharsets.UTF_8);
                        socket.send(new DatagramPacket(reply, reply.length, packet.getAddress(), packet.getPort()));
                    } catch (IOException error) {
                        if (socket.isClosed()) break;
                    } catch (Exception ignored) {
                        // 单次坏包忽略，继续监听
                    }
                }
            }, "miling-sync-discovery");
            thread.setDaemon(true);
            thread.start();
        } catch (Exception ignored) {
            // 无法监听 UDP 发现端口时仍可通过手动填写地址同步
        }
    }

    private void startServerInternal() throws IOException {
        stopServerInternal();
        ServerSocket bound = null;
        int chosenPort = -1;
        for (int port = DEFAULT_HTTP_PORT; port < DEFAULT_HTTP_PORT + PORT_RETRY; port++) {
            try {
                ServerSocket candidate = new ServerSocket();
                candidate.setReuseAddress(true);
                candidate.bind(new InetSocketAddress("0.0.0.0", port));
                bound = candidate;
                chosenPort = port;
                break;
            } catch (IOException ignored) {
                // 端口被占用，尝试下一个
            }
        }
        if (bound == null) throw new IOException("no free port");
        final ServerSocket listener = bound;
        serverSocket = listener;
        httpPort = chosenPort;
        Thread thread = new Thread(() -> {
            while (!listener.isClosed()) {
                try {
                    Socket client = listener.accept();
                    io.execute(() -> handleClient(client));
                } catch (IOException error) {
                    if (listener.isClosed()) break;
                } catch (Exception ignored) {
                    // accept 异常后继续监听
                }
            }
        }, "miling-sync-http");
        thread.setDaemon(true);
        thread.start();
        startDiscoveryResponder();
    }

    @PluginMethod
    public void startServer(PluginCall call) {
        io.execute(() -> {
            try {
                startServerInternal();
                JSObject result = new JSObject();
                result.put("port", httpPort);
                JSArray addresses = new JSArray();
                for (String address : localAddresses()) addresses.put(address);
                result.put("addresses", addresses);
                resolveOnMain(call, result);
            } catch (Exception error) {
                rejectOnMain(call, "无法启动本地同步服务：请确认手表已连接 Wi-Fi 后重试");
            }
        });
    }

    @PluginMethod
    public void stopServer(PluginCall call) {
        io.execute(() -> {
            stopServerInternal();
            JSObject result = new JSObject();
            result.put("ok", true);
            resolveOnMain(call, result);
        });
    }

    @PluginMethod
    public void pollInbox(PluginCall call) {
        String payload;
        String from;
        long updatedAt;
        synchronized (inboxLock) {
            payload = pendingPayload;
            from = pendingFrom;
            updatedAt = pendingUpdatedAt;
            pendingPayload = null;
            pendingFrom = "";
            pendingUpdatedAt = 0;
        }
        JSObject result = new JSObject();
        result.put("payload", payload);
        result.put("from", from == null ? "" : from);
        result.put("updatedAt", updatedAt);
        call.resolve(result);
    }

    private void handleClient(Socket client) {
        try (Socket socket = client) {
            socket.setSoTimeout(8000);
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream();
            byte[] headBytes = readHeaderBlock(in);
            if (headBytes.length == 0) return;
            String head = new String(headBytes, StandardCharsets.ISO_8859_1);
            String[] lines = head.split("\r\n");
            if (lines.length == 0) return;
            String[] requestLine = lines[0].split(" ");
            if (requestLine.length < 2) {
                respond(out, 400, "Bad Request", "{\"ok\":false}");
                return;
            }
            String method = requestLine[0];
            String path = requestLine[1];
            int contentLength = 0;
            for (int i = 1; i < lines.length; i++) {
                String line = lines[i];
                int colon = line.indexOf(':');
                if (colon <= 0) continue;
                String key = line.substring(0, colon).trim().toLowerCase();
                if ("content-length".equals(key)) {
                    try {
                        contentLength = Integer.parseInt(line.substring(colon + 1).trim());
                    } catch (NumberFormatException ignored) {
                        contentLength = -1;
                    }
                }
            }
            if (contentLength < 0 || contentLength > MAX_BODY_BYTES) {
                respond(out, 413, "Payload Too Large", "{\"ok\":false}");
                return;
            }
            if ("GET".equals(method)) {
                if ("/ping".equals(path)) {
                    respond(out, 200, "OK", "{\"ok\":true,\"app\":\"miling\",\"protocol\":" + PROTOCOL_VERSION + "}");
                } else {
                    respond(out, 404, "Not Found", "{\"ok\":false}");
                }
                return;
            }
            if (!"POST".equals(method)) {
                respond(out, 405, "Method Not Allowed", "{\"ok\":false}");
                return;
            }
            if (!"/sync".equals(path)) {
                respond(out, 404, "Not Found", "{\"ok\":false}");
                return;
            }
            byte[] body = readFully(in, contentLength);
            String payloadText;
            long updatedAt;
            try {
                JSONObject json = new JSONObject(new String(body, StandardCharsets.UTF_8));
                payloadText = json.optString("payload", null);
                updatedAt = json.optLong("updatedAt", 0);
            } catch (Exception error) {
                respond(out, 400, "Bad Request", "{\"ok\":false}");
                return;
            }
            if (payloadText == null || payloadText.isEmpty() || payloadText.length() > MAX_PAYLOAD_CHARS) {
                respond(out, 400, "Bad Request", "{\"ok\":false}");
                return;
            }
            synchronized (inboxLock) {
                pendingPayload = payloadText;
                pendingFrom = socket.getInetAddress() == null ? "" : socket.getInetAddress().getHostAddress();
                pendingUpdatedAt = updatedAt > 0 ? updatedAt : System.currentTimeMillis();
            }
            respond(out, 200, "OK", "{\"ok\":true}");
        } catch (Exception ignored) {
            // 连接中断或超时：忽略本次请求
        }
    }

    private static byte[] readHeaderBlock(InputStream in) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        int state = 0;
        while (buffer.size() < 16384) {
            int b = in.read();
            if (b == -1) break;
            buffer.write(b);
            if ((state == 0 || state == 2) && b == '\r') {
                state++;
            } else if ((state == 1 || state == 3) && b == '\n') {
                state++;
                if (state == 4) break;
            } else {
                state = b == '\r' ? 1 : 0;
            }
        }
        return buffer.toByteArray();
    }

    private static byte[] readFully(InputStream in, int length) throws IOException {
        byte[] data = new byte[length];
        int read = 0;
        while (read < length) {
            int n = in.read(data, read, length - read);
            if (n == -1) break;
            read += n;
        }
        if (read != length) throw new IOException("unexpected eof");
        return data;
    }

    private static void respond(OutputStream out, int code, String reason, String json) throws IOException {
        byte[] body = json.getBytes(StandardCharsets.UTF_8);
        String head =
            "HTTP/1.1 " +
            code +
            " " +
            reason +
            "\r\n" +
            "Content-Type: application/json; charset=utf-8\r\n" +
            "Content-Length: " +
            body.length +
            "\r\n" +
            "Cache-Control: no-store\r\n" +
            "Connection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    /* ----------------------------- 手机端：发现与发送 ----------------------------- */

    @PluginMethod
    public void discover(PluginCall call) {
        io.execute(() -> {
            Set<String> seen = new HashSet<>();
            Set<String> ownAddresses = new HashSet<>(localAddresses());
            JSArray devices = new JSArray();
            DatagramSocket socket = null;
            try {
                socket = new DatagramSocket();
                socket.setBroadcast(true);
                byte[] probe = DISCOVERY_PROBE.getBytes(StandardCharsets.UTF_8);
                Set<InetAddress> targets = new LinkedHashSet<>();
                targets.add(InetAddress.getByName("255.255.255.255"));
                Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
                while (interfaces != null && interfaces.hasMoreElements()) {
                    NetworkInterface nif = interfaces.nextElement();
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                        InetAddress broadcast = ia.getBroadcast();
                        if (broadcast != null) targets.add(broadcast);
                    }
                }
                for (InetAddress target : targets) {
                    try {
                        socket.send(new DatagramPacket(probe, probe.length, target, DISCOVERY_PORT));
                    } catch (IOException ignored) {
                        // 某个网卡发送失败不影响其他网卡
                    }
                }
                socket.setSoTimeout(250);
                long deadline = System.currentTimeMillis() + 1600;
                byte[] buffer = new byte[256];
                while (System.currentTimeMillis() < deadline) {
                    try {
                        DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                        socket.receive(packet);
                        String message = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8).trim();
                        if (!message.startsWith(DISCOVERY_REPLY)) continue;
                        String[] parts = message.split("\\s+");
                        int port = DEFAULT_HTTP_PORT;
                        if (parts.length > 1) {
                            try {
                                port = Integer.parseInt(parts[1]);
                            } catch (NumberFormatException ignored) {
                                port = DEFAULT_HTTP_PORT;
                            }
                        }
                        if (port <= 0 || port > 65535) continue;
                        InetAddress source = packet.getAddress();
                        if (source == null) continue;
                        String host = source.getHostAddress();
                        if (host == null || host.startsWith("127.") || ownAddresses.contains(host)) continue;
                        String key = host + ":" + port;
                        if (seen.add(key)) {
                            JSObject device = new JSObject();
                            device.put("host", host);
                            device.put("port", port);
                            devices.put(device);
                        }
                    } catch (SocketTimeoutException timeout) {
                        // 继续等待直到超时窗口结束
                    }
                }
            } catch (Exception ignored) {
                // 发现失败返回空列表，界面提供手动输入
            } finally {
                if (socket != null) socket.close();
            }
            JSObject result = new JSObject();
            result.put("devices", devices);
            resolveOnMain(call, result);
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        final String host = call.getString("host");
        final Integer portValue = call.getInt("port");
        final String payload = call.getString("payload");
        if (host == null || host.trim().isEmpty() || portValue == null || portValue <= 0 || portValue > 65535) {
            call.reject("手表地址不正确");
            return;
        }
        if (payload == null || payload.isEmpty()) {
            call.reject("同步数据为空");
            return;
        }
        if (payload.length() > MAX_PAYLOAD_CHARS) {
            call.reject("同步数据过大");
            return;
        }
        if (!hasNetwork()) {
            call.reject(MSG_NO_NETWORK);
            return;
        }
        final int port = portValue;
        io.execute(() -> {
            HttpURLConnection connection = null;
            try {
                URL url = new URL("http://" + host.trim() + ":" + port + "/sync");
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(4000);
                connection.setReadTimeout(8000);
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("Connection", "close");
                JSONObject body = new JSONObject();
                body.put("payload", payload);
                body.put("updatedAt", System.currentTimeMillis());
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(bytes);
                }
                int code = connection.getResponseCode();
                if (code == 200) {
                    JSObject result = new JSObject();
                    result.put("ok", true);
                    resolveOnMain(call, result);
                } else {
                    rejectOnMain(call, "手表拒绝了同步数据（HTTP " + code + "），请确认手表停留在「从手机同步」页面");
                }
            } catch (SocketTimeoutException error) {
                rejectOnMain(call, MSG_TIMEOUT);
            } catch (ConnectException | UnknownHostException error) {
                rejectOnMain(call, MSG_CONNECT_FAILED);
            } catch (Exception error) {
                rejectOnMain(call, MSG_CONNECT_FAILED);
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        stopServerInternal();
        super.handleOnDestroy();
    }
}
