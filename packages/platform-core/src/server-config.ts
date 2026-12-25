/**
 * 服务器地址配置的跨端共享核心（SSOT）。
 *
 * 原生宿主各有一份权威存储，浏览器只有 localStorage 镜像；归一化、校验与
 * 镜像读写三种能力在此统一，desktop / mobile-capabilities 只保留各自的原生实现。
 */

/** localStorage 镜像键，桌面与移动端共用。 */
export const SERVER_BASE_URL_KEY = "gospeak.server.baseUrl";

export interface ServerConfig {
	/**
	 * 权威值：宿主持久化地址（顺带修复镜像），浏览器里就是镜像。"" 表示未设置。
	 */
	getBaseUrl(): Promise<string>;
	/** 同步镜像读取，首帧可用；"" 表示不可用（SSR / 存储禁用）。 */
	getBaseUrlSync(): string;
	/** 持久化新地址（"" 清除）；非 http(s) 绝对地址在写入任何存储前拒绝。 */
	setBaseUrl(url: string): Promise<void>;
}

/**
 * 服务器地址的规范形式：去掉首尾空白与所有末尾斜杠。
 * `https://x/` 与 `https://x` 是同一台服务器，只有后者能进入存储、比较或回显。
 * 与 Go 的 proxyrules.NormalizeBaseURL 逐字对齐（跨语言示例见测试）。
 */
export function normalizeBaseUrl(url: string): string {
	return url.trim().replace(/\/+$/, "");
}

/** 读取镜像。SSR、测试与隐私模式下的异常被吞掉，返回 ""。 */
export function readMirror(): string {
	try {
		if (typeof localStorage === "undefined") return "";
		return (localStorage.getItem(SERVER_BASE_URL_KEY) ?? "").trim();
	} catch {
		return "";
	}
}

/**
 * 拒绝 "" 之外的非绝对 http(s) 地址。
 *
 * 原生侧也会校验，但旧版宿主把 SetBaseURL 绑成无 error 返回的方法 —— MyGo
 * 会把这类绑定解析为 (nil, nil)，bridge promise 永不 reject，单靠回滚是死代码。
 * 因此校验必须发生在 TS 侧、落任何存储之前。
 */
export function assertBaseUrl(url: string): void {
	if (url === "") return;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		throw new Error(`无效的服务器地址（需要完整 URL）：${url}`);
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new Error(`服务器地址只支持 http/https：${parsed.protocol}`);
	}
}

/** 写入（或清除）镜像；失败被忽略，因为镜像只是缓存。 */
export function writeMirror(url: string): void {
	try {
		if (typeof localStorage === "undefined") return;
		const next = normalizeBaseUrl(url);
		if (next === "") localStorage.removeItem(SERVER_BASE_URL_KEY);
		else localStorage.setItem(SERVER_BASE_URL_KEY, next);
	} catch {
		// 隐私模式 / 配额：镜像保持冷缓存即可。
	}
}

/**
 * 浏览器降级：镜像就是全部存储。页面通常由后端自身提供，API 客户端继续与
 * 自身 origin 通信；保存地址仍对分享链接 / 诊断有意义，且与两个原生端同路径。
 */
export function createWebServerConfig(): ServerConfig {
	return {
		async getBaseUrl() {
			return normalizeBaseUrl(readMirror());
		},
		getBaseUrlSync: () => normalizeBaseUrl(readMirror()),
		async setBaseUrl(url) {
			const next = normalizeBaseUrl(url);
			assertBaseUrl(next);
			writeMirror(next);
		},
	};
}
