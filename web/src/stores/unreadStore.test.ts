import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	markRoomReadRemote: vi.fn(async (..._args: unknown[]) => {}),
	listUnreadCursors: vi.fn(async () => [] as unknown[]),
}));

vi.mock("@gospeak/api-client/unread", () => ({
	markRoomReadRemote: mocks.markRoomReadRemote,
	listUnreadCursors: mocks.listUnreadCursors,
}));
// unreadStore 模块加载时自注册「重连即对齐游标」，mock 掉避免拉起整条连接链
vi.mock("@/stores/socketStore", () => ({
	socketStore: { onConnected: vi.fn(() => () => {}) },
}));

import {
	UNREAD_STORAGE_KEY,
	syncUnreadCursors,
	unreadMapFromCursors,
	useUnreadStore,
} from "./unreadStore";

const cursor = (
	roomUUID: string,
	messageUUID = "m1",
	unreadCount?: number,
) => ({
	room_uuid: roomUUID,
	last_read_message_uuid: messageUUID,
	last_read_at: "2026-12-01T00:00:00Z",
	...(unreadCount === undefined ? {} : { unread_count: unreadCount }),
});

describe("unreadStore", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		mocks.markRoomReadRemote.mockResolvedValue(undefined);
		mocks.listUnreadCursors.mockResolvedValue([]);
		localStorage.clear();
		useUnreadStore.setState({ unreadByRoom: {} });
	});

	afterEach(() => {
		// 冲掉 lodash debounce 的挂起定时器，否则切换真实定时器后其内部 timerId 仍非空。
		vi.runOnlyPendingTimers();
		vi.useRealTimers();
	});

	it("increment 突发时合并 localStorage 写入", () => {
		const setItem = vi.spyOn(localStorage, "setItem");
		for (let i = 0; i < 20; i++) {
			useUnreadStore.getState().increment("room-1");
		}
		expect(setItem).not.toHaveBeenCalled();
		vi.advanceTimersByTime(200);
		expect(setItem).toHaveBeenCalledTimes(1);
		expect(
			JSON.parse(localStorage.getItem(UNREAD_STORAGE_KEY) as string)["room-1"],
		).toBe(20);
		setItem.mockRestore();
	});

	it("increment 累加并持久化到 localStorage", () => {
		useUnreadStore.getState().increment("room-1");
		useUnreadStore.getState().increment("room-1");
		expect(useUnreadStore.getState().unreadByRoom["room-1"]).toBe(2);
		vi.advanceTimersByTime(200);
		const raw = localStorage.getItem(UNREAD_STORAGE_KEY);
		expect(JSON.parse(raw as string)["room-1"]).toBe(2);
	});

	it("markRead 删除该房间计数并同步持久化", () => {
		useUnreadStore.getState().increment("room-1");
		useUnreadStore.getState().markRead("room-1");
		expect(useUnreadStore.getState().unreadByRoom["room-1"]).toBeUndefined();
		vi.advanceTimersByTime(200);
		expect(
			JSON.parse(localStorage.getItem(UNREAD_STORAGE_KEY) as string),
		).toEqual({});
	});

	it("hydrate 用服务端游标整体覆盖本地", () => {
		useUnreadStore.getState().increment("room-1");
		useUnreadStore.getState().hydrate({ "room-2": 5 });
		expect(useUnreadStore.getState().unreadByRoom).toEqual({ "room-2": 5 });
		vi.advanceTimersByTime(200);
		expect(
			JSON.parse(localStorage.getItem(UNREAD_STORAGE_KEY) as string),
		).toEqual({ "room-2": 5 });
	});

	describe("跨端未读同步", () => {
		it("markRead 先乐观清零，再把已读游标推给服务端", () => {
			useUnreadStore.getState().increment("room-1");

			useUnreadStore.getState().markRead("room-1", "m-9");

			// 本地先落地（同步生效），不等网络
			expect(useUnreadStore.getState().unreadByRoom["room-1"]).toBeUndefined();
			expect(mocks.markRoomReadRemote).toHaveBeenCalledWith("room-1", "m-9");
		});

		it("上报失败只记日志，不回滚本地也未把错误抛给 UI", async () => {
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			mocks.markRoomReadRemote.mockRejectedValue(new Error("boom"));
			useUnreadStore.getState().increment("room-1");

			expect(() =>
				useUnreadStore.getState().markRead("room-1", "m-9"),
			).not.toThrow();
			await Promise.resolve();
			await Promise.resolve();

			expect(useUnreadStore.getState().unreadByRoom["room-1"]).toBeUndefined();
			expect(warn).toHaveBeenCalled();
			warn.mockRestore();
		});

		it("没有具体消息 uuid 时不推游标（进房那一刻历史还没加载）", () => {
			useUnreadStore.getState().increment("room-1");

			useUnreadStore.getState().markRead("room-1");

			expect(mocks.markRoomReadRemote).not.toHaveBeenCalled();
		});

		it("unreadMapFromCursors 用服务端 unread_count 覆盖有游标的房间（R3-1）", () => {
			const next = unreadMapFromCursors([cursor("room-1", "m1", 3)], {
				"room-1": 3,
				"room-2": 5,
			});
			expect(next).toEqual({ "room-1": 3, "room-2": 5 });
		});

		it("本地 3 条 + 服务端游标落后于最新消息 → 覆盖为服务端真实未读数而非 0", () => {
			// 断线期间累积：本地只看到 3 条，服务端游标之后其实有 7 条未读。
			// 旧语义会清成 0（只减不增）；新语义必须覆盖为 7。
			const next = unreadMapFromCursors([cursor("room-1", "m1", 7)], {
				"room-1": 3,
			});
			expect(next["room-1"]).toBe(7);
			expect(next["room-1"]).not.toBe(0);
		});

		it("服务端 unread_count 为 0 时如实清零", () => {
			const next = unreadMapFromCursors([cursor("room-1", "m1", 0)], {
				"room-1": 4,
			});
			expect(next["room-1"]).toBe(0);
		});

		it("服务端缺省 unread_count 时保留本地值（未知 ≠ 权威 0，R4-1）", () => {
			// 字段缺省 = 服务端计数查询失败、算不出这个数，**不是**「没有未读」。
			// 旧实现把缺省当 0 清零，等于把 R2-3 在服务端修好的行为在客户端推翻。
			const next = unreadMapFromCursors([cursor("room-1")], {
				"room-1": 3,
				"room-2": 5,
			});
			expect(next).toEqual({ "room-1": 3, "room-2": 5 });
		});

		it("缺省（未知）与权威 0 必须可区分", () => {
			// reviewer-3 的原始探针：两种服务端形态此前折叠成同一结果。
			const unknown = unreadMapFromCursors([cursor("room-1")], {
				"room-1": 3,
				"room-2": 5,
			});
			const authoritativeZero = unreadMapFromCursors(
				[cursor("room-1", "m1", 0)],
				{ "room-1": 3, "room-2": 5 },
			);

			// 未知 → 保留 3；权威 0 → 清零。两者结果不同才说明三态真的分开了。
			expect(unknown["room-1"]).toBe(3);
			expect(authoritativeZero["room-1"]).toBe(0);
			expect(unknown).not.toEqual(authoritativeZero);
		});

		it("无游标的房间保留本地计数（本机刚收到、还没上报的未读）", () => {
			const next = unreadMapFromCursors([cursor("room-1", "m1", 2)], {
				"room-1": 9,
				"room-2": 5,
			});
			expect(next).toEqual({ "room-1": 2, "room-2": 5 });
		});

		it("syncUnreadCursors 用服务端权威 unread_count 覆盖本地", async () => {
			// 显式给 0：这是「权威 0」，必须清零（与缺省=未知区分开）。
			mocks.listUnreadCursors.mockResolvedValue([cursor("room-1", "m1", 0)]);
			useUnreadStore.setState({ unreadByRoom: { "room-1": 4, "room-2": 2 } });

			await syncUnreadCursors();

			// room-1 被权威 0 清零；room-2 无游标保留本地值。
			expect(useUnreadStore.getState().unreadByRoom).toEqual({ "room-2": 2 });
			vi.advanceTimersByTime(200);
			expect(
				JSON.parse(localStorage.getItem(UNREAD_STORAGE_KEY) as string),
			).toEqual({ "room-2": 2 });
		});

		it("syncUnreadCursors 遇到缺省计数时保留本地未读（不被静默抹掉）", async () => {
			mocks.listUnreadCursors.mockResolvedValue([cursor("room-1")]);
			useUnreadStore.setState({ unreadByRoom: { "room-1": 4, "room-2": 2 } });

			await syncUnreadCursors();

			// 端到端守住 R4-1：服务端算不出数时，本地 4 条未读必须还在。
			expect(useUnreadStore.getState().unreadByRoom).toEqual({
				"room-1": 4,
				"room-2": 2,
			});
		});

		it("syncUnreadCursors 失败时保留本地值且不抛错", async () => {
			const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
			mocks.listUnreadCursors.mockRejectedValue(new Error("offline"));
			useUnreadStore.setState({ unreadByRoom: { "room-1": 4 } });

			await expect(syncUnreadCursors()).resolves.toBeUndefined();

			expect(useUnreadStore.getState().unreadByRoom).toEqual({ "room-1": 4 });
			expect(warn).toHaveBeenCalled();
			warn.mockRestore();
		});
	});

	it("hydrate 清洗脏值：只保留有限正数", () => {
		// 服务端游标也可能带脏值，必须与 localStorage 路径共用同一清洗规则
		useUnreadStore.getState().hydrate({
			a: -1,
			b: null,
			c: Number.NaN,
			d: "3",
			e: 0.7,
		} as unknown as Record<string, number>);

		const state = useUnreadStore.getState().unreadByRoom;
		// 只有 e 满足「有限正数」：0.7 > 0 成立，再向下取整得 0
		expect(Object.keys(state)).toEqual(["e"]);
		expect(state.e).toBe(0);
		// 脏值一个都不许进来
		expect(state.a).toBeUndefined();
		expect(state.b).toBeUndefined();
		expect(state.c).toBeUndefined();
		expect(state.d).toBeUndefined();
	});
});
