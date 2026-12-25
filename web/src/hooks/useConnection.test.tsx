import type { RoomPresenceEvent } from "@gospeak/realtime/types";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	connect: vi.fn(() => {}),
	connectWithLock: vi.fn(async (_url: string) => ""),
	onPresence: vi.fn((_cb: (event: RoomPresenceEvent) => void) => () => {}),
	onRoomKicked: vi.fn((_cb: () => void) => () => {}),
	onVoiceSessionRebuild: vi.fn((_cb: () => void) => () => {}),
}));

vi.mock("@/socket/lifecycle", () => m);

import {
	connect,
	connectWithLock,
	usePresence,
	useRoomKicked,
	useVoiceSessionRebuild,
} from "./useConnection";

function presenceEvent(type: RoomPresenceEvent["type"]): RoomPresenceEvent {
	return { type, room: "lobby", identity: "alice", timestamp: 1 };
}

describe("useConnection 门面", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("透传 connect / connectWithLock 命令", () => {
		connect();
		void connectWithLock("ws://signal");
		expect(m.connect).toHaveBeenCalledTimes(1);
		expect(m.connectWithLock).toHaveBeenCalledWith("ws://signal");
	});

	it("usePresence 挂载订阅一次、调用最新回调、卸载退订", () => {
		const dispose = vi.fn();
		m.onPresence.mockReturnValueOnce(dispose);
		const first = vi.fn();
		const second = vi.fn();
		const { rerender, unmount } = renderHook(
			({ handler }: { handler: (event: RoomPresenceEvent) => void }) =>
				usePresence(handler),
			{ initialProps: { handler: first } },
		);
		expect(m.onPresence).toHaveBeenCalledTimes(1);
		const listener = m.onPresence.mock.calls[0]?.[0] as (
			event: RoomPresenceEvent,
		) => void;
		act(() => listener(presenceEvent("member_joined")));
		expect(first).toHaveBeenCalledTimes(1);

		// 回调身份变化只更新 ref，不重建订阅
		rerender({ handler: second });
		expect(m.onPresence).toHaveBeenCalledTimes(1);
		act(() => listener(presenceEvent("member_left")));
		expect(second).toHaveBeenCalledTimes(1);
		expect(first).toHaveBeenCalledTimes(1);

		unmount();
		expect(dispose).toHaveBeenCalledTimes(1);
	});

	it("useRoomKicked 传 null 不订阅，启用后订阅、回调更新不重订阅、卸载退订", () => {
		const dispose = vi.fn();
		m.onRoomKicked.mockReturnValueOnce(dispose);
		const first = vi.fn();
		const second = vi.fn();
		const { rerender, unmount } = renderHook(
			({ handler }: { handler: (() => void) | null }) => useRoomKicked(handler),
			{ initialProps: { handler: null as (() => void) | null } },
		);
		expect(m.onRoomKicked).not.toHaveBeenCalled();

		rerender({ handler: first });
		expect(m.onRoomKicked).toHaveBeenCalledTimes(1);
		const listener = m.onRoomKicked.mock.calls[0]?.[0] as () => void;
		act(() => listener());
		expect(first).toHaveBeenCalledTimes(1);

		rerender({ handler: second });
		expect(m.onRoomKicked).toHaveBeenCalledTimes(1);
		act(() => listener());
		expect(second).toHaveBeenCalledTimes(1);

		unmount();
		expect(dispose).toHaveBeenCalledTimes(1);
	});

	it("useVoiceSessionRebuild 挂载订阅、调用最新回调、卸载退订", () => {
		const dispose = vi.fn();
		m.onVoiceSessionRebuild.mockReturnValueOnce(dispose);
		const first = vi.fn();
		const second = vi.fn();
		const { rerender, unmount } = renderHook(
			({ handler }: { handler: () => void }) => useVoiceSessionRebuild(handler),
			{ initialProps: { handler: first } },
		);
		expect(m.onVoiceSessionRebuild).toHaveBeenCalledTimes(1);
		const listener = m.onVoiceSessionRebuild.mock.calls[0]?.[0] as () => void;
		act(() => listener());
		expect(first).toHaveBeenCalledTimes(1);

		rerender({ handler: second });
		expect(m.onVoiceSessionRebuild).toHaveBeenCalledTimes(1);
		act(() => listener());
		expect(second).toHaveBeenCalledTimes(1);

		unmount();
		expect(dispose).toHaveBeenCalledTimes(1);
	});
});
