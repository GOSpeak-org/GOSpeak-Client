import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	listConversations: vi.fn(async () => [] as unknown[]),
	sendDirectMessage: vi.fn(async () => ({}) as Record<string, unknown>),
	markConversationRead: vi.fn(async () => undefined),
	getConversationMessages: vi.fn(async () => ({ messages: [] })),
	getCachedConversations: vi.fn(async () => [] as unknown[]),
	setCachedConversations: vi.fn(async () => undefined),
	appendCachedMessages: vi.fn(async () => undefined),
	toastError: vi.fn(),
}));

vi.mock("@gospeak/api-client/conversation", () => ({
	listConversations: mocks.listConversations,
	sendDirectMessage: mocks.sendDirectMessage,
	getConversationMessages: mocks.getConversationMessages,
	markConversationRead: mocks.markConversationRead,
}));
vi.mock("@gospeak/api-client/message", () => ({ listMessages: vi.fn() }));
vi.mock("@/utils/idb-cache", () => ({
	chatCache: {
		getConversations: mocks.getCachedConversations,
		setConversations: mocks.setCachedConversations,
		getMessages: vi.fn(async () => []),
		appendMessages: mocks.appendCachedMessages,
		renameConversation: vi.fn(async () => undefined),
	},
}));
vi.mock("@gospeak/components", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/stores/userStore", () => ({
	useUserStore: {
		getState: () => ({
			user: { id: 1, uuid: "u1", name: "admin", display_name: "管理员" },
		}),
	},
}));
vi.mock("@/stores/socketStore", () => ({
	socketStore: { getSocket: () => null, currentDomainUUID: () => null },
	setPrivateNewHandler: vi.fn(),
	setMessageCreatedHandler: vi.fn(),
}));

import {
	directMessageStore,
	useDirectMessageStore,
} from "./directMessageStore";

interface Conversation {
	conversation_id: string;
	other_identity: string;
	other_display_name: string;
	other_avatar: string;
	last_content: string;
	last_sender_identity: string;
	last_message_at: number;
	unread_count: number;
}

