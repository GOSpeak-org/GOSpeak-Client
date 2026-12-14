import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_STORAGE, themeBootstrapScript } from "./themeBootstrap";

function runBootstrap(): void {
	new Function(themeBootstrapScript())();
}

function root(): HTMLElement {
	return document.documentElement;
}

beforeEach(() => {
	localStorage.clear();
	root().removeAttribute("data-theme");
	root().classList.remove("dark");
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("themeBootstrapScript", () => {
	it("follows the system preference when nothing is stored", () => {
		const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;

		runBootstrap();

		expect(root().dataset.theme).toBe(
			dark ? THEME_STORAGE.defaultDark : THEME_STORAGE.defaultLight,
		);
		expect(root().classList.contains("dark")).toBe(dark);
	});

	it("restores the stored dark theme before first paint", () => {
		localStorage.setItem(THEME_STORAGE.isDark, "true");
		localStorage.setItem(THEME_STORAGE.dark, "midnight");

		runBootstrap();

		expect(root().dataset.theme).toBe("midnight");
		expect(root().classList.contains("dark")).toBe(true);
	});

	it("restores the stored light theme", () => {
		localStorage.setItem(THEME_STORAGE.isDark, "false");
		localStorage.setItem(THEME_STORAGE.light, "ember");

		runBootstrap();

		expect(root().dataset.theme).toBe("ember");
		expect(root().classList.contains("dark")).toBe(false);
	});

	it("resolves exactly like the store for the same storage", async () => {
		localStorage.setItem(THEME_STORAGE.isDark, "true");
		localStorage.setItem(THEME_STORAGE.dark, "cinder");

		const { useThemeStore } = await import("@/stores/themeStore");
		const state = useThemeStore.getState();

		runBootstrap();

		// 引导脚本与 store 是同一份 key 的两处消费方，任何一处改了 key 都会在这里炸
		expect(root().dataset.theme).toBe(state.theme);
		expect(root().classList.contains("dark")).toBe(state.isDark);
	});

	it("still applies the default theme and reports when storage is unreadable", () => {
		const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		vi.stubGlobal("localStorage", {
			getItem: () => {
				throw new Error("storage blocked");
			},
			setItem: () => {},
			removeItem: () => {},
			clear: () => {},
		});

		runBootstrap();

		// 隐私模式 / 存储被禁用时也要有主题，不能停在无 data-theme 的白屏
		expect(root().dataset.theme).toBe(
			dark ? THEME_STORAGE.defaultDark : THEME_STORAGE.defaultLight,
		);
		expect(root().classList.contains("dark")).toBe(dark);
		expect(consoleError).toHaveBeenCalled();
	});
});
