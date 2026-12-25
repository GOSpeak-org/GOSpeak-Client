import { DESKTOP_BUILD, MOBILE_BUILD } from "@gospeak/platform-core";
import type { WSEndpointInfo } from "@gospeak/protocol/ws";
import { resolveWorkerUrl } from "@gospeak/realtime/wsClient/url";
import apiClient from "./apiClient";

export type { WSEndpointInfo };

/**
 * 解析 WS Worker 节点地址；握手鉴权由 HttpOnly access cookie 自动携带。
 *
 * 是否走同源 `/wsworker` 转发由宿主形态决定（地址改写由 realtime 唯一实现）：
 * - 移动端 WebView 由本地反代托管，恒走同源；
 * - 桌面 release 窗口加载回环代理（hostname 127.0.0.1）时走同源；dev 窗口
 *   （GOSPEAK_DESKTOP_DEV=1）加载 Vite dev server，代理未启动，保持直连；
 * - Web 构建始终直连。
 *
 * 构建期裁剪：`DESKTOP_BUILD` / `MOBILE_BUILD` 派生自 vite define 注入的
 * `__GOSPEAK_TARGET__`（见 web/vite.config.ts），Web 构建中该分支被常量折叠
 * 整体剔除，不进包。
 */
export async function getWSEndpoint(
	domainUUID?: string,
): Promise<WSEndpointInfo> {
	const data = await apiClient.get<{ url?: string }>({
		url: "/api/v1/signal/ws-endpoint",
		params: domainUUID ? { domain_uuid: domainUUID } : undefined,
	});
	const sameOrigin =
		typeof window !== "undefined" &&
		(MOBILE_BUILD ||
			(DESKTOP_BUILD && window.location.hostname === "127.0.0.1"));
	const url = data?.url ? resolveWorkerUrl(data.url, sameOrigin) : undefined;
	return { url };
}
