import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceUiStore } from "@/stores/workspaceUiStore";

const viewport = vi.hoisted(() => ({ wide: true }));
vi.mock("@/hooks/useWideViewport", () => ({
	useWideViewport: () => viewport.wide,
}));

import { useMembersPanel } from "./useMembersPanel";

function Probe() {
	const panel = useMembersPanel();
	return (
		<div>
			<span data-testid="overlay">{String(panel.isOverlay)}</span>
			<span data-testid="open">{String(panel.open)}</span>
			<button type="button" onClick={panel.toggle}>
				toggle
			</button>
			<button type="button" onClick={() => panel.setOpen(true)}>
				open
			</button>
			<button type="button" onClick={panel.close}>
				close
			</button>
		</div>
	);
}

beforeEach(() => {
	viewport.wide = true;
	localStorage.clear();
	useWorkspaceUiStore.setState({
		membersOpen: true,
		membersDrawerOpen: false,
	});
});

afterEach(cleanup);

describe("useMembersPanel", () => {
	it("宽屏读写持久化的 membersOpen", () => {
		render(<Probe />);
		expect(screen.getByTestId("overlay").textContent).toBe("false");
		expect(screen.getByTestId("open").textContent).toBe("true");

		act(() => screen.getByText("toggle").click());
		expect(useWorkspaceUiStore.getState().membersOpen).toBe(false);
		expect(useWorkspaceUiStore.getState().membersDrawerOpen).toBe(false);
	});

	it("紧凑模式默认关闭抽屉，即使持久化的 membersOpen 为 true", () => {
		viewport.wide = false;
		render(<Probe />);
		expect(screen.getByTestId("overlay").textContent).toBe("true");
		expect(screen.getByTestId("open").textContent).toBe("false");

		act(() => screen.getByText("toggle").click());
		expect(useWorkspaceUiStore.getState().membersDrawerOpen).toBe(true);
		// 抽屉开关不污染宽屏持久化偏好
		expect(useWorkspaceUiStore.getState().membersOpen).toBe(true);
		expect(screen.getByTestId("open").textContent).toBe("true");

		act(() => screen.getByText("close").click());
		expect(screen.getByTestId("open").textContent).toBe("false");
	});

	it("跨回宽屏时自动收起抽屉，回到窄屏不会自动弹出", () => {
		viewport.wide = false;
		const { rerender } = render(<Probe />);
		act(() => screen.getByText("open").click());
		expect(useWorkspaceUiStore.getState().membersDrawerOpen).toBe(true);

		viewport.wide = true;
		rerender(<Probe />);
		expect(useWorkspaceUiStore.getState().membersDrawerOpen).toBe(false);

		viewport.wide = false;
		rerender(<Probe />);
		expect(screen.getByTestId("open").textContent).toBe("false");
	});
});
