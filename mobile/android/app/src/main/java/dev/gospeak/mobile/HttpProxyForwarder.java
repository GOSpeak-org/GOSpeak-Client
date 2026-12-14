package dev.gospeak.mobile;

import android.util.Log;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** 把同源页面发往 /api/v1、/uploads、/livekit 等前缀的 HTTP 请求转发到配置的后端。 */
final class HttpProxyForwarder {

    private static final String TAG = "GOSpeakProxy";
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 50_000;
    private static final int MAX_BODY = 32 * 1024 * 1024;

    private final String baseUrl;
    private final int localPort;

    HttpProxyForwarder(String baseUrl, int localPort) {
        this.baseUrl = baseUrl;
        this.localPort = localPort;
    }

    void forward(ProxyRequest request, OutputStream output) {
        URI base = ProxyHttpParser.parseBase(baseUrl);
        if (base == null) {
            ProxyResponses.sendJsonError(output, 503, 5001, "server not configured");
            return;
        }

        String path = request.path;
        String basePath = base.getRawPath();
        if (basePath != null && !basePath.isEmpty() && !"/".equals(basePath)) {
            path = (basePath.endsWith("/") ? basePath.substring(0, basePath.length() - 1) : basePath) + path;
        }
        if (request.query != null) {
            path = path + "?" + request.query;
        }

        String scheme = base.getScheme().toLowerCase(Locale.ROOT);
        int port = base.getPort();
        if (port < 0) {
            port = "https".equals(scheme) ? 443 : 80;
        }
        HttpURLConnection connection = null;
        try {
            URL url = new URL(scheme, base.getHost(), port, path);
            connection = (HttpURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            connection.setRequestMethod(request.method);
            connection.setDoInput(true);

            boolean hasBody = request.body.length > 0;
            connection.setDoOutput(hasBody);
            if (hasBody) {
                connection.setFixedLengthStreamingMode(request.body.length);
            }
            for (Map.Entry<String, List<String>> header : request.headers.entrySet()) {
                String name = header.getKey();
                if (ProxyHttpParser.SKIP_REQUEST_HEADERS.contains(name)) {
                    continue;
                }
                for (String value : header.getValue()) {
                    connection.addRequestProperty(name, value);
                }
            }
            String cookie = request.header("cookie");
            if (cookie != null) {
                connection.setRequestProperty("Cookie", cookie);
            }
            // 与桌面端回环反代一致：告诉后端页面实际来源是本地代理地址，
            // 让 serverUrl 推导为同源的 ws://localhost:<proxyPort>/livekit。
            connection.setRequestProperty("X-Forwarded-Host", "localhost:" + localPort);
            connection.setRequestProperty("X-Forwarded-Proto", "http");

            if (hasBody) {
                try (OutputStream upstream = connection.getOutputStream()) {
                    upstream.write(request.body);
                }
            }

            int status = connection.getResponseCode();
            InputStream stream = connection.getErrorStream();
            if (stream == null) {
                stream = connection.getInputStream();
            }
            boolean hasResponse = !"HEAD".equals(request.method)
                && status != HttpURLConnection.HTTP_NO_CONTENT
                && status != HttpURLConnection.HTTP_NOT_MODIFIED;
            byte[] body = new byte[0];
            if (hasResponse) {
                try {
                    body = ProxyResponses.readBodyLimited(stream, MAX_BODY);
                } catch (IOException tooLarge) {
                    // 上游响应体超过缓冲上限：整包读进 byte[] 就是一个可远程触发的
                    // OOM，而截断又是坏数据（半张图 / 半段 JSON 更难排查），所以直接
                    // 回 502 让页面按失败处理。
                    Log.w(TAG, "response body rejected: " + tooLarge.getMessage());
                    ProxyResponses.sendJsonError(output, 502, 6002, "backend response too large");
                    return;
                }
            }
            ProxyResponses.sendUpstreamResponse(output, status, connection.getHeaderFields(), request, body);
        } catch (IOException error) {
            Log.w(TAG, "proxy error: " + error.getMessage());
            ProxyResponses.sendJsonError(output, 502, 6002, "backend unreachable");
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }
}
