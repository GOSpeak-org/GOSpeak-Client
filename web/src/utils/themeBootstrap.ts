/**
 * 主题持久化的单一事实源。
 *
 * `<script type="module">` 是 deferred 的：浏览器会先按「没有 data-theme」的
 * 静态 HTML 绘制一帧，`main.tsx` 的 `initTheme()` 执行后才切到深色——
 * 深色用户每次冷启都会先闪一次白底。修法是在 `<head>` 里同步执行一段引导
 * 脚本，而它必须与 `stores/themeStore.ts` 共用同一份 key 与默认值，否则
 * 改了存储键就会静默失配（表现为「主题设置偶尔不生效」）。
 *
 * 本模块只放常量与字符串，不 import 任何浏览器/框架依赖——vite.config.ts
 * 要能在 Node 里直接 import 它来做 `transformIndexHtml` 注入。
 */

export const THEME_STORAGE = {
	isDark: "theme-is-dark",
	light: "theme-light",
	dark: "theme-dark",
	defaultLight: "acid",
	defaultDark: "dark",
} as const;

/**
 * 首屏主题引导脚本（压缩成一行，直接内联进 `<head>`）。
 *
 * 与 `themeStore` 的 `getInitialDark()` / `getStoredTheme()` / `applyTheme()`
 * 三条规则逐条对应：未存过就跟随 `prefers-color-scheme`，存过就按字符串
 * 判定，最后同时写 `data-theme` 与 `.dark` 类。
 */
export function themeBootstrapScript(): string {
	const key = THEME_STORAGE;
	return [
		"(function(){",
		// 存储读取分两段：任何一段失败都只影响该段结果，主题与 dark 类仍会应用，
		// 不能像旧版那样一个空 catch 把整个首屏主题引导吞掉（深色用户会闪白）。
		`function prefersDark(){try{return window.matchMedia("(prefers-color-scheme: dark)").matches}catch(e){console.error("[theme] matchMedia failed",e);return false}}`,
		`var d;try{var s=localStorage.getItem(${JSON.stringify(key.isDark)});d=s===null?prefersDark():s==="true";}catch(e){console.error("[theme] read dark preference failed",e);d=prefersDark();}`,
		`var t;try{t=localStorage.getItem(d?${JSON.stringify(key.dark)}:${JSON.stringify(key.light)})||(d?${JSON.stringify(key.defaultDark)}:${JSON.stringify(key.defaultLight)});}catch(e){console.error("[theme] read theme name failed",e);t=d?${JSON.stringify(key.defaultDark)}:${JSON.stringify(key.defaultLight)};}`,
		`document.documentElement.setAttribute("data-theme",t);`,
		`document.documentElement.classList.toggle("dark",d);`,
		"})();",
	].join("");
}