function conversation(id: string): Conversation {
	return {
		conversation_id: id,
		other_identity: `user-${id}`,
		other_display_name: `用户 ${id}`,
		other_avatar: "",
		last_content: "",
		last_sender_identity: "",
		last_message_at: 0,
		unread_count: 0,
	};
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

beforeEach(() => {
	vi.clearAllMocks();
	useDirectMessageStore.setState({
		conversations: [],
		pmMessages: {},
		activeConversationID: null,
		loadingMessages: {},
		loadingList: false,
	});
});

describe("directMessageStore.loadConversations", () => {
	it("keeps the previous list and resets loadingList when the request fails", async () => {
		const previous = [conversation("c1")] as never[];
		useDirectMessageStore.setState({
			conversations: previous,
			loadingList: false,
		});
		mocks.listConversations.mockRejectedValueOnce(new Error("network down"));

		// 调用方全是 void loadConversations()：这里即使失败也必须 resolve，
		// 否则就是一条未处理的 Promise 拒绝。
		await expect(
			directMessageStore.loadConversations(),
		).resolves.toBeUndefined();

		const state = useDirectMessageStore.getState();
		expect(state.conversations).toEqual(previous);
		expect(state.loadingList).toBe(false);
	});

	it("lets only the newest request write the list and clear loadingList", async () => {
		const first = deferred<unknown[]>();
		const second = deferred<unknown[]>();
		mocks.listConversations
			.mockImplementationOnce(() => first.promise)
			.mockImplementationOnce(() => second.promise);

		const firstLoad = directMessageStore.loadConversations();
		await vi.waitFor(() =>
			expect(mocks.listConversations).toHaveBeenCalledTimes(1),
		);

		const secondLoad = directMessageStore.loadConversations();
		await vi.waitFor(() =>
			expect(mocks.listConversations).toHaveBeenCalledTimes(2),
		);
		expect(useDirectMessageStore.getState().loadingList).toBe(true);

		// 先发出的请求后返回：不得写入旧列表，也不得提前收掉 loading
		first.resolve([conversation("old")]);
		await firstLoad;
		expect(useDirectMessageStore.getState().conversations).toEqual([]);
		expect(useDirectMessageStore.getState().loadingList).toBe(true);

		second.resolve([conversation("new")]);
		await secondLoad;
		expect(useDirectMessageStore.getState().conversations).toEqual([
			conversation("new"),
		]);
		expect(useDirectMessageStore.getState().loadingList).toBe(false);
	});

	it("coalesces calls issued in the same tick into the newest network request", async () => {
		const pending = deferred<unknown[]>();
		mocks.listConversations.mockImplementationOnce(() => pending.promise);

		const firstLoad = directMessageStore.loadConversations();
		const secondLoad = directMessageStore.loadConversations();
		await vi.waitFor(() =>
			expect(mocks.listConversations).toHaveBeenCalledTimes(1),
		);

		pending.resolve([conversation("only")]);
		await Promise.all([firstLoad, secondLoad]);

		expect(useDirectMessageStore.getState().conversations).toEqual([
			conversation("only"),
		]);
		expect(useDirectMessageStore.getState().loadingList).toBe(false);
	});

	it("hydrates from the cache before the network list arrives", async () => {
		const pending = deferred<unknown[]>();
		mocks.getCachedConversations.mockResolvedValueOnce([
			conversation("cached"),
		]);
		mocks.listConversations.mockImplementationOnce(() => pending.promise);

		const load = directMessageStore.loadConversations();
		await vi.waitFor(() => {
			expect(useDirectMessageStore.getState().conversations).toEqual([
				conversation("cached"),
			]);
		});
		expect(useDirectMessageStore.getState().loadingList).toBe(true);

		pending.resolve([conversation("fresh")]);
		await load;
		expect(useDirectMessageStore.getState().conversations).toEqual([
			conversation("fresh"),
		]);
		expect(useDirectMessageStore.getState().loadingList).toBe(false);
	});

	it("still refreshes from the network when the cache read fails", async () => {
		const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
		mocks.getCachedConversations.mockRejectedValueOnce(
			new Error("indexeddb blocked"),
		);
		mocks.listConversations.mockResolvedValueOnce([conversation("fresh")]);

		await directMessageStore.loadConversations();

		expect(useDirectMessageStore.getState().conversations).toEqual([
			conversation("fresh"),
		]);
		expect(useDirectMessageStore.getState().loadingList).toBe(false);
		expect(consoleWarn).toHaveBeenCalledWith(
			"[directMessage] read cached conversations failed",
			expect.any(Error),
		);
		consoleWarn.mockRestore();
	});
});

describe("directMessageStore 私聊到达合并与缓存预热边界", () => {
	const liveMessage = (convID: string, uuid: string) => ({
		uuid,
		author_id: "bob",
		author_name: "Bob",
		author_avatar: "",
		content: `msg ${uuid}`,
		deleted: false,
		created_at: "2026-12-24T00:00:00Z",
		conversation_id: convID,
		target_identity: "admin",
	});

	it("内存已有会话列表时，不用旧缓存覆盖（避免未读回跳）", async () => {
		const pending = deferred<unknown[]>();
		const local = { ...conversation("c1"), unread_count: 3 };
		useDirectMessageStore.setState({ conversations: [local] as never });
		mocks.getCachedConversations.mockResolvedValueOnce([
			{ ...conversation("c1"), unread_count: 0 },
		]);
		mocks.listConversations.mockImplementationOnce(() => pending.promise);

		const load = directMessageStore.loadConversations();
		await vi.waitFor(() =>
			expect(mocks.listConversations).toHaveBeenCalledTimes(1),
		);
		// 缓存已读完，但内存里的未读 3 不能被旧缓存抹成 0
		expect(useDirectMessageStore.getState().conversations).toEqual([local]);

		pending.resolve([{ ...conversation("c1"), unread_count: 5 }]);
		await load;
		expect(
			useDirectMessageStore.getState().conversations[0]?.unread_count,
		).toBe(5);
	});

	it("短时间多条私聊只触发一次列表刷新与一次已读上报", async () => {
		vi.useFakeTimers();
		try {
			useDirectMessageStore.setState({
				conversations: [conversation("conv-1")] as never,
				activeConversationID: "conv-1",
			});
			useDirectMessageStore
				.getState()
				.handlePrivateNew(liveMessage("conv-1", "m1") as never);
			useDirectMessageStore
				.getState()
				.handlePrivateNew(liveMessage("conv-1", "m2") as never);
			expect(mocks.listConversations).not.toHaveBeenCalled();
			expect(mocks.markConversationRead).not.toHaveBeenCalled();

			// 500ms 覆盖列表刷新(400ms)与消息缓存写入(500ms)两个合并窗口，避免遗留挂起定时器
			await vi.advanceTimersByTimeAsync(500);
			await vi.waitFor(() =>
				expect(mocks.listConversations).toHaveBeenCalledTimes(1),
			);
			expect(mocks.markConversationRead).toHaveBeenCalledTimes(1);
			expect(mocks.markConversationRead).toHaveBeenCalledWith("conv-1");
		} finally {
			vi.useRealTimers();
		}
	});

	it("实时收到的私聊合并写入消息缓存（窗口内同一会话一次事务）", async () => {
		vi.useFakeTimers();
		try {
			useDirectMessageStore.setState({
				conversations: [conversation("conv-1")] as never,
				activeConversationID: null,
			});
			useDirectMessageStore
				.getState()
				.handlePrivateNew(liveMessage("conv-1", "m-cache-1") as never);
			useDirectMessageStore
				.getState()
				.handlePrivateNew(liveMessage("conv-1", "m-cache-2") as never);
			expect(mocks.appendCachedMessages).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(500);
			expect(mocks.appendCachedMessages).toHaveBeenCalledTimes(1);
			const [convID, cached] = mocks.appendCachedMessages.mock
				.calls[0] as unknown as [string, Array<{ id: string }>];
			expect(convID).toBe("conv-1");
			expect(cached.map((m) => m.id)).toEqual(["m-cache-1", "m-cache-2"]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("切会话时立刻 flush 合并窗口里的已读上报", async () => {
		vi.useFakeTimers();
		try {
			useDirectMessageStore.setState({
				conversations: [
					conversation("conv-1"),
					conversation("conv-2"),
				] as never,
				activeConversationID: "conv-1",
			});
			useDirectMessageStore
				.getState()
				.handlePrivateNew(liveMessage("conv-1", "m3") as never);
			expect(mocks.markConversationRead).not.toHaveBeenCalled();

			await useDirectMessageStore.getState().selectConversation("conv-2");
			expect(mocks.markConversationRead).toHaveBeenCalledWith("conv-1");
		} finally {
			vi.useRealTimers();
		}
	});
});
