import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
	PrivateMessageDTO,
	ConversationDTO,
} from "@gospeak/api-client/conversation";

const mocks = vi.hoisted(() => ({
	messages: [] as PrivateMessageDTO[],
	activeConversationID: "conv-1" as string | null,
	loadingMessages: {} as Record<string, boolean>,
	scrollToIndex: vi.fn(),
}));

const conversation: ConversationDTO = {
	conversation_id: "conv-1",
	other_identity: "bob",
	other_display_name: "Bob",
	other_avatar: "",
	last_content: "hello",
	last_sender_identity: "bob",
	last_message_at: 0,
	unread_count: 0,
};

vi.mock("@/stores/directMessageStore", () => ({
	useDirectMessageStore: (selector: (s: unknown) => unknown) =>
		selector({
			activeConversationID: mocks.activeConversationID,
			conversations: [conversation],
			pmMessages: mocks.activeConversationID
				? { [mocks.activeConversationID]: mocks.messages }
				: {},
			loadingMessages: mocks.loadingMessages,
		}),
	directMessageStore: { sendDirect: vi.fn() },
}));
vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: () => ({
		getVirtualItems: () =>
			Array.from({ length: mocks.messages.length * 2 }, (_, index) => ({
				index,
				key: index,
				start: index * 72,
			})),
		getTotalSize: () => mocks.messages.length * 72,
		measureElement: vi.fn(),
		scrollToIndex: mocks.scrollToIndex,
	}),
}));

import ChatWindow from "./chatWindow";

afterEach(() => {
	cleanup();
	mocks.messages = [];
	mocks.activeConversationID = "conv-1";
	mocks.loadingMessages = {};
	mocks.scrollToIndex.mockReset();
});

describe("ChatWindow private messages", () => {
	it("renders the message author's avatar image", () => {
		mocks.messages = [
			{
				uuid: "msg-1",
				author_id: "bob",
				author_name: "Bob",
				author_avatar: "/uploads/bob.png",
				content: "hello",
				deleted: false,
				created_at: "2026-11-20T10:00:00Z",
				conversation_id: "conv-1",
			},
		];

		render(<ChatWindow />);

		// 标题栏也有对方头像（频道首字母回落），这里要确认消息行渲染了真实头像图片
		const avatars = screen.getAllByRole("img", { name: "Bob" });
		const image = avatars.find((el) => el.tagName === "IMG");
		expect(image?.getAttribute("src")).toBe("/uploads/bob.png");
	});

	it("切换加载时滚动容器保持挂载，并使用聊天专用骨架", () => {
		mocks.messages = [];
		mocks.loadingMessages = { "conv-1": true };

		const { container } = render(<ChatWindow />);

		expect(container.querySelector(".ds-scroll")).toBeTruthy();
		expect(
			container.querySelector('[data-skeleton="chat-messages"]'),
		).toBeTruthy();
		expect(container.querySelector('[data-skeleton="list"]')).toBeNull();
	});

	it("切到有消息的会话时同步滚到底，不延迟到下一帧", () => {
		mocks.messages = [
			{
				uuid: "msg-1",
				author_id: "bob",
				author_name: "Bob",
				author_avatar: "",
				content: "hello",
				deleted: false,
				created_at: "2026-11-20T10:00:00Z",
				conversation_id: "conv-1",
			},
		];

		render(<ChatWindow />);

		expect(mocks.scrollToIndex).toHaveBeenCalledTimes(1);
		expect(mocks.scrollToIndex).toHaveBeenCalledWith(1, { align: "end" });
	});

	it("同作者连续消息合并为续行，换天重新显示名字", () => {
		const day1 = new Date(2026, 0, 2, 9, 5).toISOString();
		const day2 = new Date(2026, 0, 3, 9, 5).toISOString();
		mocks.messages = [
			{
				uuid: "msg-1",
				author_id: "bob",
				author_name: "Bob",
				content: "第一条",
				deleted: false,
				created_at: day1,
				conversation_id: "conv-1",
			},
			{
				uuid: "msg-2",
				author_id: "bob",
				author_name: "Bob",
				content: "续行",
				deleted: false,
				created_at: day1,
				conversation_id: "conv-1",
			},
			{
				uuid: "msg-3",
				author_id: "bob",
				author_name: "Bob",
				content: "次日",
				deleted: false,
				created_at: day2,
				conversation_id: "conv-1",
			},
		];

		render(<ChatWindow />);

		expect(screen.getByText("续行")).toBeTruthy();
		// 标题栏 1 次 + 第一天的首条 1 次 + 跨天后首条 1 次（续行不重复名字）
		expect(screen.getAllByText("Bob").length).toBe(3);
	});

	it("每条消息（含续行）右下角显示 HH:mm", () => {
		const at = new Date(2026, 0, 2, 9, 5).toISOString();
		const base = {
			author_id: "bob",
			author_name: "Bob",
			deleted: false,
			created_at: at,
			conversation_id: "conv-1",
		};
		mocks.messages = [
			{ ...base, uuid: "msg-1", content: "第一条" },
			{ ...base, uuid: "msg-2", content: "续行" },
		];

		render(<ChatWindow />);

		expect(screen.getAllByText("09:05").length).toBe(2);
	});
});

describe("ChatWindow members toggle", () => {
	it("传入 onToggleMembers 时在会话顶栏渲染成员开关并回调", () => {
		const onToggleMembers = vi.fn();
		render(
			<ChatWindow membersOpen={false} onToggleMembers={onToggleMembers} />,
		);

		const toggle = screen.getByRole("button", { name: "显示成员列表" });
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		toggle.click();
		expect(onToggleMembers).toHaveBeenCalledTimes(1);
	});

	it("空态顶栏也渲染成员开关；未传时不渲染（移动端不受影响）", () => {
		const onToggleMembers = vi.fn();
		mocks.activeConversationID = null;
		const { unmount } = render(
			<ChatWindow membersOpen onToggleMembers={onToggleMembers} />,
		);
		expect(
			screen
				.getByRole("button", { name: "显示成员列表" })
				.getAttribute("aria-expanded"),
		).toBe("true");
		unmount();

		render(<ChatWindow />);
		expect(screen.queryByRole("button", { name: "显示成员列表" })).toBeNull();
	});
});
