import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	listConversations: vi.fn(async () => [] as unknown[]),
	getConversationMessages: vi.fn(async () => ({ messages: [] as unknown[] })),
	markConversationRead: vi.fn(async () => undefined),
	sendDirectMessage: vi.fn(async () => ({}) as Record<string, unknown>),
	toastError: vi.fn(),
	setPrivateNewHandler: vi.fn(),
	// null = 离线（HTTP 兜底）；否则为「已连接」的 socket 替身
	socket: null as null | {
		isConnected: () => boolean;
		emitAck: (...args: unknown[]) => Promise<unknown>;
	},
}));

vi.mock("@gospeak/api-client/conversation", () => ({
	listConversations: mocks.listConversations,
	getConversationMessages: mocks.getConversationMessages,
	markConversationRead: mocks.markConversationRead,
	sendDirectMessage: mocks.sendDirectMessage,
}));
vi.mock("@/utils/idb-cache", () => ({
	chatCache: {
		getConversations: vi.fn(async () => []),
		setConversations: vi.fn(async () => undefined),
		getMessages: vi.fn(async () => []),
		appendMessages: vi.fn(async () => undefined),
		renameConversation: vi.fn(async () => undefined),
	},
}));
vi.mock("@gospeak/components", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/stores/userStore", () => ({
	useUserStore: {
		getState: () => ({
			user: {
				id: 1,
				uuid: "u1",
				name: "admin",
				display_name: "管理员",
				avatar: "",
			},
		}),
	},
}));
// socket 行为可切换：默认离线（走 HTTP 兜底），
// 需要测 15s 失败清理时把 mocks.socket 设成「已连接 + emitAck 可 reject」。
vi.mock("@/stores/socketStore", () => ({
	socketStore: {
		getSocket: () => mocks.socket,
		currentDomainUUID: () => null,
	},
	setPrivateNewHandler: mocks.setPrivateNewHandler,
}));

import { useDirectMessageStore } from "./directMessageStore";

// 模块级副作用在 import 时就已执行，但 beforeEach 的 clearAllMocks 会清掉调用记录，
// 所以在模块作用域先把「注册次数 + 注册的 handler」捕获下来。
const privateHandlerCallsAtLoad = mocks.setPrivateNewHandler.mock.calls.slice();

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.socket = null;
	useDirectMessageStore.setState({
		conversations: [],
		activeConversationID: null,
		pmMessages: {},
		pmHasMore: {},
		pmNextCursor: {},
		loadingList: false,
		loadingMessages: {},
	});
});

describe("directMessageStore.loadConversations", () => {
	it("loadConversations 成功后复位 loadingList 并写入列表", async () => {
		await useDirectMessageStore.getState().loadConversations();
		const state = useDirectMessageStore.getState();
		expect(state.loadingList).toBe(false);
		expect(state.conversations).toEqual([]);
	});

	it("loadConversations 失败时吞错、保留缓存列表并复位 loadingList", async () => {
		const cached = [
			{
				conversation_id: "c1",
				other_identity: "bob",
				other_display_name: "Bob",
				other_avatar: "",
				last_content: "hi",
				last_sender_identity: "bob",
				last_message_at: 0,
				unread_count: 1,
			},
		];
		useDirectMessageStore.setState({ conversations: cached });
		mocks.listConversations.mockRejectedValueOnce(new Error("boom"));

		// 调用方清一色是 `void loadConversations()`：失败必须 resolve，
		// 否则就是一条未处理的 Promise 拒绝。
		await expect(
			useDirectMessageStore.getState().loadConversations(),
		).resolves.toBeUndefined();

		const state = useDirectMessageStore.getState();
		expect(state.conversations).toEqual(cached);
		expect(state.loadingList).toBe(false);
	});

	it("并发时只有最新一次请求写列表并复位 loadingList", async () => {
		const first = deferred<unknown[]>();
		const second = deferred<unknown[]>();
		mocks.listConversations
			.mockImplementationOnce(() => first.promise)
			.mockImplementationOnce(() => second.promise);

		const firstLoad = useDirectMessageStore.getState().loadConversations();
		await vi.waitFor(() =>
			expect(mocks.listConversations).toHaveBeenCalledTimes(1),
		);
		const secondLoad = useDirectMessageStore.getState().loadConversations();
		await vi.waitFor(() =>
			expect(mocks.listConversations).toHaveBeenCalledTimes(2),
		);

		// 先发的请求后返回：不得写旧列表，也不得提前收掉 loading
		first.resolve([
			{
				conversation_id: "old",
				other_identity: "o",
				other_display_name: "O",
				other_avatar: "",
				last_content: "",
				last_sender_identity: "",
				last_message_at: 0,
				unread_count: 0,
			},
		]);
		await firstLoad;
		expect(useDirectMessageStore.getState().conversations).toEqual([]);
		expect(useDirectMessageStore.getState().loadingList).toBe(true);

		second.resolve([
			{
				conversation_id: "new",
				other_identity: "n",
				other_display_name: "N",
				other_avatar: "",
				last_content: "",
				last_sender_identity: "",
				last_message_at: 0,
				unread_count: 0,
			},
		]);
		await secondLoad;
		expect(
			useDirectMessageStore
				.getState()
				.conversations.map((c) => c.conversation_id),
		).toEqual(["new"]);
		expect(useDirectMessageStore.getState().loadingList).toBe(false);
	});
});

