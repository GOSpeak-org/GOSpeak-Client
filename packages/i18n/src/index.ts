/**
 * @gospeak/i18n 门面：全站国际化的唯一入口。
 *
 * - `i18n`：i18next 实例（初始化、语言包、语言探测都在这里）
 * - `t`：非 React 作用域的全局翻译函数（模块顶层常量、路由 head() 等）
 * - `useTranslation`：React 组件内的翻译 hook（能响应语言切换重渲染）
 * - `localeStore`：语言状态 + 持久化（`setLocale` / `toggleLocale` / `initLocale`）
 */
export {
	DEFAULT_LOCALE,
	LOCALE_OPTIONS,
	LOCALE_STORAGE_KEY,
	SUPPORTED_LOCALES,
	default,
	isLocale,
	t,
} from "./i18n";
export type { Locale } from "./i18n";
export {
	default as useLocaleStore,
	initLocale,
	setLocale,
	toggleLocale,
} from "./localeStore";
export { useTranslation } from "react-i18next";
