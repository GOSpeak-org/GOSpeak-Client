import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	byRoom: {} as Record<string, Record<string, number>>,
	roomName: "文字房" as string | null,
	domainUUID: null as string | null,
	self: "me" as string,
}));

vi.mock("@/stores/typingStore", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("@/stores/typingStore")>();
	return {
		...original,
		useTypingStore: (
			selector: (s: { byRoom: typeof state.byRoom }) => unknown,
		) => selector({ byRoom: state.byRoom }),
	};
});

vi.mock("@/stores/textRoomStore", () => ({
	useTextRoomStore: (
		selector: (s: {
			textRoomName: typeof state.roomName;
			textRoomDomainUUID: typeof state.domainUUID;
		}) => unknown,
	) =>
		selector({
			textRoomName: state.roomName,
			textRoomDomainUUID: state.domainUUID,
		}),
}));

vi.mock("@/stores/userStore", () => ({
	useUserStore: (selector: (s: { user: { name: string } }) => unknown) =>
		selector({ user: { name: state.self } }),
}));

import { roomTypingKey } from "@/stores/typingStore";
import TypingIndicator, { nextTypingExpiry } from "./TypingIndicator";

/** 只数「等 TTL 到期」这种秒级定时器，不数 React 内部调度用的 0~1ms 定时器。 */
function typingTimeouts(spy: ReturnType<typeof vi.spyOn>): unknown[][] {
	return spy.mock.calls.filter(
		(call: unknown[]) =>
			typeof call[1] === "number" && (call[1] as number) >= 1000,
	);
}

beforeEach(() => {
	state.byRoom = {};
	state.roomName = "文字房";
	state.domainUUID = null;
	state.self = "me";
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("TypingIndicator / TTL 到期调度", () => {
	it("最近过期时间只统计未过期且非自己的输入者", () => {
		const now = 1_000_000;
		const byRoom = {
			room: {
				alice: now + 6000,
				bob: now + 2000,
				me: now + 1000,
				stale: now - 1,
			},
		};
		expect(nextTypingExpiry(byRoom, "room", "me", now)).toBe(now + 2000);
		expect(nextTypingExpiry(byRoom, "room", "me", now + 3000)).toBe(now + 6000);
		expect(nextTypingExpiry(byRoom, "room", "me", now + 7000)).toBeNull();
		expect(nextTypingExpiry(byRoom, "other", "me", now)).toBeNull();
	});

	it("无 typing 时不产生秒级轮询定时器", () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_000_000);
		const intervalSpy = vi.spyOn(window, "setInterval");
		const timeoutSpy = vi.spyOn(window, "setTimeout");

		render(<TypingIndicator />);

		expect(screen.queryByText(/正在输入/)).toBeNull();
		expect(
			intervalSpy.mock.calls.filter((call: unknown[]) => call[1] === 1000),
		).toHaveLength(0);
		expect(typingTimeouts(timeoutSpy)).toHaveLength(0);
	});

	it("有 typing 时只按最近过期时间排一个 setTimeout，到期后不再轮询", () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_000_000);
		const now = Date.now();
		const roomName = state.roomName ?? "room-1";
		state.byRoom = {
			[roomTypingKey(roomName, state.domainUUID)]: {
				alice: now + 6000,
			},
		};
		const intervalSpy = vi.spyOn(window, "setInterval");
		const timeoutSpy = vi.spyOn(window, "setTimeout");

		render(<TypingIndicator />);

		expect(screen.getByText(/正在输入/)).toBeTruthy();
		expect(
			intervalSpy.mock.calls.filter((call: unknown[]) => call[1] === 1000),
		).toHaveLength(0);
		expect(typingTimeouts(timeoutSpy)).toHaveLength(1);
		expect(typingTimeouts(timeoutSpy)[0][1]).toBe(6000);

		act(() => {
			vi.advanceTimersByTime(6000);
		});
		expect(screen.queryByText(/正在输入/)).toBeNull();
		expect(typingTimeouts(timeoutSpy)).toHaveLength(1);
	});
});
