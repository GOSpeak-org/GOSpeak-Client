import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
	const socket = {
		isConnected: vi.fn(() => false),
		onServerEvent: vi.fn(() => () => {}),
		emitAck: vi.fn(async () => ({})),
	};
	return {
		listMessages: vi.fn(async () => ({
			items: [] as unknown[],
			has_more: false,
			next_before: "",
		})),
		listMessagesSince: vi.fn(async () => ({
			items: [] as unknown[],
			has_more: false,
			next_before: "",
		})),
		toastError: vi.fn(),
		setMessageCreatedHandler: vi.fn(),
		joinRoom: vi.fn(async (): Promise<void> => undefined),
		currentDomainUUID: vi.fn(() => null as string | null),
		onConnected: vi.fn(() => () => {}),
		markRoomReadRemote: vi.fn(async (..._args: unknown[]) => {}),
		socket,
		me: {
			uuid: "u-me",
			name: "alice",
			display_name: "Alice",
			avatar: "",
		} as Record<string, string>,
	};
});

vi.mock("@gospeak/api-client/message", () => ({
	listMessages: mocks.listMessages,
	listMessagesSince: mocks.listMessagesSince,
}));
vi.mock("@gospeak/api-client/unread", () => ({
	markRoomReadRemote: mocks.markRoomReadRemote,
	listUnreadCursors: vi.fn(async () => []),
}));
vi.mock("@gospeak/components", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/stores/socketStore", () => ({
	socketStore: {
		getSocket: () => mocks.socket,
		currentDomainUUID: () => mocks.currentDomainUUID(),
		joinRoom: mocks.joinRoom,
		onConnected: mocks.onConnected,
	},
	setMessageCreatedHandler: mocks.setMessageCreatedHandler,
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: { getState: () => ({ user: mocks.me }) },
}));

import {
	sendMachineDiagnostics,
	textRoomStore,
	useTextRoomStore,
} from "./textRoomStore";
import { useUnreadStore } from "./unreadStore";

// 模块级副作用在 import 时就已执行，但 beforeEach 的 clearAllMocks 会清掉调用记录，
// 所以在模块作用域先把注册记录捕获下来。
const createdHandlerCallsAtLoad =
	mocks.setMessageCreatedHandler.mock.calls.slice();

const baseDto = {
	uuid: "m1",
	room_uuid: "room-1",
	author_id: "alice",
	author_uuid: "u-alice",
	author_name: "Alice",
	author_avatar: "",
	content: "hi",
	deleted: false,
	created_at: "2026-12-01T00:00:00Z",
};

beforeEach(() => {
	vi.clearAllMocks();
	mocks.socket.isConnected.mockReturnValue(false);
	mocks.me = {
		uuid: "u-me",
		name: "alice",
		display_name: "Alice",
		avatar: "",
	};
	// 未读是跨用例共享的模块级 store，必须每个用例清空，避免断言互相污染。
	useUnreadStore.setState({ unreadByRoom: {} });
	useTextRoomStore.setState({
		textRoom: "room-1",
		textRoomName: "room",
		textRoomDomainUUID: null,
		textRoomPassword: null,
		textRoomError: "",
		textRoomNeedsPassword: false,
		messages: [],
		hasMore: false,
		nextBefore: null,
		isAtBottom: true,
		loading: false,
		reactions: {},
	});
});

describe("textRoomStore 消息写入守卫", () => {
	it("applyCreated 收到其它房间的消息时丢弃", () => {
		useTextRoomStore
			.getState()
			.applyCreated({ ...baseDto, room_uuid: "room-2" } as never);
		expect(useTextRoomStore.getState().messages).toHaveLength(0);
	});

	it("applyCreated 收到本房间消息时插入", () => {
		useTextRoomStore.getState().applyCreated(baseDto as never);
		expect(useTextRoomStore.getState().messages).toHaveLength(1);
	});

	it("applyDeleted 标记 deleted 而非移除元素", () => {
		useTextRoomStore.getState().applyCreated(baseDto as never);
		useTextRoomStore.getState().applyDeleted({ uuid: "m1" });
		const messages = useTextRoomStore.getState().messages;
		expect(messages).toHaveLength(1);
		expect(messages[0].deleted).toBe(true);
	});

	it("applyReaction added 对同一 user_id+emoji 去重", () => {
		useTextRoomStore.getState().applyReaction({
			action: "added",
			message_uuid: "m1",
			user_id: "u1",
			emoji: "👍",
		});
		useTextRoomStore.getState().applyReaction({
			action: "added",
			message_uuid: "m1",
			user_id: "u1",
			emoji: "👍",
		});
		expect(useTextRoomStore.getState().reactions.m1["👍"]).toEqual(["u1"]);
	});
});

