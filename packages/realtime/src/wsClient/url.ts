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

/**
 * 把 SFU/信令 worker 节点的地址解析为最终连接地址：
 * - `sameOrigin` 为 true 时改写为当前 origin 的 `/wsworker?target=…` 同源转发路径；
 * - 为 false 或非浏览器环境时原样返回。
 *
 * 是否走同源转发由调用方按构建目标与宿主形态决定（本包不读构建常量）；
 * 同源路径由 Go 宿主/移动端本地反代转发到真实 worker。
 */
export function resolveWorkerUrl(url: string, sameOrigin: boolean): string {
	if (!sameOrigin || typeof window === "undefined") return url;
	return `${wsProtocol()}//${window.location.host}/wsworker?target=${encodeURIComponent(url)}`;
}
