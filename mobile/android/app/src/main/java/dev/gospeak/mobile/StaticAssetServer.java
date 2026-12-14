package dev.gospeak.mobile;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;

/** 托管内嵌 "public" 静态资源：路径消毒、MIME 与缓存策略。 */
final class StaticAssetServer {

    private static final int BUFFER_SIZE = 8192;

    private StaticAssetServer() {
    }

    static void handle(Context appContext, ProxyRequest request, OutputStream output) throws IOException {
        if (appContext == null) {
            ProxyResponses.sendSimple(output, 500, "text/plain; charset=utf-8", "not initialized".getBytes(StandardCharsets.UTF_8));
            return;
        }
        String path = request.path;
        boolean root = "/".equals(path);
        int slash = path.lastIndexOf('/');
        boolean withExtension = !root && path.lastIndexOf('.') > slash;

        if (!root && withExtension) {
            String asset = sanitize(path);
            byte[] body = asset == null ? null : readAsset(appContext, asset);
            if (body == null) {
                ProxyResponses.sendSimple(output, 404, "text/plain; charset=utf-8", "Not Found".getBytes(StandardCharsets.UTF_8));
                return;
            }
            sendAsset(output, asset, body, request.method);
            return;
        }

        String asset = root ? "/index.html" : sanitize(path);
        byte[] body = asset == null ? null : readAsset(appContext, asset);
        if (body == null) {
            asset = "/index.html";
            body = readAsset(appContext, asset);
        }
        if (body == null) {
            ProxyResponses.sendSimple(output, 404, "text/plain; charset=utf-8", "frontend not built".getBytes(StandardCharsets.UTF_8));
            return;
        }
        sendAsset(output, asset, body, request.method);
    }

    private static String sanitize(String path) {
        if (path == null || path.isEmpty() || path.indexOf('\\') >= 0 || path.indexOf('\0') >= 0) {
            return null;
        }
        Deque<String> segments = new ArrayDeque<>();
        for (String part : path.split("/")) {
            if (part.isEmpty() || ".".equals(part)) {
                continue;
            }
            if ("..".equals(part)) {
                return null;
            }
            segments.addLast(part);
        }
        if (segments.isEmpty()) {
            return null;
        }
        return "/" + String.join("/", segments);
    }

    private static byte[] readAsset(Context appContext, String asset) {
        try (InputStream stream = appContext.getAssets().open("public" + asset)) {
            return readAll(stream);
        } catch (IOException error) {
            return null;
        }
    }

    private static byte[] readAll(InputStream input) throws IOException {
        if (input == null) {
            return new byte[0];
        }
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[BUFFER_SIZE];
        int read;
        while ((read = input.read(chunk)) != -1) {
            buffer.write(chunk, 0, read);
        }
        return buffer.toByteArray();
    }

    private static String mime(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json") || lower.endsWith(".map")) return "application/json; charset=utf-8";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    private static void sendAsset(OutputStream output, String asset, byte[] body, String method) throws IOException {
        List<String> headers = new ArrayList<>();
        headers.add("Content-Type: " + mime(asset));
        headers.add("X-Content-Type-Options: nosniff");
        headers.add("Cache-Control: " + cacheControl(asset));
        ProxyResponses.send(output, 200, headers, "HEAD".equals(method) ? new byte[0] : body);
    }

    private static String cacheControl(String asset) {
        if (asset.endsWith("/index.html")) {
            return "no-cache";
        }
        if (asset.startsWith("/assets/") || asset.startsWith("/chunks/") || asset.startsWith("/entries/")) {
            return "public, max-age=31536000, immutable";
        }
        return "public, max-age=3600";
    }
}