describe("textRoomStore 未读判重口径", () => {
	it("自己发的消息按 author_uuid 判重，不计未读", () => {
		// 昵称已改：author_id 还是旧名，author_uuid 才是稳定身份
		mocks.me = {
			uuid: "u-me",
			name: "alice-new",
			display_name: "Alice New",
			avatar: "",
		};
		useTextRoomStore.setState({ textRoom: null });
		useTextRoomStore.getState().applyIncoming({
			...baseDto,
			room_uuid: "room-9",
			author_id: "old-name",
			author_uuid: "u-me",
		} as never);
		expect(useUnreadStore.getState().unreadByRoom["room-9"]).toBeUndefined();
	});

	it("author_uuid 为空时保守计未读", () => {
		useTextRoomStore.setState({ textRoom: null });
		useTextRoomStore.getState().applyIncoming({
			...baseDto,
			room_uuid: "room-8",
			author_id: "alice",
			author_uuid: "",
		} as never);
		expect(useUnreadStore.getState().unreadByRoom["room-8"]).toBe(1);
	});

	it("他人消息按 room_uuid 累计未读", () => {
		useTextRoomStore.setState({ textRoom: null });
		useTextRoomStore.getState().applyIncoming({
			...baseDto,
			room_uuid: "room-7",
			author_uuid: "u-other",
		} as never);
		expect(useUnreadStore.getState().unreadByRoom["room-7"]).toBe(1);
	});
});

describe("textRoomStore nonce 回收不破坏幂等（forget 后重复 created）", () => {
	it("同一条 created 连续两次到达，列表仍只有 1 条消息", () => {
		const dto = {
			...baseDto,
			uuid: "m-idem",
			room_uuid: "room-1",
			client_nonce: "nonce-idem",
		};
		// 用 send() 构造真实的在途态：它会 track nonce 并插入乐观消息，
		// 门面不暴露 track 写方法，只能走真实链路（socket 未连接时直接标 failed，
		// 但 nonce 已 track，applyCreated 仍会命中幂等替换分支）。
		useTextRoomStore.setState({
			textRoom: "room-1",
			textRoomName: "room-1",
			textRoomDomainUUID: null,
			messages: [],
		});
		textRoomStore.send("hi");
		const nonce = useTextRoomStore.getState().messages[0]?.client_nonce;
		expect(nonce).toBeDefined();
		const dtoWithNonce = { ...dto, client_nonce: nonce };

		// 集成断言（不只是「列表条数没变」）：applyCreated 前 nonce 必须在状态机里，
		// 之后必须被 forget 掉——这才真正覆盖 settle+forget 这一对动作。
		expect(sendMachineDiagnostics.has(nonce as string)).toBe(true);

		useTextRoomStore.getState().applyCreated(dtoWithNonce as never);
		// 第一次：命中 nonce 分支 → settle + forget，列表替换为服务端消息
		expect(useTextRoomStore.getState().messages).toHaveLength(1);
		expect(sendMachineDiagnostics.has(nonce as string)).toBe(false);

		// 第二次：nonce 已被 forget，不再进 nonce 分支，
		// 落到 mergeMessages 按 uuid 去重，因此不会重复插入
		useTextRoomStore.getState().applyCreated(dtoWithNonce as never);
		const messages = useTextRoomStore.getState().messages;
		expect(messages).toHaveLength(1);
		expect(messages[0]?.uuid).toBe("m-idem");
	});
});

