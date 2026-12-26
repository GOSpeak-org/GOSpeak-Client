import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConversationDTO } from "@gospeak/api-client/conversation";

const mocks = vi.hoisted(() => ({
	conversations: [] as ConversationDTO[],
}));

vi.mock("@/stores/directMessageStore", () => ({
	useDirectMessageStore: (selector: (s: unknown) => unknown) =>
		selector({
			conversations: mocks.conversations,
			activeConversationID: null,
			loadingList: false,
		}),
	directMessageStore: {
		loadConversations: vi.fn(),
		selectConversation: vi.fn(),
	},
}));
vi.mock("@/components/common/AsyncState", () => ({
	default: ({
		children,
		empty,
		emptyText,
	}: {
		children?: React.ReactNode;
		empty?: boolean;
		emptyText?: React.ReactNode;
	}) => <>{empty ? emptyText : children}</>,
}));
vi.mock("@gospeak/components", () => ({
	Badge: ({ count }: { count: number }) => <span>{count}</span>,
	Skeleton: () => <span data-skeleton />,
}));

import ConversationList from "./conversationList";

afterEach(() => {
	cleanup();
	mocks.conversations = [];
});

describe("ConversationList 会话搜索", () => {
	it("空态「去成员列表发起私聊」为 44px 方角按钮，不使用胶囊（M3）", () => {
		const onBrowseMembers = vi.fn();
		render(<ConversationList onBrowseMembers={onBrowseMembers} />);
		const btn = screen.getByRole("button", { name: "去成员列表发起私聊" });
		expect(btn.className).toContain("max-md:min-h-11");
		expect(btn.className).toContain("rounded-sm");
		expect(btn.className).not.toContain("rounded-full");
		expect(btn.className).not.toContain("underline");
		expect(btn.querySelector("svg")).toBeTruthy();
		fireEvent.click(btn);
		expect(onBrowseMembers).toHaveBeenCalled();
	});

	it.skip("会话搜索框使用表单控件圆角并在移动端达到 44px（搜索暂时停用）", () => {
		render(<ConversationList />);
		const label = screen.getByLabelText("搜索会话").closest("label");
		expect(label?.className).toContain("rounded-field");
		expect(label?.className).toContain("max-md:min-h-11");
	});

	const conversations = [
		{
			conversation_id: "conv-1",
			other_identity: "alice",
			other_display_name: "Alice",
			other_avatar: "",
			last_content: "明天联调的时间",
			last_sender_identity: "alice",
			last_message_at: 0,
			unread_count: 0,
		},
		{
			conversation_id: "conv-2",
			other_identity: "bob",
			other_display_name: "Bob",
			other_avatar: "",
			last_content: "收到，明天见",
			last_sender_identity: "bob",
			last_message_at: 0,
			unread_count: 0,
		},
	];

	it.skip("按名字或最近消息过滤会话，并可清除搜索（搜索暂时停用）", () => {
		mocks.conversations = conversations;
		render(<ConversationList />);

		const input = screen.getByLabelText("搜索会话");
		fireEvent.change(input, { target: { value: "联调" } });
		expect(screen.queryByText("Bob")).toBeNull();
		expect(screen.getByText("Alice")).toBeTruthy();

		fireEvent.change(input, { target: { value: "不存在" } });
		expect(screen.getByText("没有匹配的会话")).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "清除搜索" }));
		expect(screen.getByText("Bob")).toBeTruthy();
		expect(screen.getByText("Alice")).toBeTruthy();
	});

	it("标题栏显示会话总数", () => {
		mocks.conversations = conversations;
		render(<ConversationList />);
		expect(screen.getByText("2 个会话")).toBeTruthy();
	});
});

describe("ConversationList", () => {
	it("renders the peer avatar image instead of an initial", () => {
		mocks.conversations = [
			{
				conversation_id: "conv-1",
				other_identity: "admin",
				other_display_name: "管理员",
				other_avatar: "/uploads/avatars/admin.png",
				last_content: "hi",
				last_sender_identity: "admin",
				last_message_at: 0,
				unread_count: 0,
			},
		];

		render(<ConversationList />);

		const avatar = screen.getByRole("img", { name: "admin" });
		expect(avatar.tagName).toBe("IMG");
		expect(avatar.getAttribute("src")).toBe("/uploads/avatars/admin.png");
	});
});
