import { create } from "zustand";
import i18n, {
	DEFAULT_LOCALE,
	LOCALE_STORAGE_KEY,
	isLocale,
	type Locale,
} from "@/i18n";

interface LocaleState {
	locale: Locale;
}

function currentLocale(): Locale {
	return isLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE;
}

const initialLocale = currentLocale();

export const useLocaleStore = create<LocaleState>(() => ({
	locale: initialLocale,
}));

function applyLocale(locale: Locale) {
	window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
	void i18n.changeLanguage(locale);
	useLocaleStore.setState({ locale });
	document.documentElement.lang = locale;
}

function setLocale(locale: Locale) {
	applyLocale(locale);
}

function toggleLocale() {
	const current = useLocaleStore.getState().locale;
	const next: Locale = current === "zh-CN" ? "en-US" : "zh-CN";
	applyLocale(next);
}

function initLocale() {
	const locale = currentLocale();
	document.documentElement.lang = locale;
	useLocaleStore.setState({ locale });
}

export { initLocale, setLocale, toggleLocale };
export default useLocaleStore;