describe("textRoomStore 模块副作用与发送状态机", () => {
	it("模块加载时把 handleCreated 注册给 socketStore", () => {
		expect(createdHandlerCallsAtLoad).toHaveLength(1);
		expect(typeof createdHandlerCallsAtLoad[0]?.[0]).toBe("function");
	});

	it("pendingNonces 由 createSendMachine 实例承载，且不对外导出", async () => {
		const mod = await import("./textRoomStore");
		expect("pendingNonces" in mod).toBe(false);
		// 门面只暴露只读诊断出口，不整体暴露 sendMachine——
		// 否则外部可调 clearAll()/bumpGeneration() 绕过切房作废纪律。
		expect("sendMachine" in mod.textRoomStore).toBe(false);
		expect("sendGeneration" in mod.textRoomStore).toBe(false);
		expect("sendHasNonce" in mod.textRoomStore).toBe(false);
		expect(typeof mod.sendMachineDiagnostics.generation).toBe("function");
		expect(typeof mod.sendMachineDiagnostics.has).toBe("function");
	});
});

describe("textRoomStore joinTextRoom 切房竞态守卫", () => {
	it("A 的 join 在途时切到 B，A 的 reject 不得污染 B 的错误态或 loading", async () => {
		mocks.socket.isConnected.mockReturnValue(true);
		let rejectJoin!: (error: unknown) => void;
		mocks.joinRoom.mockReturnValueOnce(
			new Promise<void>((_resolve, reject) => {
				rejectJoin = reject;
			}),
		);

		const pendingA = useTextRoomStore
			.getState()
			.joinTextRoom({ uuid: "room-A", name: "room-A" });
		expect(useTextRoomStore.getState().loading).toBe(true);

		const pendingB = useTextRoomStore
			.getState()
			.joinTextRoom({ uuid: "room-B", name: "room-B" });
		expect(useTextRoomStore.getState().loading).toBe(true);
		await pendingB;
		expect(useTextRoomStore.getState().textRoom).toBe("room-B");
		expect(useTextRoomStore.getState().loading).toBe(false);

		rejectJoin(new Error("room A failed"));
		await pendingA;

		const state = useTextRoomStore.getState();
		expect(state.textRoomError).toBe("");
		expect(state.loading).toBe(false);
	});

	it("直接切房会 bump generation，旧房迟到的 nonce 与 created 不再串进新房", async () => {
		mocks.socket.isConnected.mockReturnValue(true);
		const generationBefore = sendMachineDiagnostics.generation();
		await useTextRoomStore
			.getState()
			.joinTextRoom({ uuid: "room-B", name: "room-B" });
		expect(sendMachineDiagnostics.generation()).toBeGreaterThan(
			generationBefore,
		);

		textRoomStore.send("old room message");
		const staleNonce = useTextRoomStore.getState().messages[0]?.client_nonce;
		expect(staleNonce).toBeDefined();

		await useTextRoomStore
			.getState()
			.joinTextRoom({ uuid: "room-C", name: "room-C" });
		expect(sendMachineDiagnostics.has(staleNonce as string)).toBe(false);

		useTextRoomStore.getState().applyCreated({
			...baseDto,
			uuid: "stale-created",
			room_uuid: "room-B",
			client_nonce: staleNonce,
		} as never);
		expect(useTextRoomStore.getState().messages).toEqual([]);
	});
});

