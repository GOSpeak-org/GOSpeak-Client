import {
	assertBaseUrl,
	createWebServerConfig,
	normalizeBaseUrl,
	readMirror,
	writeMirror,
	type ServerConfig,
} from "@gospeak/platform-core";
import { getPlugin } from "../bridge";

export { SERVER_BASE_URL_KEY } from "@gospeak/platform-core";
export type { ServerConfig } from "@gospeak/platform-core";

interface ServerConfigPlugin {
	getBaseURL(): Promise<{ baseUrl?: string }>;
	setBaseURL(options: { url: string }): Promise<void>;
}

/**
 * 服务器地址：原生侧存 SharedPreferences / UserDefaults 并驱动本地反代；
 * 浏览器降级只用 localStorage。与 @gospeak/desktop 的 createServerConfig 同接口。
 * 归一化、校验与镜像读写由 @gospeak/platform-core 提供，这里只保留原生插件实现。
 */
export function createServerConfig(): ServerConfig {
	if (!__GOSPEAK_MOBILE__) return createWebServerConfig();
	return {
		async getBaseUrl() {
			try {
				const plugin = await getPlugin<ServerConfigPlugin>("ServerConfig");
				const result = await plugin.getBaseURL();
				const next = normalizeBaseUrl(
					typeof result?.baseUrl === "string" ? result.baseUrl : "",
				);
				if (next !== readMirror()) writeMirror(next);
				return next;
			} catch (error) {
				console.warn("[gospeak/mobile] ServerConfig.getBaseURL failed", error);
				return normalizeBaseUrl(readMirror());
			}
		},
		getBaseUrlSync: () => normalizeBaseUrl(readMirror()),
		async setBaseUrl(url) {
			const next = normalizeBaseUrl(url);
			assertBaseUrl(next);
			// 先写镜像：原生插件切换目标后会 reload WebView，之后的代码可能不执行。
			writeMirror(next);
			try {
				const plugin = await getPlugin<ServerConfigPlugin>("ServerConfig");
				await plugin.setBaseURL({ url: next });
			} catch (error) {
				console.warn("[gospeak/mobile] ServerConfig.setBaseURL failed", error);
				throw error;
			}
		},
	};
}
