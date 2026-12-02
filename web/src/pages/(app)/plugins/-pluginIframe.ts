/**
 * 插件 iframe 通信与入口地址校验的纯函数（不参与 TanStack 路由生成，文件名 "-" 前缀即被忽略）。
 *
 * 为什么单独放在这里：插件 iframe 的 sandbox 刻意不含 allow-same-origin，插件文档运行在
 * 不透明源（opaque origin）中，浏览器把它的 origin 序列化为字符串 "null"，而不是宿主 origin。
 * 因此：
 *   - 收消息时不能要求 event.origin === location.origin，必须显式接受 "null"；
 *   - 发消息时 targetOrigin 只能传 "*"，否则浏览器会直接丢弃消息（通信全断）。
 * 安全性由另外两道校验保证：event.source 必须是我们自己的 iframe.contentWindow，
 * 且 event.data.type 必须在白名单内。
 */

/** 插件 iframe 的沙箱策略。不要加 allow-same-origin，否则插件可读宿主同源存储/凭据。 */
export const PLUGIN_IFRAME_SANDBOX = "allow-scripts allow-forms allow-popups";

/** 无 allow-same-origin 的沙箱文档在 MessageEvent.origin / postMessage 里的 origin 字符串。 */
export const SANDBOXED_IFRAME_ORIGIN = "null";

/**
 * 向插件 postMessage 时使用的 targetOrigin。
 * 不透明源无法匹配具体 origin，只能广播；接收方仍靠 source + 类型白名单把关。
 */
export const PLUGIN_POST_TARGET_ORIGIN = "*";

/** 宿主与插件之间允许的消息类型（双向白名单）。 */
export const PLUGIN_MESSAGE_TYPES = [
	"gospeak:ready",
	"gospeak:theme-request",
	"gospeak:browser-call",
	"gospeak:browser-refresh",
] as const;

const ALLOWED_MESSAGE_TYPES: ReadonlySet<string> = new Set(
	PLUGIN_MESSAGE_TYPES,
);

/** 只接受宿主 origin 或沙箱文档的 "null" origin。 */
export function isAllowedPluginOrigin(
	origin: string,
	hostOrigin: string,
): boolean {
	// "null"：sandbox（无 allow-same-origin）文档的不透明源，正常通信路径。
	// hostOrigin：兼容宿主将来放开 allow-same-origin 或改用无沙箱内嵌的场景。
	return origin === SANDBOXED_IFRAME_ORIGIN || origin === hostOrigin;
}

export type PluginMessageEvent = Pick<
	MessageEvent,
	"origin" | "source" | "data"
>;

/** 消息是否可信：来源窗口、origin 与类型三重校验。 */
export function isTrustedPluginMessage(
	event: PluginMessageEvent,
	iframe: HTMLIFrameElement | null,
	hostOrigin: string,
): boolean {
	if (!iframe || event.source !== iframe.contentWindow) return false;
	if (!isAllowedPluginOrigin(event.origin, hostOrigin)) return false;
	const data = event.data as { type?: unknown } | null;
	if (!data || typeof data !== "object") return false;
	return typeof data.type === "string" && ALLOWED_MESSAGE_TYPES.has(data.type);
}

/**
 * 解析插件入口地址。
 *
 * 只放行与宿主同源的地址：用 URL 解析而不是 startsWith("/")，
 * 因为 "//evil.com" 也以 "/" 开头，会被解析成协议相对的外部地址，
 * 那样就能把外部站点塞进带 allow-scripts 的 iframe。
 */
export function resolvePluginEntrySrc(
	entryUrl: string | undefined,
	fallback: string,
	hostOrigin: string,
): string {
	if (typeof entryUrl !== "string" || entryUrl.trim() === "") return fallback;
	try {
		const resolved = new URL(entryUrl, hostOrigin);
		if (resolved.origin !== hostOrigin) return fallback;
		return `${resolved.pathname}${resolved.search}${resolved.hash}`;
	} catch {
		// 解析失败（非法 URL）同样视为不可信，退回站内默认入口
		return fallback;
	}
}
