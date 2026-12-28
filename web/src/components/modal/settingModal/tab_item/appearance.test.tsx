import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCALE_STORAGE_KEY, setLocale, useLocaleStore } from "@gospeak/i18n";
import appearance from "./appearance";

vi.mock("./BackgroundSection", () => ({ default: () => null }));

const AppearanceForm = appearance.component;

afterEach(() => {
	cleanup();
	setLocale("zh-CN");
});

describe("AppearanceForm / 语言设置", () => {
	it("展示支持的语言并标出当前选择", () => {
		render(<AppearanceForm />);
		const zh = screen.getByRole("radio", { name: /简体中文/ });
		const en = screen.getByRole("radio", { name: /English/ });
		expect(zh.getAttribute("aria-checked")).toBe("true");
		expect(en.getAttribute("aria-checked")).toBe("false");
	});

	it("选择 English 后切换并持久化语言", async () => {
		render(<AppearanceForm />);
		await userEvent.click(screen.getByRole("radio", { name: /English/ }));
		expect(useLocaleStore.getState().locale).toBe("en-US");
		expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("en-US");
		expect(document.documentElement.lang).toBe("en-US");
	});
});
