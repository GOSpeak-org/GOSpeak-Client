/**
 * 容忍字符串化 JSON 的解析：非字符串（对象 / 数字 / undefined）原样返回，
 * 解析失败（普通文本）也原样返回。
 *
 * 合并自原来的 tryParse（入站 ACK 载荷）与 normalizePayload（出站 payload）：
 * 两处调用语义本来就是同一份实现。
 */
export function parseMaybeJson(payload: unknown): unknown {
	if (typeof payload !== "string") return payload;
	try {
		return JSON.parse(payload);
	} catch {
		return payload;
	}
}
