package dev.gospeak.mobile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** 上游响应头改写（Set-Cookie/Origin/Cache-Control）与 HTTP 响应写出。 */
final class ProxyResponses {

    private static final int BUFFER_SIZE = 8192;

    static final Set<String> SKIP_RESPONSE_HEADERS = new HashSet<>(Arrays.asList(
        "transfer-encoding", "content-length", "content-encoding", "connection", "keep-alive"
    ));

    private ProxyResponses() {
    }

    /**
     * 读取响应体，超过 limit 立刻失败。
     *
     * 不能用全量 readAll：后端（或它前面的一段被劫持的响应）可以返回任意大的
     * body，移动端把整包读进内存等于把 OOM 交给远端决定。
     */
    static byte[] readBodyLimited(InputStream input, int limit) throws IOException {
        if (input == null) {
            return new byte[0];
        }
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(Math.min(limit, BUFFER_SIZE * 8));
        byte[] chunk = new byte[BUFFER_SIZE];
        int read;
        while ((read = input.read(chunk)) != -1) {
            if (buffer.size() + read > limit) {
                throw new IOException("response body exceeds " + limit + " bytes");
            }
            buffer.write(chunk, 0, read);
        }
        return buffer.toByteArray();
    }

    static void sendUpstreamResponse(OutputStream output, int status,
                                     Map<String, List<String>> upstream,
                                     ProxyRequest request, byte[] body) throws IOException {
        List<String> headers = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        if (upstream != null) {
            for (Map.Entry<String, List<String>> header : upstream.entrySet()) {
                if (header.getKey() == null) {
                    continue;
                }
                String lower = header.getKey().toLowerCase(Locale.ROOT);
                if (SKIP_RESPONSE_HEADERS.contains(lower)) {
                    continue;
                }
                for (String value : header.getValue()) {
                    if ("set-cookie".equals(lower)) {
                        value = proxyrules.Proxyrules.rewriteSetCookie(value);
                    }
                    headers.add(header.getKey() + ": " + value);
                }
                seen.add(lower);
            }
        }
        String origin = request.header("origin");
        if (origin != null && !seen.contains("origin")) {
            headers.add("Origin: " + origin);
        }
        if (!seen.contains("cache-control")) {
            headers.add("Cache-Control: no-store");
        }
        send(output, status, headers, "HEAD".equals(request.method) ? new byte[0] : body);
    }

    static void sendHandshake(OutputStream output, int status, List<String> headers, byte[] leftover) {
        StringBuilder head = new StringBuilder();
        head.append("HTTP/1.1 ").append(status).append(' ').append(reason(status)).append("\r\n");
        for (String header : headers) {
            head.append(header).append("\r\n");
        }
        if (status != 101) {
            head.append("Content-Length: 0\r\n").append("Connection: close\r\n");
        }
        head.append("\r\n");
        try {
            output.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
            if (leftover.length > 0) {
                output.write(leftover);
            }
            output.flush();
        } catch (IOException ignored) {
            // client went away
        }
    }

    static void sendSimple(OutputStream output, int status, String contentType, byte[] body) {
        List<String> headers = new ArrayList<>();
        headers.add("Content-Type: " + contentType);
        headers.add("Cache-Control: no-store");
        try {
            send(output, status, headers, body);
        } catch (IOException ignored) {
            // client went away
        }
    }

    static void sendJsonError(OutputStream output, int status, int code, String message) {
        String json = "{\"code\":" + code + ",\"msg\":\"" + message + "\",\"data\":null}";
        List<String> headers = new ArrayList<>();
        headers.add("Content-Type: application/json; charset=utf-8");
        headers.add("Cache-Control: no-store");
        try {
            send(output, status, headers, json.getBytes(StandardCharsets.UTF_8));
        } catch (IOException ignored) {
            // client went away
        }
    }

    static void send(OutputStream output, int status, List<String> headers, byte[] body) throws IOException {
        StringBuilder head = new StringBuilder();
        head.append("HTTP/1.1 ").append(status).append(' ').append(reason(status)).append("\r\n");
        for (String header : headers) {
            head.append(header).append("\r\n");
        }
        head.append("Content-Length: ").append(body.length).append("\r\n");
        head.append("Connection: close\r\n");
        head.append("\r\n");
        output.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
        if (body.length > 0) {
            output.write(body);
        }
        output.flush();
    }

    static String displayName(String name) {
        StringBuilder result = new StringBuilder();
        boolean upper = true;
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            if (c == '-') {
                result.append(c);
                upper = true;
            } else {
                result.append(upper ? Character.toUpperCase(c) : c);
                upper = false;
            }
        }
        return result.toString();
    }

    static String reason(int status) {
        switch (status) {
            case 101: return "Switching Protocols";
            case 200: return "OK";
            case 201: return "Created";
            case 204: return "No Content";
            case 206: return "Partial Content";
            case 301: return "Moved Permanently";
            case 302: return "Found";
            case 304: return "Not Modified";
            case 307: return "Temporary Redirect";
            case 308: return "Permanent Redirect";
            case 400: return "Bad Request";
            case 401: return "Unauthorized";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 405: return "Method Not Allowed";
            case 409: return "Conflict";
            case 422: return "Unprocessable Entity";
            case 429: return "Too Many Requests";
            case 500: return "Internal Server Error";
            case 501: return "Not Implemented";
            case 502: return "Bad Gateway";
            case 503: return "Service Unavailable";
            case 504: return "Gateway Timeout";
            default: return "Status";
        }
    }
}
