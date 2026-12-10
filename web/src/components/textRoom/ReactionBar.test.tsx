import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	reactMessage: vi.fn(async (..._args: unknown[]) => undefined),
	toastActionError: vi.fn(),
}));

vi.mock("@gospeak/api-client/message", () => ({
	reactMessage: mocks.reactMessage,
}));
vi.mock("@/utils/toast", () => ({ toastActionError: mocks.toastActionError }));
vi.mock("@gospeak/components", () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@gospeak/api-client/unread", () => ({
	markRoomReadRemote: vi.fn(async () => {}),
	listUnreadCursors: vi.fn(async () => []),
}));
vi.mock("@/stores/socketStore", () => ({
	socketStore: {
		getSocket: () => null,
		currentDomainUUID: () => null,
		joinRoom: vi.fn(),
		onConnected: () => () => {},
	},
	setMessageCreatedHandler: vi.fn(),
	setReactionHandler: vi.fn(),
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: { getState: () => ({ user: { name: "alice" } }) },
}));

import { useTextRoomStore } from "@/stores/textRoomStore";
import ReactionBar from "./ReactionBar";

beforeEach(() => {
	vi.clearAllMocks();
	useTextRoomStore.setState({ reactions: {} });
});

afterEach(cleanup);

describe("ReactionBar 回应计数", () => {
	it("初始无回应时不显示计数", () => {
		render(<ReactionBar roomUuid="room-1" messageUuid="m1" />);

		expect(screen.getByRole("button", { name: /👍/ })).toBeTruthy();
		expect(screen.queryAllByTestId(/reaction-count/)).toHaveLength(0);
	});

	it("store 写入回应后显示聚合计数", () => {
		useTextRoomStore.setState({
			reactions: {
				m1: {
					"👍": ["u1", "u2"],
					"❤️": ["u3"],
				},
			},
		});

		render(<ReactionBar roomUuid="room-1" messageUuid="m1" />);

		expect(screen.getByTestId("reaction-count-👍").textContent).toBe("2");
		expect(screen.getByTestId("reaction-count-❤️").textContent).toBe("1");
		expect(screen.queryByTestId("reaction-count-😂")).toBeNull();
	});
});
