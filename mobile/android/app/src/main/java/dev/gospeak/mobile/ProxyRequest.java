package dev.gospeak.mobile;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 反代收到的 HTTP 请求行、头与请求体（解析结果，纯数据）。 */
final class ProxyRequest {
    String method;
    String path;
    String query;
    final Map<String, List<String>> headers = new LinkedHashMap<>();
    byte[] body = new byte[0];

    String header(String name) {
        List<String> values = headers.get(name);
        return values == null || values.isEmpty() ? null : values.get(0);
    }
}