describe("directMessageStore selectConversation 历史回包竞态", () => {
	it("历史请求在途时到达的 private:new 不得被历史回包覆盖", async () => {
		const convID = "conv-X";
		const history = deferred<{ messages: unknown[] }>();
		mocks.getConversationMessages.mockReturnValueOnce(history.promise);

		const pending = useDirectMessageStore.getState().selectConversation(convID);
		const live = {
			uuid: "live-1",
			author_id: "bob",
			author_name: "Bob",
			author_avatar: "",
			content: "just arrived",
			deleted: false,
			created_at: "2026-12-02T00:00:00Z",
			conversation_id: convID,
			target_identity: "admin",
		};
		useDirectMessageStore.getState().handlePrivateNew(live as never);

		history.resolve({
			messages: [
				{
					uuid: "db-old",
					author_id: "bob",
					author_name: "Bob",
					author_avatar: "",
					content: "persisted earlier",
					deleted: false,
					created_at: "2026-12-01T00:00:00Z",
					conversation_id: convID,
					target_identity: "admin",
				},
			],
		});
		await pending;

		expect(
			useDirectMessageStore.getState().pmMessages[convID]?.map((m) => m.uuid),
		).toEqual(["db-old", "live-1"]);
	});

	it("切到 Y 后 X 的历史回包不写入 Y，也不覆盖 X 的实时消息", async () => {
		const convX = "conv-X";
		const convY = "conv-Y";
		const history = deferred<{ messages: unknown[] }>();
		mocks.getConversationMessages.mockReturnValueOnce(history.promise);

		const pending = useDirectMessageStore.getState().selectConversation(convX);
		const live = {
			uuid: "x-live",
			author_id: "bob",
			author_name: "Bob",
			author_avatar: "",
			content: "live for X",
			deleted: false,
			created_at: "2026-12-02T00:00:00Z",
			conversation_id: convX,
			target_identity: "admin",
		};
		useDirectMessageStore.getState().handlePrivateNew(live as never);
		await useDirectMessageStore.getState().selectConversation(convY);

		history.resolve({
			messages: [
				{
					uuid: "x-old",
					author_id: "bob",
					author_name: "Bob",
					author_avatar: "",
					content: "stale for X",
					deleted: false,
					created_at: "2026-12-01T00:00:00Z",
					conversation_id: convX,
					target_identity: "admin",
				},
			],
		});
		await pending;

		const state = useDirectMessageStore.getState();
		expect(state.activeConversationID).toBe(convY);
		expect(state.pmMessages[convY]).toEqual([]);
		expect(state.pmMessages[convX]?.map((m) => m.uuid)).toEqual(["x-live"]);
	});
});

describe("directMessageStore 模块副作用", () => {
	it("模块加载时把 handlePrivateNew 注册给 socketStore", () => {
		expect(privateHandlerCallsAtLoad).toHaveLength(1);
		expect(typeof privateHandlerCallsAtLoad[0]?.[0]).toBe("function");
	});
});

