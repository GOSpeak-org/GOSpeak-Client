import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrivateMessageDTO } from "@gospeak/api-client/conversation";

const h = vi.hoisted(() => ({
	messages: [] as (PrivateMessageDTO & { _status?: string; _error?: string })[],
	retryDirect: vi.fn(),
	dismissFailed: vi.fn(),
}));

vi.mock("@/stores/directMessageStore", () => ({
	useDirectMessageStore: (selector: (s: unknown) => unknown) =>
		selector({
			activeConversationID: "conv-1",
			conversations: [
				{
					conversation_id: "conv-1",
					other_identity: "bob",
					other_display_name: "Bob",
					other_avatar: "",
					last_content: "",
					last_sender_identity: "",
					last_message_at: 0,
					unread_count: 0,
				},
			],
			pmMessages: { "conv-1": h.messages },
			loadingMessages: {},
		}),
	directMessageStore: {
		sendDirect: vi.fn(),
		retryDirect: h.retryDirect,
		dismissFailed: h.dismissFailed,
	},
}));
vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: () => ({
		getVirtualItems: () =>
			Array.from({ length: h.messages.length * 2 }, (_, index) => ({
				index,
				key: index,
				start: index * 72,
			})),
		getTotalSize: () => h.messages.length * 72,
		measureElement: vi.fn(),
		scrollToIndex: vi.fn(),
	}),
}));

import ChatWindow from "./chatWindow";

afterEach(() => {
	cleanup();
	h.messages = [];
	h.retryDirect.mockClear();
	h.dismissFailed.mockClear();
});

describe("ChatWindow 私聊失败态", () => {
	it("失败消息显示红色提示并提供重试与删除", () => {
		h.messages = [
			{
				uuid: "msg-1",
				author_id: "admin",
				author_name: "管理员",
				author_avatar: "",
				content: "hello",
				deleted: false,
				created_at: "2026-12-04T10:00:00Z",
				conversation_id: "conv-1",
				_status: "failed",
				_error: "网络异常",
			},
		];

		render(<ChatWindow />);

		expect(screen.getByText(/网络异常/)).toBeTruthy();
		const retry = screen.getByRole("button", { name: "重试" });
		const remove = screen.getByRole("button", { name: "删除" });
		fireEvent.click(retry);
		expect(h.retryDirect).toHaveBeenCalledWith("conv-1", "msg-1");
		fireEvent.click(remove);
		expect(h.dismissFailed).toHaveBeenCalledWith("conv-1", "msg-1");
	});
});
