import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	listConversations: vi.fn(async () => [] as unknown[]),
	sendDirectMessage: vi.fn(async () => ({}) as Record<string, unknown>),
	markConversationRead: vi.fn(async () => undefined),
	getConversationMessages: vi.fn(async () => ({ messages: [] })),
	getCachedConversations: vi.fn(async () => [] as unknown[]),
	setCachedConversations: vi.fn(async () => undefined),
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
		appendMessages: vi.fn(async () => undefined),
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
