import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	activeTypingIdentities,
	applyTypingEvent,
	TYPING_TTL_MS,
	useTypingStore,
} from "./typingStore";

// 后端 typing 心跳间隔（server/server/internal/signal/hub_typing.go 的
// typingBroadcastInterval = 2s）。前端 TTL 必须大于它，否则两次心跳之间
// 提示就会过期闪烁。
const BACKEND_TYPING_HEARTBEAT_MS = 2000;

describe("typing TTL 常量与后端心跳的一致性", () => {
	it("TYPING_TTL_MS 为 6000 且大于后端 2s 心跳间隔", () => {
		expect(TYPING_TTL_MS).toBe(6000);
		expect(TYPING_TTL_MS).toBeGreaterThan(BACKEND_TYPING_HEARTBEAT_MS);
	});
});

describe("typingStore 过期语义", () => {
	beforeEach(() => {
		useTypingStore.setState({ byRoom: {} });
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("收到 typing=true 后按 TYPING_TTL_MS 记录过期时间戳", () => {
		vi.spyOn(Date, "now").mockReturnValue(1_000_000);

		applyTypingEvent({ room: "lobby", identity: "alice", typing: true });

		const entry = useTypingStore.getState().byRoom.lobby;
		expect(entry).toEqual({ alice: 1_000_000 + TYPING_TTL_MS });
	});

	it("TTL 内可见，过期后自动消失（不依赖服务端清理）", () => {
		const now = 1_000_000;
		vi.spyOn(Date, "now").mockReturnValue(now);
		applyTypingEvent({ room: "lobby", identity: "alice", typing: true });

		const byRoom = useTypingStore.getState().byRoom;
		expect(activeTypingIdentities(byRoom, "lobby", "bob", now + 1)).toEqual([
			"alice",
		]);
		// 正好到期即视为过期（filter 用 expiresAt > now）
		expect(
			activeTypingIdentities(byRoom, "lobby", "bob", now + TYPING_TTL_MS),
		).toEqual([]);
		expect(
			activeTypingIdentities(byRoom, "lobby", "bob", now + TYPING_TTL_MS + 1),
		).toEqual([]);
	});

	it("typing=false 立即清除该身份的提示", () => {
		applyTypingEvent({ room: "lobby", identity: "alice", typing: true });
		applyTypingEvent({ room: "lobby", identity: "alice", typing: false });

		expect(useTypingStore.getState().byRoom.lobby).toBeUndefined();
	});

	it("apply 时只清理命中房间的过期身份与空房间键", () => {
		const now = 1_000_000;
		vi.spyOn(Date, "now").mockReturnValue(now);
		applyTypingEvent({ room: "lobby", identity: "alice", typing: true });
		applyTypingEvent({ room: "lobby", identity: "bob", typing: true });

		vi.spyOn(Date, "now").mockReturnValue(now + TYPING_TTL_MS + 1);
		applyTypingEvent({ room: "lobby", identity: "carol", typing: true });

		expect(useTypingStore.getState().byRoom.lobby).toEqual({
			carol: now + TYPING_TTL_MS + 1 + TYPING_TTL_MS,
		});
	});

	it("clearKey 移除整房 typing 状态", () => {
		applyTypingEvent({ room: "lobby", identity: "alice", typing: true });
		useTypingStore.getState().clearKey("lobby");
		expect(useTypingStore.getState().byRoom).toEqual({});
	});

	it("按 domain_uuid 隔离房间键，并排除自己", () => {
		const now = 1_000_000;
		vi.spyOn(Date, "now").mockReturnValue(now);

		applyTypingEvent({
			room: "lobby",
			domain_uuid: "domain-a",
			identity: "alice",
			typing: true,
		});
		applyTypingEvent({
			room: "lobby",
			domain_uuid: "domain-a",
			identity: "bob",
			typing: true,
		});

		const byRoom = useTypingStore.getState().byRoom;
		expect(Object.keys(byRoom)).toEqual(["domain-a:lobby"]);
		expect(
			activeTypingIdentities(byRoom, "domain-a:lobby", "bob", now + 1),
		).toEqual(["alice"]);
		expect(activeTypingIdentities(byRoom, "lobby", "bob", now + 1)).toEqual([]);
	});
});
