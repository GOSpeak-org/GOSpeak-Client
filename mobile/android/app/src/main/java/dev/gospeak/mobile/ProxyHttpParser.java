package dev.gospeak.mobile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** 请求行/头部解析、方法白名单与反代目标地址校验。 */
final class ProxyHttpParser {

    private static final int BUFFER_SIZE = 8192;
    private static final int MAX_BODY = 32 * 1024 * 1024;
    // 单行（请求行 / 每个请求头）上限：没有上限时恶意客户端可以不带换行地
    // 持续发送，readLine 的 ByteArrayOutputStream 会无限增长。
    static final int MAX_LINE_BYTES = 8 * 1024;

    private static final Set<String> ALLOWED_METHODS = new HashSet<>(Arrays.asList(
        "GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"
    ));

    static final Set<String> SKIP_REQUEST_HEADERS = new HashSet<>(Arrays.asList(
        "host", "content-length", "transfer-encoding", "accept-encoding"
    ));

    private ProxyHttpParser() {
    }

    static boolean isAllowedMethod(String method) {
        return ALLOWED_METHODS.contains(method);
    }

    static ProxyRequest readRequest(InputStream input) throws IOException {
        String line = readLine(input);
        if (line == null || line.isEmpty()) {
            return null;
        }
        String[] parts = line.split(" ");
        if (parts.length < 2) {
            return null;
        }

        ProxyRequest request = new ProxyRequest();
        request.method = parts[0].toUpperCase(Locale.ROOT);
        String target = parts[1];
        int question = target.indexOf('?');
        if (question >= 0) {
            request.path = percentDecode(target.substring(0, question));
            request.query = target.substring(question + 1);
        } else {
            request.path = percentDecode(target);
        }
        if (request.path == null || request.path.isEmpty()) {
            request.path = "/";
        }

        while ((line = readLine(input)) != null && !line.isEmpty()) {
            int colon = line.indexOf(':');
            if (colon <= 0) {
                continue;
            }
            String name = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
            String value = line.substring(colon + 1).trim();
            List<String> values = request.headers.get(name);
            if (values == null) {
                values = new ArrayList<>();
                request.headers.put(name, values);
            }
            values.add(value);
        }

        String rawLength = request.header("content-length");
        if (rawLength != null) {
            long length;
            try {
                length = Long.parseLong(rawLength.trim());
            } catch (NumberFormatException error) {
                throw new IOException("invalid Content-Length");
            }
            if (length < 0 || length > MAX_BODY) {
                throw new IOException("invalid Content-Length");
            }
            request.body = new byte[(int) length];
            readFully(input, request.body);
        }
        return request;
    }

    private static String readLine(InputStream input) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(128);
        int value;
        while ((value = input.read()) != -1) {
            if (value == '\n') {
                break;
            }
            if (buffer.size() >= MAX_LINE_BYTES) {
                throw new IOException("request line or header too long");
            }
            buffer.write(value);
        }
        if (value == -1 && buffer.size() == 0) {
            return null;
        }
        byte[] bytes = buffer.toByteArray();
        int end = bytes.length;
        if (end > 0 && bytes[end - 1] == '\r') {
            end--;
        }
        return new String(bytes, 0, end, StandardCharsets.ISO_8859_1);
    }

    private static void readFully(InputStream input, byte[] target) throws IOException {
        int offset = 0;
        while (offset < target.length) {
            int read = input.read(target, offset, target.length - offset);
            if (read < 0) {
                throw new IOException("unexpected end of body");
            }
            offset += read;
        }
    }

    static String percentDecode(String value) {
        if (value.indexOf('%') < 0) {
            return value;
        }
        ByteArrayOutputStream buffer = new ByteArrayOutputStream(value.length());
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '%' && i + 2 < value.length()) {
                int high = Character.digit(value.charAt(i + 1), 16);
                int low = Character.digit(value.charAt(i + 2), 16);
                if (high >= 0 && low >= 0) {
                    buffer.write((high << 4) | low);
                    i += 2;
                    continue;
                }
            }
            if (c < 128) {
                buffer.write(c);
            } else {
                byte[] encoded = String.valueOf(c).getBytes(StandardCharsets.UTF_8);
                buffer.write(encoded, 0, encoded.length);
            }
        }
        return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
    }

    static boolean isWebSocket(ProxyRequest request) {
        String upgrade = request.header("upgrade");
        return upgrade != null && "websocket".equalsIgnoreCase(upgrade.trim());
    }

    static boolean isProxied(String path) {
        return proxyrules.Proxyrules.isProxyPathOrChild(path);
    }

    static URI parseBase(String base) {
        if (base == null || base.isEmpty()) {
            return null;
        }
        try {
            // 地址校验规则唯一实现在 app/shared/proxyrules，与桌面端同源。
            proxyrules.Proxyrules.validateBaseURL(base);
        } catch (Exception error) {
            return null;
        }
        try {
            URI uri = URI.create(base);
            return uri.getHost() == null ? null : uri;
        } catch (IllegalArgumentException error) {
            return null;
        }
    }
}
