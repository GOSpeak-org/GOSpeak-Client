import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSocketStore } from "@/stores/socketStore";
import { useThemeStore } from "@/stores/themeStore";
import AppTitleBar from "./appTitleBar";

vi.mock("@/hooks/useRouteTitle", () => ({ useRouteTitle: () => "域管理" }));

describe("AppTitleBar", () => {
	beforeEach(() => {
		cleanup();
		useThemeStore.setState({ isDark: false });
		useSocketStore.setState({ connected: false, socketState: "new" });
	});

	it("渲染品牌图标、字标与标题", () => {
		render(<AppTitleBar />);
		expect(screen.getByText("域管理")).toBeTruthy();
		const brand = screen.getByAltText("GOSpeak");
		expect(brand.getAttribute("src")).toBe("/favicon-256.png");
		expect(brand.nextElementSibling?.textContent).toBe("GOSpeak");
		expect(screen.getByText("Speak")).toBeTruthy();
	});

	it("整条栏是窗口拖拽区，并给系统按钮让位", () => {
		const { container } = render(<AppTitleBar />);
		const bar = container.firstElementChild as HTMLElement;
		expect(bar.className).toContain("[--app-region:drag]");
		expect(bar.className).toContain("app-titlebar");
		// 只有右侧操作区让出拖拽，整条栏仍可拖动窗口
		expect(
			screen
				.getByRole("button", { name: "切换到深色" })
				.closest("[class*='no-drag']"),
		).not.toBeNull();
	});

	it("主题按钮切换深色模式", async () => {
		render(<AppTitleBar />);
		await userEvent.click(screen.getByRole("button", { name: "切换到深色" }));
		expect(useThemeStore.getState().isDark).toBe(true);
	});

	it("通知按钮位于主题切换左侧", () => {
		render(<AppTitleBar />);
		const notification = screen.getByRole("button", { name: "通知" });
		const theme = screen.getByRole("button", { name: "切换到深色" });
		expect(
			theme.compareDocumentPosition(notification) &
				Node.DOCUMENT_POSITION_PRECEDING,
		).toBeTruthy();
	});

	it("语言切换位于通知与主题切换之间", () => {
		render(<AppTitleBar />);
		const notification = screen.getByRole("button", { name: "通知" });
		const language = screen.getByRole("button", { name: "切换语言" });
		const theme = screen.getByRole("button", { name: "切换到深色" });
		expect(
			language.compareDocumentPosition(notification) &
				Node.DOCUMENT_POSITION_PRECEDING,
		).toBeTruthy();
		expect(
			theme.compareDocumentPosition(language) &
				Node.DOCUMENT_POSITION_PRECEDING,
		).toBeTruthy();
	});

	const connection = () => screen.queryByRole("button", { name: /^实时连接/ });

	it("未登录时不渲染连接指示", () => {
		render(<AppTitleBar />);
		expect(connection()).toBeNull();
	});

	it("已登录且信令已连接时渲染连接指示", () => {
		useSocketStore.setState({ connected: true, socketState: "open" });
		render(<AppTitleBar showConnection />);
		expect(connection()).not.toBeNull();
	});

	it("已登录但信令尚未开始连接时不渲染指示（避免误导性告警）", () => {
		render(<AppTitleBar showConnection />);
		expect(connection()).toBeNull();
	});
});
