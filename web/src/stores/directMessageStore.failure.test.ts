import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	listConversations: vi.fn(async () => []),
	getConversationMessages: vi.fn(async () => ({ messages: [] })),
	markConversationRead: vi.fn(async () => {}),
	sendDirectMessage: vi.fn(),
	toastError: vi.fn(),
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
		setConversations: vi.fn(async () => {}),
		getMessages: vi.fn(async () => []),
		appendMessages: vi.fn(async () => {}),
		renameConversation: vi.fn(async () => {}),
	},
}));
vi.mock("@gospeak/components", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/stores/userStore", () => ({
	useUserStore: {
		getState: () => ({
			user: {
				uuid: "u1",
				name: "admin",
				display_name: "管理员",
				avatar: "",
			},
		}),
	},
}));
vi.mock("@/stores/socketStore", () => ({
	socketStore: {
		getSocket: () => mocks.socket,
		currentDomainUUID: () => null,
	},
	setPrivateNewHandler: vi.fn(),
}));

import { useDirectMessageStore } from "./directMessageStore";

function seedConversation(convID = "conv-1") {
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

beforeEach(() => {
	vi.clearAllMocks();
	vi.useRealTimers();
	mocks.socket = null;
	mocks.sendDirectMessage.mockReset();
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

describe("私聊发送失败留存", () => {
	it("ACK 失败后消息仍在，且标记 _status=failed 与 _error", async () => {
		seedConversation();
		mocks.socket = {
			isConnected: () => true,
			emitAck: () => Promise.reject(new Error("ack failed")),
		};

		useDirectMessageStore.getState().sendDirect("conv-1", "hello");
		await vi.waitFor(() => {
			const msg = useDirectMessageStore.getState().pmMessages["conv-1"]?.[0];
			expect(msg?._status).toBe("failed");
		});

		const list = useDirectMessageStore.getState().pmMessages["conv-1"] ?? [];
		expect(list).toHaveLength(1);
		expect(list[0]?._error).toBeTruthy();
	});

	it("HTTP 兜底失败后消息仍在，且标记 _status=failed", async () => {
		seedConversation();
		mocks.sendDirectMessage.mockRejectedValueOnce(new Error("offline"));

		useDirectMessageStore.getState().sendDirect("conv-1", "hello");
		await vi.waitFor(() => {
			const msg = useDirectMessageStore.getState().pmMessages["conv-1"]?.[0];
			expect(msg?._status).toBe("failed");
		});

		const list = useDirectMessageStore.getState().pmMessages["conv-1"] ?? [];
		expect(list).toHaveLength(1);
		expect(list[0]?._error).toBeTruthy();
	});

	it("失败消息不会被 15s 定时器自动删除", async () => {
		vi.useFakeTimers();
		try {
			seedConversation();
			mocks.socket = {
				isConnected: () => true,
				emitAck: () => Promise.reject(new Error("ack failed")),
			};

			useDirectMessageStore.getState().sendDirect("conv-1", "hello");
			await Promise.resolve();
			await Promise.resolve();
			vi.advanceTimersByTime(15_001);

			const list = useDirectMessageStore.getState().pmMessages["conv-1"] ?? [];
			expect(list).toHaveLength(1);
			expect(list[0]?._status).toBe("failed");
		} finally {
			vi.useRealTimers();
		}
	});
});
