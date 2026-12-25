package dev.gospeak.mobile;

import android.util.Log;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/** /ws 与 /wsworker 的 WebSocket 握手转发与双向隧道。 */
final class WebSocketForwarder {

    private static final String TAG = "GOSpeakProxy";
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 50_000;
    private static final int BUFFER_SIZE = 8192;

    private final String baseUrl;

    WebSocketForwarder(String baseUrl) {
        this.baseUrl = baseUrl;
    }

    void forward(ProxyRequest request, InputStream clientInput, OutputStream clientOutput, Socket client) {
        URI base = ProxyHttpParser.parseBase(baseUrl);
        URI upstream;
        String path;

        boolean worker = proxyrules.Proxyrules.isWorkerPathOrChild(request.path);
        if (worker) {
            if (base == null) {
                ProxyResponses.sendJsonError(clientOutput, 503, 5001, "server not configured");
                return;
            }
            String target = queryValue(request.query, "target");
            if (target == null) {
                ProxyResponses.sendSimple(clientOutput, 400, "text/plain; charset=utf-8", "missing target".getBytes(StandardCharsets.UTF_8));
                return;
            }
            try {
                upstream = URI.create(target);
            } catch (IllegalArgumentException error) {
                ProxyResponses.sendSimple(clientOutput, 400, "text/plain; charset=utf-8", "invalid target".getBytes(StandardCharsets.UTF_8));
                return;
            }
            String targetScheme = upstream.getScheme() == null ? "" : upstream.getScheme().toLowerCase(Locale.ROOT);
            if (!("ws".equals(targetScheme) || "wss".equals(targetScheme)
                || "http".equals(targetScheme) || "https".equals(targetScheme))) {
                ProxyResponses.sendSimple(clientOutput, 400, "text/plain; charset=utf-8", "unsupported target scheme".getBytes(StandardCharsets.UTF_8));
                return;
            }
            // Fail closed: /wsworker 只能到达与已配置后端同 host:port 的目标。
            // 判定规则唯一实现在 app/shared/proxyrules（与桌面端同源），容许列表为空，
            // 因此这里的行为与桌面的"仅 baseURL 通道"一致。
            if (!proxyrules.Proxyrules.isTrustedWorker(upstream.toString(), base.toString(), "")) {
                ProxyResponses.sendSimple(clientOutput, 403, "text/plain; charset=utf-8", "target host not allowed".getBytes(StandardCharsets.UTF_8));
                return;
            }
            path = workerPath(upstream, request.query);
        } else {
            if (base == null) {
                ProxyResponses.sendJsonError(clientOutput, 503, 5001, "server not configured");
                return;
            }
            upstream = base;
            path = request.path + (request.query == null ? "" : "?" + request.query);
        }

        String scheme = upstream.getScheme().toLowerCase(Locale.ROOT);
        boolean secure = "wss".equals(scheme) || "https".equals(scheme);
        int port = upstream.getPort();
        if (port < 0) {
            port = secure ? 443 : 80;
        }
        String host = upstream.getHost();

        StringBuilder handshake = new StringBuilder();
        handshake.append("GET ").append(path).append(" HTTP/1.1\r\n");
        handshake.append("Host: ").append(host).append(':').append(port).append("\r\n");
        for (Map.Entry<String, List<String>> header : request.headers.entrySet()) {
            String name = header.getKey();
            if (ProxyHttpParser.SKIP_REQUEST_HEADERS.contains(name)) {
                continue;
            }
            for (String value : header.getValue()) {
                handshake.append(ProxyResponses.displayName(name)).append(": ").append(value).append("\r\n");
            }
        }
        handshake.append("\r\n");

        Socket remote = null;
        try {
            if (secure) {
                SSLSocketFactory factory = (SSLSocketFactory) SSLSocketFactory.getDefault();
                SSLSocket ssl = (SSLSocket) factory.createSocket();
                ssl.connect(new InetSocketAddress(host, port), CONNECT_TIMEOUT_MS);
                SSLParameters parameters = ssl.getSSLParameters();
                parameters.setEndpointIdentificationAlgorithm("HTTPS");
                ssl.setSSLParameters(parameters);
                ssl.startHandshake();
                remote = ssl;
            } else {
                Socket plain = new Socket();
                plain.connect(new InetSocketAddress(host, port), CONNECT_TIMEOUT_MS);
                remote = plain;
            }
            remote.setTcpNoDelay(true);
            remote.setSoTimeout(READ_TIMEOUT_MS);

            // 包一层 BufferedInputStream：握手头按块读取而不是逐字节 read() 系统调用，
    // wrapper 缓冲里多读到的隧道字节会在后续 tunnelThread 读取时原样吐出。
            InputStream remoteInput = new BufferedInputStream(remote.getInputStream(), BUFFER_SIZE);
            OutputStream remoteOutput = remote.getOutputStream();
            remoteOutput.write(handshake.toString().getBytes(StandardCharsets.ISO_8859_1));
            remoteOutput.flush();

            byte[] headerBytes = readHeaderBlock(remoteInput);
            int marker = indexOf(headerBytes, "\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
            if (marker < 0) {
                ProxyResponses.sendSimple(clientOutput, 502, "text/plain; charset=utf-8", "bad gateway".getBytes(StandardCharsets.UTF_8));
                return;
            }
            String head = new String(headerBytes, 0, marker + 2, StandardCharsets.ISO_8859_1);
            String[] lines = head.split("\r\n");
            int status = 502;
            List<String> responseHeaders = new ArrayList<>();
            for (int i = 0; i < lines.length; i++) {
                if (i == 0) {
                    String[] statusParts = lines[i].split(" ", 3);
                    if (statusParts.length >= 2) {
                        try {
                            status = Integer.parseInt(statusParts[1]);
                        } catch (NumberFormatException ignored) {
                            status = 502;
                        }
                    }
                    continue;
                }
                int colon = lines[i].indexOf(':');
                if (colon <= 0) {
                    continue;
                }
                String name = lines[i].substring(0, colon);
                String lower = name.toLowerCase(Locale.ROOT);
                String value = lines[i].substring(colon + 1).trim();
                if (ProxyResponses.SKIP_RESPONSE_HEADERS.contains(lower)
                    && !(status == 101 && "connection".equals(lower))) {
                    continue;
                }
                if ("set-cookie".equals(lower)) {
                    value = proxyrules.Proxyrules.rewriteSetCookie(value);
                }
                responseHeaders.add(name + ": " + value);
            }
            String origin = request.header("origin");
            if (origin != null) {
                responseHeaders.add("Origin: " + origin);
            }
            ProxyResponses.sendHandshake(clientOutput, status, responseHeaders, marker + 4 < headerBytes.length
                ? Arrays.copyOfRange(headerBytes, marker + 4, headerBytes.length) : new byte[0]);

            if (status != 101) {
                return;
            }

            remote.setSoTimeout(0);
            final AtomicBoolean closed = new AtomicBoolean(false);
            Thread toRemote = tunnelThread(clientInput, remoteOutput, closed, client, remote);
            Thread toClient = tunnelThread(remoteInput, clientOutput, closed, remote, client);
            toRemote.start();
            toClient.start();
            try {
                // 隧道线程一直跑到任一端关闭（finally 里 closeBoth 互相解锁）；
                // 原先 join(5_000) 超时后就直接 closeBoth，会把所有 WebSocket 在 ~10 秒后掐断。
                toRemote.join();
                toClient.join();
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
            } finally {
                ProxySockets.closeBoth(closed, client, remote);
            }
        } catch (IOException error) {
            Log.w(TAG, "websocket error: " + error.getMessage());
        } finally {
            ProxySockets.closeQuietly(remote);
        }
    }

    private static Thread tunnelThread(final InputStream from, final OutputStream to,
                                       final AtomicBoolean closed, final Socket first, final Socket second) {
        Thread thread = new Thread(new Runnable() {
            @Override
            public void run() {
                byte[] buffer = new byte[BUFFER_SIZE];
                try {
                    int read;
                    while (!closed.get() && (read = from.read(buffer)) != -1) {
                        to.write(buffer, 0, read);
                        to.flush();
                    }
                } catch (IOException ignored) {
                    // either peer closed; the tunnel is done
                } finally {
                    ProxySockets.closeBoth(closed, first, second);
                }
            }
        });
        thread.setDaemon(true);
        return thread;
    }

    private static final int MAX_HANDSHAKE_HEADER_BYTES = 64 * 1024;

    private static byte[] readHeaderBlock(InputStream input) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(2048);
        byte[] marker = "\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1);
        byte[] chunk = new byte[BUFFER_SIZE];
        int matched = 0;
        int read;
        while ((read = input.read(chunk)) != -1) {
            for (int i = 0; i < read; i++) {
                byte value = chunk[i];
                buffer.write(value);
                if (value == marker[matched]) {
                    matched++;
                    if (matched == marker.length) {
                        return buffer.toByteArray();
                    }
                } else {
                    matched = value == marker[0] ? 1 : 0;
                }
                if (buffer.size() > MAX_HANDSHAKE_HEADER_BYTES) {
                    throw new IOException("websocket headers too large");
                }
            }
        }
        return buffer.toByteArray();
    }