describe("textRoomStore 切房守卫：迟到的历史响应不得污染新房间", () => {
	it("loadInitial 期间切房，A 的响应到达后不得写进 B", async () => {
		let release!: (v: unknown) => void;
		mocks.listMessages.mockReturnValueOnce(
			new Promise<never>((resolve) => {
				release = resolve as (v: unknown) => void;
			}) as never,
		);

		useTextRoomStore.setState({
			textRoom: "room-A",
			textRoomName: "room-A",
			textRoomDomainUUID: null,
			messages: [],
			loading: true,
		});

		// A 的请求已发出但未返回
		const pending = useTextRoomStore.getState().loadInitial();

		// 中途切到 B（同时 bumpGeneration 作废旧 nonce）
		useTextRoomStore.setState({
			textRoom: "room-B",
			textRoomName: "room-B",
			messages: [],
		});

		// A 的迟到响应返回
		release({
			items: [
				{
					uuid: "a-1",
					room_uuid: "room-A",
					author_id: "alice",
					author_uuid: "u-alice",
					author_name: "Alice",
					author_avatar: "",
					content: "stale",
					deleted: false,
					created_at: "2026-12-01T00:00:00Z",
				},
			],
			has_more: false,
			next_before: "",
		});
		await pending;

		// B 的列表必须保持为空，不能被 A 的消息污染
		const state = useTextRoomStore.getState();
		expect(state.textRoom).toBe("room-B");
		expect(state.messages).toEqual([]);
	});

	it("loadMore 期间切房，迟到的更早消息不得拼进新房间", async () => {
		let release!: (v: unknown) => void;
		mocks.listMessages.mockReturnValueOnce(
			new Promise<never>((resolve) => {
				release = resolve as (v: unknown) => void;
			}) as never,
		);

		useTextRoomStore.setState({
			textRoom: "room-A",
			textRoomName: "room-A",
			messages: [],
			hasMore: true,
			nextBefore: "cursor-1",
			loading: false,
		});

		const pending = useTextRoomStore.getState().loadMore();

		useTextRoomStore.setState({
			textRoom: "room-B",
			textRoomName: "room-B",
			messages: [],
			hasMore: false,
		});

		release({
			items: [
				{
					uuid: "a-old",
					room_uuid: "room-A",
					author_id: "alice",
					author_uuid: "u-alice",
					author_name: "Alice",
					author_avatar: "",
					content: "older",
					deleted: false,
					created_at: "2026-11-30T00:00:00Z",
				},
			],
			has_more: false,
			next_before: "",
		});
		await pending;

		expect(useTextRoomStore.getState().messages).toEqual([]);
	});
});

