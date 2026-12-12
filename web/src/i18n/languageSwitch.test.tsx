import { describe, it, expect } from "vitest";
import React from "react";
import { render, screen, act } from "@testing-library/react";
import i18n, { t } from "@/i18n";
import { setLocale } from "@/stores/localeStore";

/**
 * 回归保护：全站文本用全局 t()（非 hook），语言切换必须让使用它的组件重新求值。
 * 复刻 main.tsx 的 App 结构（以 language 为 key 强制重挂载子树）。
 */
function AppLike({ children }: { children: React.ReactNode }) {
	const [lng, setLng] = React.useState(i18n.language);
	React.useEffect(() => {
		const h = (next: string) => setLng(next);
		i18n.on("languageChanged", h);
		return () => {
			i18n.off("languageChanged", h);
		};
	}, []);
	return React.createElement(React.Fragment, { key: lng }, children);
}
function GlobalTText() {
	return React.createElement("div", { "data-testid": "label" }, t("用户名"));
}

describe("i18n 语言切换", () => {
	it("切换后使用全局 t() 的文本立即更新", async () => {
		render(
			React.createElement(AppLike, null, React.createElement(GlobalTText)),
		);
		expect(screen.getByTestId("label").textContent).toBe("用户名");
		await act(async () => {
			setLocale("en-US");
		});
		expect(screen.getByTestId("label").textContent).toBe("Username");
		await act(async () => {
			setLocale("zh-CN");
		});
		expect(screen.getByTestId("label").textContent).toBe("用户名");
	});
});
