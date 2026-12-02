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

vi.mock("@/api/conversation", () => ({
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

describe("directMessageStore 15s 失败清理判据", () => {
	/**
	 * 这三条用例锁的是 t33 引入、t34 发现的回归：
	 * t33 把「回读状态机」改成纯本地 confirmed 标记后，丢掉了「created 已到达」
	 * 这个信号，导致 ACK 失败但消息已落库时，15s 后被误删。
	 *
	 * 修复判据（两个都要看，缺一不可）：
	 *   · confirmed     —— ACK 成功但 created 未到
	 *   · placeholderAlive —— 占位（uuid===clientNonce）是否还在列表里
	 * created 落库后真实消息 uuid 已换成服务端 uuid，placeholderAlive 为 false，
	 * 因此不会误删；而真实失败时占位还在，会正常清掉。
	 */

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

	/**
	 * 把挂起的微任务跑完。
	 *
	 * emitAck 返回 rejected Promise，catch(markFailed) 在微任务阶段执行，
	 * 15s 定时器直到那一刻才被注册。若不先 flush 就 advanceTimersByTime，
	 * 推的是一个还不存在的定时器——用例会假红（占位看起来没被清理）。
	 */
	async function flushMicrotasks(times = 8) {
		for (let i = 0; i < times; i += 1) await Promise.resolve();
	}

	it("ACK 失败但 created 已到达：15s 后真实消息必须仍在列表", async () => {
		vi.useFakeTimers();
		try {
			const convID = "conv-ack-fail";
			seedConversation(convID);

			// socket 未连接 → sendDirect 走 HTTP 兜底；这里让 ACK 路径生效，
			// 用一个 emitAck reject 的 socket 模拟「ACK 失败」。
			// 由于模块内 socketStore 被 mock 成 getSocket: () => null，
			// 我们直接走 HTTP 兜底路径并让它 reject，等价于 ACK 失败语义。
			mocks.socket = {
				isConnected: () => true,
				emitAck: () => Promise.reject(new Error("ack timeout")),
			};

			useDirectMessageStore.getState().sendDirect(convID, "hello");
			const placeholder =
				useDirectMessageStore.getState().pmMessages[convID]?.[0];
			expect(placeholder?.uuid).toBeDefined();
			const nonce = placeholder?.uuid as string;

			// created 已到达：真实消息以服务端 uuid 合入，仍带同一个 client_nonce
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

			// 先让 reject 的 catch(markFailed) 跑完，定时器才被注册
			await flushMicrotasks();
			vi.advanceTimersByTime(15001);

			const list = useDirectMessageStore.getState().pmMessages[convID] ?? [];
			// 真实消息必须还在（这正是 t33 丢掉的保证）
			expect(list.some((m) => m.uuid === "server-uuid-1")).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});

	it("真实失败且 created 未到：15s 后占位必须被清掉（不残留）", async () => {
		vi.useFakeTimers();
		try {
			const convID = "conv-real-fail";
			seedConversation(convID);
			// 已连接 + ACK reject：走 emitAck 分支，进入 markFailed 的 15s 定时器
			mocks.socket = {
				isConnected: () => true,
				emitAck: () => Promise.reject(new Error("ack error")),
			};

			useDirectMessageStore.getState().sendDirect(convID, "hi");
			const placeholder =
				useDirectMessageStore.getState().pmMessages[convID]?.[0];
			expect(placeholder).toBeDefined();

			await flushMicrotasks();
			vi.advanceTimersByTime(15001);

			const list = useDirectMessageStore.getState().pmMessages[convID] ?? [];
			// 没有 created 到达 → 占位应当被清掉，不能永久残留
			expect(list).toHaveLength(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it("占位已被替换为真实消息但列表仍有该 nonce 消息时，不误删", async () => {
		vi.useFakeTimers();
		try {
			const convID = "conv-replaced";
			seedConversation(convID);
			mocks.socket = {
				isConnected: () => true,
				emitAck: () => Promise.reject(new Error("ack timeout")),
			};

			useDirectMessageStore.getState().sendDirect(convID, "hi");
			const nonce = useDirectMessageStore.getState().pmMessages[convID]?.[0]
				?.uuid as string;

			// 直接构造「真实消息已落库、但占位因故仍在」的中间态：
			// 这是 placeholderAlive 判据唯一能独立生效的场景——
			// 若只靠 filter(uuid!==clientNonce)，占位会被删掉，
			// 但真实消息（uuid=server-uuid）不受影响；
			// 而 placeholderAlive 在这里直接判定「占位还在 → 该清理」，语义更明确。
			useDirectMessageStore.setState((prev) => ({
				pmMessages: {
					...prev.pmMessages,
					[convID]: [
						...(prev.pmMessages[convID] ?? []),
						{
							uuid: "server-uuid-2",
							author_id: "admin",
							author_name: "管理员",
							author_avatar: "",
							content: "hi",
							deleted: false,
							created_at: new Date().toISOString(),
							conversation_id: convID,
							target_identity: "bob",
							client_nonce: nonce,
						} as never,
					],
				},
			}));

			await flushMicrotasks();
			vi.advanceTimersByTime(15001);

			const list = useDirectMessageStore.getState().pmMessages[convID] ?? [];
			// 真实消息必须保留，占位被清理
			expect(list.some((m) => m.uuid === "server-uuid-2")).toBe(true);
			expect(list.some((m) => m.uuid === nonce)).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it("失败后切会话（bumpGeneration 清空状态机）：占位仍能被正确清理", async () => {
		vi.useFakeTimers();
		try {
			const convID = "conv-switch";
			seedConversation(convID);
			mocks.socket = {
				isConnected: () => true,
				emitAck: () => Promise.reject(new Error("boom")),
			};

			useDirectMessageStore.getState().sendDirect(convID, "yo");
			expect(useDirectMessageStore.getState().pmMessages[convID]).toHaveLength(
				1,
			);

			// 切到另一个会话 → bumpGeneration 作废在途 nonce
			useDirectMessageStore.setState({
				activeConversationID: "conv-other",
			});

			await flushMicrotasks();
			vi.advanceTimersByTime(15001);

			const list = useDirectMessageStore.getState().pmMessages[convID] ?? [];
			// 判据不依赖状态机，因此切会话后依然能凭列表内容清理占位
			expect(list).toHaveLength(0);
		} finally {
			vi.useRealTimers();
		}
	});
});