describe("textRoomStore 断线补拉与跨端未读", () => {
	const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

	beforeEach(() => {
		mocks.listMessagesSince.mockResolvedValue({
			items: [],
			has_more: false,
			next_before: "",
		});
		mocks.listMessages.mockResolvedValue({
			items: [],
			has_more: false,
			next_before: "",
		});
	});

	it("replaySinceLastMessage 以本地最后一条消息时间为 since 调用接口", async () => {
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m1", created_at: "2026-12-01T00:00:00Z" },
				{ ...baseDto, uuid: "m2", created_at: "2026-12-01T00:05:00Z" },
			] as never,
		});

		await useTextRoomStore.getState().replaySinceLastMessage();

		expect(mocks.listMessagesSince).toHaveBeenCalledWith(
			"room-1",
			"2026-12-01T00:05:00Z",
			200,
			undefined,
		);
	});

	it("无消息时直接返回，不发请求", async () => {
		useTextRoomStore.setState({ messages: [] });

		await useTextRoomStore.getState().replaySinceLastMessage();

		expect(mocks.listMessagesSince).not.toHaveBeenCalled();
	});

	it("乐观消息（pending/failed）的本地时钟不作为游标", async () => {
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m1", created_at: "2026-12-01T00:05:00Z" },
				{
					...baseDto,
					uuid: "n1",
					client_nonce: "n1",
					created_at: "2026-12-01T00:09:00Z",
					_status: "pending",
				},
			] as never,
		});

		await useTextRoomStore.getState().replaySinceLastMessage();

		expect(mocks.listMessagesSince).toHaveBeenCalledWith(
			"room-1",
			"2026-12-01T00:05:00Z",
			200,
			undefined,
		);
	});

	it("补拉结果按 uuid 合并，重复消息不产生重复项", async () => {
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m1", created_at: "2026-12-01T00:00:00Z" },
			] as never,
		});
		mocks.listMessagesSince.mockResolvedValue({
			items: [
				// 断线前已收到、只是 ACK 丢了的同一条：必须被 uuid 去重
				{
					...baseDto,
					uuid: "m1",
					created_at: "2026-12-01T00:00:00Z",
					content: "dup",
				},
				{ ...baseDto, uuid: "m2", created_at: "2026-12-01T00:03:00Z" },
			],
			has_more: false,
			next_before: "",
		});

		await useTextRoomStore.getState().replaySinceLastMessage();

		const messages = useTextRoomStore.getState().messages;
		expect(messages.map((m) => m.uuid)).toEqual(["m1", "m2"]);
	});

	it("补拉期间切房则丢弃迟到结果", async () => {
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m1", created_at: "2026-12-01T00:00:00Z" },
			] as never,
		});
		let release!: (value: {
			items: unknown[];
			has_more: boolean;
			next_before: string;
		}) => void;
		mocks.listMessagesSince.mockReturnValue(
			new Promise((resolve) => {
				release = resolve;
			}),
		);

		const pending = useTextRoomStore.getState().replaySinceLastMessage();
		// 迟到的响应到达前，用户已经切到别的房间
		useTextRoomStore.setState({ textRoom: "room-2", messages: [] });
		release({
			items: [{ ...baseDto, uuid: "m2", created_at: "2026-12-01T00:03:00Z" }],
			has_more: false,
			next_before: "",
		});
		await pending;

		expect(useTextRoomStore.getState().messages).toHaveLength(0);
	});

	it("补拉失败保留现有列表且不抛错", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m1", created_at: "2026-12-01T00:00:00Z" },
			] as never,
		});
		mocks.listMessagesSince.mockRejectedValue(new Error("offline"));

		await expect(
			useTextRoomStore.getState().replaySinceLastMessage(),
		).resolves.toBeUndefined();
		expect(useTextRoomStore.getState().messages).toHaveLength(1);
		warn.mockRestore();
	});

	it("首次 INVALID_PARAMS 时以退化 since（本地时间 - 5 分钟）重试一次并成功合并", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m1", created_at: "2099-01-01T00:00:00Z" },
			] as never,
		});
		// 首次：服务端判非法（模拟本地时钟快于服务端，since 落在未来）。
		mocks.listMessagesSince.mockRejectedValueOnce({
			response: { data: { code: 2001, msg: "invalid since" } },
		});
		// 第二次（退化 since）：成功返回增量。
		mocks.listMessagesSince.mockResolvedValueOnce({
			items: [{ ...baseDto, uuid: "m2", created_at: "2026-12-01T00:02:00Z" }],
			has_more: false,
			next_before: "",
		});

		await useTextRoomStore.getState().replaySinceLastMessage();

		expect(mocks.listMessagesSince).toHaveBeenCalledTimes(2);
		// vi.fn(async () => ...) 推断为零参签名，mock.calls 元组不含索引 1；
		// 通过 unknown 中转取出实参，保持类型检查通过且不引入 as any。
		const secondCall = mocks.listMessagesSince.mock.calls[1] as unknown as [
			string,
			string,
		];
		const retrySince = secondCall[1];
		const retryMs = Date.parse(retrySince);
		expect(Number.isFinite(retryMs)).toBe(true);
		expect(retryMs).toBeLessThan(Date.now());
		expect(retryMs).toBeGreaterThan(Date.now() - 10 * 60 * 1000);
		const uuids = useTextRoomStore.getState().messages.map((m) => m.uuid);
		expect(uuids).toContain("m2");
		warn.mockRestore();
	});

	it("退化 since 重试仍失败时保持现状且只重试一次", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m1", created_at: "2099-01-01T00:00:00Z" },
			] as never,
		});
		mocks.listMessagesSince.mockRejectedValue({
			response: { data: { code: 2001, msg: "invalid since" } },
		});

		await useTextRoomStore.getState().replaySinceLastMessage();

		// 首次 + 一次退化重试 = 2 次，不得无限重试。
		expect(mocks.listMessagesSince).toHaveBeenCalledTimes(2);
		expect(useTextRoomStore.getState().messages).toHaveLength(1);
		warn.mockRestore();
	});

	it("loadInitial 拿到历史后把已读游标推给服务端", async () => {
		mocks.listMessages.mockResolvedValue({
			items: [
				{ ...baseDto, uuid: "m1", created_at: "2026-12-01T00:00:00Z" },
				{ ...baseDto, uuid: "m2", created_at: "2026-12-01T00:02:00Z" },
			],
			has_more: false,
			next_before: "",
		});

		await useTextRoomStore.getState().loadInitial();
		await flush();

		expect(mocks.markRoomReadRemote).toHaveBeenCalledWith("room-1", "m2");
	});
});

