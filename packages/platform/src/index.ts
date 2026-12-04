/**
 * @gospeak/platform
 *
 * 跨端共享的构建期常量与服务器地址核心。所有平台能力包从这里派生 BuildTarget
 * 语义与 ServerConfig 存储规则，避免各端各写一份而产生漂移。
 */

/** Vite define 注入的构建目标；未注入时按 web 兜底，保证非打包上下文可用。 */
export type BuildTarget = "web" | "desktop" | "mobile";

export const BUILD_TARGET: BuildTarget =
	typeof __GOSPEAK_TARGET__ === "undefined" ? "web" : __GOSPEAK_TARGET__;

/** 是否为桌面构建（编译期常量，配合 define 可折叠为字面量）。 */
export const DESKTOP_BUILD: boolean = BUILD_TARGET === "desktop";

/** 是否为移动构建（编译期常量，配合 define 可折叠为字面量）。 */
export const MOBILE_BUILD: boolean = BUILD_TARGET === "mobile";

/**
 * 是否为 Web 构建：非桌面且非移动。
 * 注意不能用 !DESKTOP_BUILD —— 那会让移动构建同时是 web 与 mobile。
 */
export const WEB_BUILD: boolean = !DESKTOP_BUILD && !MOBILE_BUILD;

export {
	SERVER_BASE_URL_KEY,
	assertBaseUrl,
	createWebServerConfig,
	normalizeBaseUrl,
	readMirror,
	writeMirror,
} from "./server-config";
export type { ServerConfig } from "./server-config";
