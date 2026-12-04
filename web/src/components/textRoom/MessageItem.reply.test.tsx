import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MessageDTO } from "@/types/message";
import MessageItem from "./MessageItem";

const mocks = vi.hoisted(() => ({
	messages: vi.fn(() => [] as unknown[]),
}));

vi.mock("@/stores/textRoomStore", () => ({
	textRoomStore: {
		messages: mocks.messages,
		retryMessage: vi.fn(),
		deleteMessage: vi.fn(),
	},
	useTextRoomStore: Object.assign(
		(selector: (s: { messages: unknown[] }) => unknown) =>
			selector({ messages: [] }),
		{ setState: vi.fn() },
	),
}));

vi.mock("@/stores/userStore", () => ({
	useUserStore: (selector: (s: { user: { name: string } }) => unknown) =>
		selector({ user: { name: "alice" } }),
}));

vi.mock("./MarkdownText", () => ({
	default: ({ text }: { text: string }) => <div>{text}</div>,
}));
vi.mock("./ReactionBar", () => ({ default: () => null }));
vi.mock("@/components/common/avatar", () => ({ default: () => null }));
vi.mock("@/components/common/ConfirmModal", () => ({ default: () => null }));

const parent: MessageDTO = {
	uuid: "p-1",
	room_uuid: "r-1",
	author_id: "bob",
	author_uuid: "u-bob",
	author_name: "Bob",
	author_avatar: "",
	content: "原始消息",
	deleted: false,
	created_at: "2026-01-01T00:00:00.000Z",
};

const reply: MessageDTO = {
	...parent,
	uuid: "c-1",
	author_id: "alice",
	author_uuid: "u-alice",
	author_name: "Alice",
	content: "回复内容",
	reply_to: "p-1",
	created_at: "2026-01-01T01:00:00.000Z",
};

afterEach(() => {
	cleanup();
	mocks.messages.mockClear();
});

describe("MessageItem 回复引用", () => {
	it("引用从传入的 Map 解析，不逐行查询 textRoomStore.messages()", () => {
		render(
			<MessageItem
				msg={reply}
				coarsePointer={false}
				messageByUuid={new Map([["p-1", parent]])}
			/>,
		);

		expect(screen.getByText("Bob")).toBeTruthy();
		expect(screen.getByText("原始消息")).toBeTruthy();
		expect(mocks.messages).not.toHaveBeenCalled();
	});

	it("引用目标不在传入列表里时不渲染引用条，也不回退查 store", () => {
		render(
			<MessageItem
				msg={reply}
				coarsePointer={false}
				messageByUuid={new Map()}
			/>,
		);

		expect(screen.queryByText("原始消息")).toBeNull();
		expect(mocks.messages).not.toHaveBeenCalled();
	});
});
