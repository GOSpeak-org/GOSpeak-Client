/**
 * 桌面端日志接入：把 clientLog 的条目复制进宿主环形缓冲。
 *
 * 页面自己的 IndexedDB 在 WebView 崩溃后读不到，原生崩溃窗口只能读宿主那份，
 * 所以桌面端每条日志都额外过一次桥。桥调用走 preload 注入的冻结命名空间
 * （`window.__gospeakHostLog`）：`enqueue` 在宿主未就绪时先排队、就绪后自动补发，
 * `reportFatal` 用于页面已不可用时请求宿主打开原生崩溃窗口。
 */

import { addLogSink, type ClientLogEntry } from "./clientLog";

interface HostLogBridge {
	enqueue(entry: ClientLogEntry): void;
	reportFatal(reason: string, detail?: string): void;
}

interface DesktopLogGlobals {
	__gospeakHostLog?: HostLogBridge;
}

function globals(): DesktopLogGlobals {
	return window as unknown as DesktopLogGlobals;
}

/** 宿主环形缓冲是否可用（preload 已注入）。 */
export function hasHostLog(): boolean {
	return typeof globals().__gospeakHostLog?.enqueue === "function";
}

/** 注册桌面 sink；宿主不可用时是空操作。 */
export function installDesktopLogSink(): () => void {
	if (!hasHostLog()) return () => {};
	return addLogSink({
		append(entry) {
			globals().__gospeakHostLog?.enqueue(entry);
		},
		// 宿主的读取与清空走 @gospeak/platform 门面重导出的 createClientLog()，
		// 这里只是写入通道，避免把宿主快照混进页面存储的语义里。
		async all() {
			return [];
		},
		async clear() {
			return;
		},
	});
}

/**
 * 通知宿主打开原生崩溃窗口（页面已不可用时用）。
 *
 * preload 只暴露一个冻结命名空间，崩溃上报是其中的 `reportFatal` 方法；
 * 早期那个裸全局钩子已被移除，这里不能再读它，否则桌面端致命错误会静默丢失。
 * 返回 false 表示宿主未就绪（例如浏览器环境），调用方据此决定是否兜底。
 */
export function reportFatalToHost(reason: string, detail?: string): boolean {
	const bridge = globals().__gospeakHostLog;
	if (typeof bridge?.reportFatal !== "function") return false;
	bridge.reportFatal(reason, detail);
	return true;
}
