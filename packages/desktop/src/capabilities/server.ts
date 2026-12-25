import {
	assertBaseUrl,
	createWebServerConfig,
	normalizeBaseUrl,
	readMirror,
	writeMirror,
	type ServerConfig,
} from "@gospeak/platform-core";
import { bridge, command } from "../bridge";
import { inDesktop } from "../conditional";

export { SERVER_BASE_URL_KEY } from "@gospeak/platform-core";
export type { ServerConfig } from "@gospeak/platform-core";

/**
 * Backend base URL the client targets.
 *
 * It is persisted in **two** places, with a strict order of authority:
 *
 * 1. **Desktop host file** (`app/desktop/server_config.go`, user data directory)
 *    is the source of truth: the host needs it before any page exists (the
 *    loopback proxy forwards `/api`, `/ws`, `/uploads` to it), so it can never
 *    live in the page.
 * 2. **`localStorage` mirror** (`gospeak.server.baseUrl`) is written by both
 *    platforms: it gives the page a *synchronous* read (`getBaseUrlSync`) so the
 *    login field, share links and the settings tab render the right address on
 *    the first paint instead of waiting for an IPC round-trip, and it is the
 *    only store available in a plain browser.
 *
 * The mirror is never trusted blindly: `getBaseUrl()` always re-reads the
 * authority (host on desktop, the mirror itself on web) and repairs the mirror
 * when they disagree — e.g. after the host swapped servers, or the file was
 * edited by hand.
 *
 * JSON shape (keep in sync with app/desktop/server_config.go):
 *   { baseUrl: string }
 *
 * 归一化、校验与镜像读写由 @gospeak/platform-core 统一提供；本文件只保留宿主实现。
 */

// 命令名与 app/desktop/server_config.go 中 mygo 绑定的方法逐字一致：
// 结构体 `ServerConfig` + 方法 `GetBaseURL` / `SetBaseURL`。base URL 是单个位置参数。
const native: ServerConfig = {
	async getBaseUrl() {
		const url = await bridge.invoke<string>(
			command("ServerConfig", "GetBaseURL"),
		);
		const next = normalizeBaseUrl(typeof url === "string" ? url : "");
		// Host wins: repair the mirror when it drifted (manual edit, failed switch).
		if (next !== readMirror()) writeMirror(next);
		return next;
	},
	getBaseUrlSync: () => normalizeBaseUrl(readMirror()),
	async setBaseUrl(url) {
		const next = normalizeBaseUrl(url);
		// 先校验再落任何一处：非法 URL 绝不能写进镜像，否则下次启动会把一个
		// 连不上也不该连的地址当成「上次的服务器」显示出来。
		assertBaseUrl(next);
		const previous = readMirror();
		// Write the mirror first: the host reloads every window as part of this
		// call, so the "after" code below may never run — but the next boot will
		// reconcile against the host anyway.
		writeMirror(next);
		try {
			await bridge.invoke(command("ServerConfig", "SetBaseURL"), next);
		} catch (error) {
			// The host kept the old URL (e.g. invalid input): drop the optimistic
			// value so the UI does not show a server that is not in effect.
			writeMirror(previous);
			throw error;
		}
	},
};

/**
 * Returns native server-config controls when this is a desktop build or the
 * page is running inside the desktop host; otherwise localStorage storage.
 */
export function createServerConfig(): ServerConfig {
	return inDesktop() ? native : createWebServerConfig();
}
