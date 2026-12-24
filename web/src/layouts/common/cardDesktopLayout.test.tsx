import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./sidebar", () => ({ default: () => <div data-testid="sidebar" /> }));
vi.mock("./dynamicRender", () => ({
	default: () => <div data-testid="conversation-list" />,
}));
vi.mock("@/components/room/VoiceStatusBar", () => ({
	default: () => <div data-testid="voice-status" />,
}));
vi.mock("@/components/userBar", () => ({
	default: () => <div data-testid="user-bar" />,
}));

import CardDesktopLayout from "./cardDesktopLayout";

afterEach(cleanup);

describe("CardDesktopLayout", () => {
	it("四张卡片各在其位，分隔条保留可调宽的 ARIA 语义", () => {
		const splitDragRef = createRef<HTMLDivElement>();
		render(
			<CardDesktopLayout
				onOpenSettings={() => {}}
				settingsOpen={false}
				splitDragRef={splitDragRef}
				splitWidth="333px"
			>
				<div data-testid="chat-main" />
			</CardDesktopLayout>,
		);

		expect(screen.getByTestId("sidebar")).toBeTruthy();
		expect(screen.getByTestId("conversation-list")).toBeTruthy();
		expect(screen.getByTestId("voice-status")).toBeTruthy();
		expect(screen.getByTestId("user-bar")).toBeTruthy();
		expect(screen.getByTestId("chat-main")).toBeTruthy();

		const separator = screen.getByRole("separator");
		expect(separator.getAttribute("aria-valuenow")).toBe("333");
		expect(separator.getAttribute("aria-label")).toBe("拖动调整列表宽度");
		expect(splitDragRef.current).toBe(separator);
	});
});
