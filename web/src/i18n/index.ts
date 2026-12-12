import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enUS from "./locales/en-US.json";
import zhCN from "./locales/zh-CN.json";

export const SUPPORTED_LOCALES = ["zh-CN", "en-US"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "zh-CN";

export const LOCALE_STORAGE_KEY = "gospeak-locale";

export function isLocale(value: string | null | undefined): value is Locale {
	return !!value && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

function detectInitialLocale(): Locale {
	if (typeof window === "undefined") return DEFAULT_LOCALE;
	const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
	if (isLocale(saved)) return saved;
	const browser = window.navigator.language.toLowerCase();
	if (browser.startsWith("en")) return "en-US";
	if (browser.startsWith("zh")) return "zh-CN";
	return DEFAULT_LOCALE;
}

i18n.use(initReactI18next).init({
	resources: {
		"zh-CN": { translation: zhCN },
		"en-US": { translation: enUS },
	},
	lng: detectInitialLocale(),
	fallbackLng: "zh-CN",
	// 中文原文即 key，含 "." / "：" / 空格，关闭分隔符避免被拆成路径
	keySeparator: false,
	nsSeparator: false,
	interpolation: { escapeValue: false },
	returnNull: false,
	// 缺失 key 回退显示原文（中文）
	parseMissingKeyHandler: (key) => String(key),
});

/**
 * 全局翻译函数：供模块顶层常量、路由 head()、非 React 作用域使用。
 * React 组件内请用 useTranslation() 的 t（能响应语言切换重渲染）。
 */
export const t = (key: string, options?: Record<string, unknown>) =>
	i18n.t(key, options as never) as unknown as string;

export default i18n;
