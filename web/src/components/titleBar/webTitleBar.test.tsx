import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useUserStore } from "@/stores/userStore";

vi.mock("@tanstack/react-router", () => ({
	useMatches: () => [{ staticData: { title: "发现域" } }],
	useLocation: () => ({ pathname: "/discover" }),
}));
vi.mock("@/components/common/connectionIndicator", () => ({
	default: () => <span data-testid="connection" />,
}));

import WebTitleBar from "./webTitleBar";

afterEach(() => {
	cleanup();
	useUserStore.setState({ user: null });
});

describe("WebTitleBar", () => {
	it("复用桌面同一套 AppTitleBar 与路由标题", () => {
		const { container } = render(<WebTitleBar />);
		expect(container.querySelector(".app-titlebar")).not.toBeNull();
		expect(screen.getByText("发现域")).toBeTruthy();
		expect(screen.getByAltText("GOSpeak").getAttribute("src")).toBe(
			"/favicon-256.png",
		);
	});

	it("仅在已登录时显示连接指示，与桌面标题栏一致", () => {
		const { rerender } = render(<WebTitleBar />);
		expect(screen.queryByTestId("connection")).toBeNull();
		act(() => {
			useUserStore.setState({ user: { uuid: "u1" } as never });
		});
		rerender(<WebTitleBar />);
		expect(screen.getByTestId("connection")).not.toBeNull();
	});
});
