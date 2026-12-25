/**
 * 构建目标（BuildTarget）与由它派生的编译期常量。
 * 单一事实源仍是 Vite define 注入的 `__GOSPEAK_TARGET__`；未注入时按 web 兜底。
 */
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
