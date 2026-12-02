import { getPlugin, listenPlugin } from "../bridge";

/**
 * 深链 gospeak://invite/d/<CODE>。
 *
 * 与桌面端 @gospeak/desktop 的 deeplink 能力语义一致：宿主把外部链接归一化成
 * 应用内相对路径，页面只处理以 "/" 开头的路径，避免任意 URL 把页面带走。
 */

// 邀请码是 36 位 base32（字符集 [A-HJ-NP-Z2-9]，排除易混淆的 I/O/0/1），
// 与桌面端 app/desktop/deeplink.go 的 invitePathPattern 逐字一致。
//
// 深链来自操作系统，任何网页都能构造一条 gospeak:// 链接，所以这里不能只判
// 前缀后把剩余部分当路径：那等于把页面的导航目标交给外部输入。
const INVITE_PATH_PATTERN = /\/invite\/d\/([A-HJ-NP-Z2-9]{36})(?:[/?#]|$)/i;

/**
 * 把外部链接归一化成应用内邀请路径；不认识的链接返回 null。
 *
 * 只接受 "gospeak://invite/d/<CODE>"、"https://.../invite/d/<CODE>" 这类带合法
 * 邀请码的链接，以及已经归一化过的 "/invite/d/<CODE>"。邀请码统一转大写，
 * 与桌面端一致。
 */
export function normalizeDeepLink(url: string): string | null {
	if (typeof url !== "string") return null;
	const text = url.trim();
	if (text.length === 0) return null;
	// "//evil.com" 是协议相对 URL：浏览器会把它解析成外部主机，绝不能当站内路径。
	if (text.startsWith("//")) return null;
	const match = INVITE_PATH_PATTERN.exec(text);
	if (!match) return null;
	return `/invite/d/${match[1].toUpperCase()}`;
}

interface AppPlugin {
	getLaunchUrl(): Promise<{ url?: string } | null>;
}

export interface DeepLink {
	initial(): Promise<string | null>;
	onLink(handler: (path: string) => void): () => void;
}

export function createDeepLink(): DeepLink {
	const handlers = new Set<(path: string) => void>();
	let started = false;
	let initialUrl: string | null = null;

	const start = async () => {
		if (started || !__GOSPEAK_MOBILE__) return;
		started = true;
		try {
			await listenPlugin<{ url?: string }>("App", "appUrlOpen", (payload) => {
				const path = normalizeDeepLink(payload?.url ?? "");
				if (!path) return;
				for (const handler of handlers) handler(path);
			});
		} catch (error) {
			started = false;
			console.warn("[gospeak/mobile] deeplink listener failed", error);
		}
	};

	return {
		async initial() {
			if (!__GOSPEAK_MOBILE__) return null;
			if (initialUrl) return initialUrl;
			try {
				const plugin = await getPlugin<AppPlugin>("App");
				const result = await plugin.getLaunchUrl();
				initialUrl = normalizeDeepLink(result?.url ?? "");
				return initialUrl;
			} catch (error) {
				console.warn("[gospeak/mobile] getLaunchUrl failed", error);
				return null;
			}
		},
		onLink(handler) {
			handlers.add(handler);
			void start();
			return () => {
				handlers.delete(handler);
			};
		},
	};
}