    private static int indexOf(byte[] source, byte[] needle) {
        outer:
        for (int i = 0; i <= source.length - needle.length; i++) {
            for (int j = 0; j < needle.length; j++) {
                if (source[i + j] != needle[j]) {
                    continue outer;
                }
            }
            return i;
        }
        return -1;
    }

    private static String queryValue(String query, String wanted) {
        if (query == null) {
            return null;
        }
        for (String pair : query.split("&")) {
            int equals = pair.indexOf('=');
            String name = equals < 0 ? pair : pair.substring(0, equals);
            if (wanted.equals(ProxyHttpParser.percentDecode(name))) {
                return equals < 0 ? "" : ProxyHttpParser.percentDecode(pair.substring(equals + 1));
            }
        }
        return null;
    }

    private static String workerPath(URI upstream, String inboundQuery) {
        StringBuilder query = new StringBuilder();
        if (inboundQuery != null) {
            for (String pair : inboundQuery.split("&")) {
                if (pair.isEmpty()) {
                    continue;
                }
                int equals = pair.indexOf('=');
                String name = equals < 0 ? pair : pair.substring(0, equals);
                if ("target".equalsIgnoreCase(ProxyHttpParser.percentDecode(name))) {
                    continue;
                }
                if (query.length() > 0) {
                    query.append('&');
                }
                query.append(pair);
            }
        }
        String own = upstream.getRawQuery();
        if (own != null && !own.isEmpty()) {
            if (query.length() > 0) {
                query.append('&');
            }
            query.append(own);
        }
        return "/ws" + (query.length() > 0 ? "?" + query : "");
    }
}
