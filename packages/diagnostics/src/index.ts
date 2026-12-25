/**
 * @gospeak/diagnostics 根入口：诊断基础层（错误上报、客户端日志、致命错误判定）。
 *
 * 依赖桌面宿主能力的日志导出在 `@gospeak/diagnostics/export`；
 * 共享 IndexedDB 原语在 `@gospeak/diagnostics/idb`。
 */

export {
	type ErrorReportPayload,
	type ErrorReporter,
	type ErrorScope,
	errorSummary,
	installGlobalErrorHandlers,
	normalizeError,
	type ReportErrorInput,
	registerErrorReporter,
	reportError,
} from "./errorReport";
export {
	addLogSink,
	buildLogText,
	clearLogs,
	type ClientLogEntry,
	type ClientLogLevel,
	type ClientLogSink,
	currentEntries,
	downloadText,
	exportFileName,
	formatTs,
	indexedDbSink,
	installClientLog,
	type LogContext,
	log,
	redact,
} from "./clientLog";
export {
	hasHostLog,
	installDesktopLogSink,
	reportFatalToHost,
} from "./clientLogDesktop";
export {
	installFatalWatcher,
	isErrorStorm,
	isUncaughtError,
	STORM_THRESHOLD,
	STORM_WINDOW_MS,
	uncaughtErrorTimestamps,
	WHITE_SCREEN_DELAY_MS,
} from "./clientLogFatal";