describe("textRoomStore 重试幂等（R3-3 双键，服务端已按 nonce 查重）", () => {
	it("重试失败消息后列表长度不变，且乐观项被服务端消息替换", async () => {
		const emitAck = vi.fn(async () => ({}));
		const socket = {
			isConnected: () => true,
			emitAck,
			onServerEvent: () => () => {},
		};
		// 直接替换 getSocket 的实现：本用例需要 emitAck 可用
		const socketMod = await import("@/stores/socketStore");
		const original = socketMod.socketStore.getSocket;
		(socketMod.socketStore as { getSocket: () => unknown }).getSocket = () =>
			socket;

		try {
			const nonce = "nonce-retry-1";
			useTextRoomStore.setState({
				textRoom: "room-1",
				textRoomName: "room",
				messages: [
					{
						...baseDto,
						uuid: nonce,
						client_nonce: nonce,
						content: "retry me",
						_status: "failed",
					},
				] as never,
			});

			const before = useTextRoomStore.getState().messages.length;
			useTextRoomStore.getState().retryMessage(nonce);
			await Promise.resolve();
			await Promise.resolve();

			// 重试本身不应改变列表长度（乐观项原地回到 pending）
			expect(useTextRoomStore.getState().messages).toHaveLength(before);

			// 服务端返回同 nonce 的消息后，双键去重应把它替换成服务端版本，
			// 列表长度**仍不变**（不能出现乐观项 + 服务端项两份）。
			useTextRoomStore.getState().applyCreated({
				...baseDto,
				uuid: "server-uuid-1",
				client_nonce: nonce,
				content: "retry me",
				created_at: "2026-12-01T00:00:05Z",
			} as never);

			const after = useTextRoomStore.getState().messages;
			expect(after).toHaveLength(before);
			expect(after[0].uuid).toBe("server-uuid-1");
			expect(after.some((m) => m.uuid === nonce)).toBe(false);
		} finally {
			(socketMod.socketStore as { getSocket: () => unknown }).getSocket =
				original;
		}
	});
});

describe("textRoomStore.removeMessage（本地失败消息移除）", () => {
	it("按 uuid 移除失败乐观消息，不影响其它消息", () => {
		useTextRoomStore.setState({
			messages: [
				{ ...baseDto, uuid: "m-keep" },
				{ ...baseDto, uuid: "m-fail", _status: "failed" },
			] as never,
		});

		useTextRoomStore.getState().removeMessage("m-fail");

		expect(useTextRoomStore.getState().messages.map((m) => m.uuid)).toEqual([
			"m-keep",
		]);
	});

	it("uuid 不存在时列表内容保持不变", () => {
		useTextRoomStore.setState({
			messages: [{ ...baseDto, uuid: "m-keep" }] as never,
		});

		useTextRoomStore.getState().removeMessage("missing");

		expect(useTextRoomStore.getState().messages.map((m) => m.uuid)).toEqual([
			"m-keep",
		]);
	});
});

describe("textRoomStore 当前房间新消息的已读游标上报", () => {
	it("在房内收到他人消息后合并上报最新一条已读游标", async () => {
		vi.useFakeTimers();
		try {
			useTextRoomStore.getState().applyIncoming({
				...baseDto,
				uuid: "m-live-1",
				room_uuid: "room-1",
				author_uuid: "u-other",
				created_at: "2026-12-01T00:05:00Z",
			} as never);
			useTextRoomStore.getState().applyIncoming({
				...baseDto,
				uuid: "m-live-2",
				room_uuid: "room-1",
				author_uuid: "u-other",
				created_at: "2026-12-01T00:06:00Z",
			} as never);
			expect(mocks.markRoomReadRemote).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(500);
			expect(mocks.markRoomReadRemote).toHaveBeenCalledTimes(1);
			expect(mocks.markRoomReadRemote).toHaveBeenCalledWith(
				"room-1",
				"m-live-2",
			);
		} finally {
			vi.useRealTimers();
		}
	});

	it("离开房间时立刻 flush 待上报的已读游标", () => {
		vi.useFakeTimers();
		try {
			useTextRoomStore.getState().applyIncoming({
				...baseDto,
				uuid: "m-live-3",
				room_uuid: "room-1",
				author_uuid: "u-other",
			} as never);
			expect(mocks.markRoomReadRemote).not.toHaveBeenCalled();

			textRoomStore.leaveTextRoom();
			expect(mocks.markRoomReadRemote).toHaveBeenCalledWith(
				"room-1",
				"m-live-3",
			);
		} finally {
			vi.useRealTimers();
		}
	});
});