describe("directMessageStore 发送失败留存", () => {
	function seedConversation(convID: string) {
		useDirectMessageStore.setState({
			conversations: [
				{
					conversation_id: convID,
					other_identity: "bob",
					other_display_name: "Bob",
					other_avatar: "",
					last_content: "",
					last_sender_identity: "",
					last_message_at: 0,
					unread_count: 0,
				},
			],
			activeConversationID: convID,
			pmMessages: { [convID]: [] },
		});
	}

	async function flushMicrotasks(times = 8) {
		for (let i = 0; i < times; i += 1) await Promise.resolve();
	}

	it("ACK 失败但 created 已到达：真实消息保留且不被标失败", async () => {
		const convID = "conv-ack-fail";
		seedConversation(convID);
		mocks.socket = {
			isConnected: () => true,
			emitAck: () => Promise.reject(new Error("ack timeout")),
		};

		useDirectMessageStore.getState().sendDirect(convID, "hello");
		const nonce = useDirectMessageStore.getState().pmMessages[convID]?.[0]
			?.uuid as string;
		useDirectMessageStore.getState().handlePrivateNew({
			uuid: "server-uuid-1",
			author_id: "admin",
			author_name: "管理员",
			author_avatar: "",
			content: "hello",
			deleted: false,
			created_at: new Date().toISOString(),
			conversation_id: convID,
			target_identity: "bob",
			client_nonce: nonce,
		} as never);
		await flushMicrotasks();

		const list = useDirectMessageStore.getState().pmMessages[convID] ?? [];
		expect(list.some((m) => m.uuid === "server-uuid-1")).toBe(true);
		expect(
			list.find((m) => m.uuid === "server-uuid-1")?._status,
		).toBeUndefined();
	});

	it("真实失败且 created 未到：消息保留并标记失败态，不自动删除", async () => {
		const convID = "conv-real-fail";
		seedConversation(convID);
		mocks.socket = {
			isConnected: () => true,
			emitAck: () => Promise.reject(new Error("ack error")),
		};

		useDirectMessageStore.getState().sendDirect(convID, "hi");
		await flushMicrotasks();

		const list = useDirectMessageStore.getState().pmMessages[convID] ?? [];
		expect(list).toHaveLength(1);
		expect(list[0]?._status).toBe("failed");
		expect(list[0]?._error).toBeTruthy();
	});

	it("重试失败消息：复用原 nonce 重新发送，状态回到 pending", async () => {
		const convID = "conv-retry";
		seedConversation(convID);
		const emitAck = vi.fn((..._args: unknown[]) =>
			Promise.reject(new Error("first fail")),
		);
		mocks.socket = { isConnected: () => true, emitAck };

		useDirectMessageStore.getState().sendDirect(convID, "hi");
		await flushMicrotasks();
		const failed = useDirectMessageStore.getState().pmMessages[convID]?.[0];
		expect(failed?._status).toBe("failed");
		const nonce = failed?.client_nonce as string;

		emitAck.mockImplementation(() => new Promise(() => {}));
		useDirectMessageStore.getState().retryDirect(convID, failed?.uuid ?? "");

		const retried = useDirectMessageStore.getState().pmMessages[convID]?.[0];
		expect(retried?._status).toBe("pending");
		expect(retried?._error).toBeUndefined();
		expect(emitAck).toHaveBeenCalledTimes(2);
		const retryArgs = emitAck.mock.calls[1]?.[1] as
			| { client_nonce?: string }
			| undefined;
		expect(retryArgs?.client_nonce).toBe(nonce);
	});

	it("用户主动删除失败消息：dismissFailed 只移除该条", async () => {
		const convID = "conv-dismiss";
		seedConversation(convID);
		mocks.socket = {
			isConnected: () => true,
			emitAck: () => Promise.reject(new Error("boom")),
		};

		useDirectMessageStore.getState().sendDirect(convID, "yo");
		await flushMicrotasks();
		const uuid = useDirectMessageStore.getState().pmMessages[convID]?.[0]
			?.uuid as string;
		useDirectMessageStore.getState().dismissFailed(convID, uuid);

		expect(useDirectMessageStore.getState().pmMessages[convID]).toHaveLength(0);
	});
});
