import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getConversationMessages: vi.fn(async () => ({ messages: [] })),
	markConversationRead: vi.fn(async () => undefined),
	cacheGetMessages: vi.fn(async () => [] as unknown[]),
}));

vi.mock("@gospeak/api-client/conversation", () => ({
	listConversations: vi.fn(async () => []),
	getConversationMessages: mocks.getConversationMessages,
	markConversationRead: mocks.markConversationRead,
	sendDirectMessage: vi.fn(async () => ({})),
}));
vi.mock("@gospeak/api-client/message", () => ({ listMessages: vi.fn() }));
vi.mock("@/utils/idb-cache", () => ({
	chatCache: {
		getConversations: vi.fn(async () => []),
		setConversations: vi.fn(async () => undefined),
		getMessages: mocks.cacheGetMessages,
		appendMessages: vi.fn(async () => undefined),
		renameConversation: vi.fn(async () => undefined),
	},
}));
vi.mock("@gospeak/components", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/stores/userStore", () => ({
	useUserStore: {
		getState: () => ({
			user: {
				id: 1,
				uuid: "u1",
				name: "admin",
				display_name: "管理员",
				avatar: "/uploads/me.png",
				role: "admin",
			},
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

beforeEach(() => {
	vi.clearAllMocks();
	useDirectMessageStore.setState({
		conversations: [],
		pmMessages: {},
		activeConversationID: null,
		loadingMessages: {},
	});
});

describe("directMessageStore local conversation", () => {
	it("keeps the peer avatar when starting a local conversation", async () => {
		await directMessageStore.startConversation(
			"admin",
			"管理员",
			"/uploads/avatars/admin.png",
		);

		expect(
			useDirectMessageStore.getState().conversations[0]?.other_avatar,
		).toBe("/uploads/avatars/admin.png");
	});

	it("does not request server history for a local placeholder conversation", async () => {
		await directMessageStore.startConversation("admin", "管理员", "");
		await directMessageStore.selectConversation("pm_admin");

		expect(mocks.getConversationMessages).not.toHaveBeenCalled();
		expect(mocks.markConversationRead).not.toHaveBeenCalled();
		expect(useDirectMessageStore.getState().loadingMessages.pm_admin).toBe(
			false,
		);
	});

	it("carries author info on optimistic private messages", async () => {
		await directMessageStore.startConversation("bob", "Bob", "");
		directMessageStore.sendDirect("pm_bob", "hello");

		const msg = useDirectMessageStore.getState().pmMessages.pm_bob?.[0];
		expect(msg?.author_avatar).toBe("/uploads/me.png");
		expect(msg?.author_name).toBe("管理员");
	});
});
