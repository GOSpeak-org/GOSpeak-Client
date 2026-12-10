/** 浏览器环境的 ws(s) 协议；非浏览器环境（SSR/单测）退回 ws。 */
function wsProtocol(): "ws:" | "wss:" {
	return typeof window !== "undefined" && window.location.protocol === "https:"
		? "wss:"
		: "ws:";
}

/**
 * 把端点地址归一化成可直接交给 WebSocket 的 ws(s) URL：
 * - 空值 → 当前 origin 下的 /ws；
 * - 以 / 开头的相对路径 → 补全当前 origin；
 * - http(s) → 对应 ws(s)；
 * - 去掉末尾多余斜杠与历史 /socket.io 后缀，再补齐 /ws。
 * 查询串与 hash 原样保留。
 */
export function resolveWsUrl(url: string): string {
	const protocol = wsProtocol();
	let base = url.trim();
	if (!base) {
		return `${protocol}//${window.location.host}/ws`;
	}
	if (base.startsWith("/")) {
		base = `${protocol}//${window.location.host}${base}`;
	} else {
		base = base.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
	}
	const parsed = new URL(base);
	let path = parsed.pathname.replace(/\/+$/, "");
	if (/\/socket\.io$/i.test(path)) {
		path = path.replace(/\/socket\.io$/i, "");
	}
	if (!path.endsWith("/ws")) {
		path = `${path}/ws`;
	}
	parsed.pathname = path;
	return parsed.toString();
}
