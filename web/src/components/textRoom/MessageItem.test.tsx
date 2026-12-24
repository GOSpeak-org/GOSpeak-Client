import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTextRoomStore } from "@/stores/textRoomStore";
import type { MessageDTO } from "@/types/message";
import MessageItem from "./MessageItem";

const userMock = vi.hoisted(() => ({
	user: {
		uuid: "u-alice",
		name: "alice",
		display_name: "Alice",
	} as Record<string, string>,
}));

vi.mock("@/stores/userStore", () => {
	// zustand hook 的双重身份：可直接调用（selector），也带 subscribe/getState
	const useUserStore = Object.assign(
		(sel: (s: unknown) => unknown) => sel({ user: userMock.user }),
		{
			subscribe: () => () => {},
			getState: () => ({ user: userMock.user }),
		},
	);
	return { useUserStore };
});

const msg: MessageDTO = {
	uuid: "m-1",
	room_uuid: "r-1",
	author_id: "alice",
	author_uuid: "u-alice",
	author_name: "Alice",
	author_avatar: "",
	content: "hello",
	deleted: false,
	created_at: new Date().toISOString(),
};

function actionBarOf(name: string): HTMLElement {
	const button = screen.getByRole("button", { name });
	const bar = button.parentElement;
	if (!bar) throw new Error("action bar not found");
	return bar;
}

describe("MessageItem 操作条", () => {
	afterEach(() => {
		cleanup();
	});

	it("触屏上是常驻入口：点开、再点收起", () => {
		render(<MessageItem msg={msg} coarsePointer />);
		const bar = actionBarOf("回复");
		expect(bar.className).toContain("opacity-0");
		expect(bar.className).toContain("pointer-events-none");
		expect(bar.className).not.toContain("invisible");

		fireEvent.click(screen.getByRole("button", { name: "消息操作" }));
		expect(bar.className).toContain("opacity-100");
		expect(bar.className).toContain("pointer-events-auto");

		fireEvent.click(screen.getByRole("button", { name: "消息操作" }));
		expect(bar.className).toContain("opacity-0");
		expect(bar.className).toContain("pointer-events-none");
	});

	it("桌面用 opacity + group-hover/group-focus-within 显示，且操作条不越出列表边界", () => {
		render(<MessageItem msg={msg} coarsePointer={false} />);
		const bar = actionBarOf("回复");
		expect(bar.className).toContain("group-hover:opacity-100");
		expect(bar.className).toContain("group-focus-within:opacity-100");
		expect(bar.className).toContain("group-hover:pointer-events-auto");
		expect(bar.className).toContain("group-focus-within:pointer-events-auto");
		expect(bar.className).not.toContain("invisible");
		expect(bar.className).not.toContain("group-hover:visible");
		expect(bar.className).not.toContain("-top-4");
		expect(bar.className).toContain("top-1");
		expect(screen.queryByRole("button", { name: "消息操作" })).toBeNull();
	});

	it("操作条图标按钮带 aria-label，键盘可定位", () => {
		render(<MessageItem msg={msg} coarsePointer={false} />);
		for (const name of ["回复", "打开线程"]) {
			expect(
				screen.getByRole("button", { name }).getAttribute("aria-label"),
			).toBe(name);
		}
	});
});

describe("MessageItem 身份口径（user_uuid）", () => {
	afterEach(() => {
		cleanup();
		userMock.user = { uuid: "u-alice", name: "alice", display_name: "Alice" };
	});

	it("昵称变更后 author_uuid 命中仍判为自己的消息", () => {
		// 用户已改昵称：author_id 还是旧名 "alice"，但 author_uuid 与当前用户一致。
		// 按旧的 author_id === name/display_name 口径会误判成他人消息，
		// 从而隐藏「删除」入口。
		userMock.user = {
			uuid: "u-alice",
			name: "alice-new",
			display_name: "Alice New",
		};
		render(
			<MessageItem
				msg={{ ...msg, author_id: "alice", author_uuid: "u-alice" }}
				coarsePointer
			/>,
		);
		// isOwn 控制的是「删除消息」按钮（不是「消息操作」入口）
		expect(screen.getByRole("button", { name: "删除消息" })).toBeTruthy();
	});

	it("author_uuid 为空时回退到 identity 判断", () => {
		userMock.user = { uuid: "u-alice", name: "alice", display_name: "Alice" };
		render(
			<MessageItem
				msg={{ ...msg, author_id: "alice", author_uuid: "" }}
				coarsePointer
			/>,
		);
		expect(screen.getByRole("button", { name: "删除消息" })).toBeTruthy();
	});

	it("他人消息不显示自己的操作入口", () => {
		userMock.user = { uuid: "u-me", name: "me", display_name: "Me" };
		render(
			<MessageItem
				msg={{ ...msg, author_id: "alice", author_uuid: "u-alice" }}
				coarsePointer
			/>,
		);
		// 不是自己的消息 → 不应有「删除消息」按钮
		expect(screen.queryByRole("button", { name: "删除消息" })).toBeNull();
	});
});

describe("MessageItem 失败消息删除写入口", () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it("删除按钮只经 removeMessage action，不直接 setState", () => {
		const failed = {
			...msg,
			_status: "failed" as const,
			_error: "发送失败",
		};
		const setStateSpy = vi.spyOn(useTextRoomStore, "setState");
		// 用 mock 取代真实 action：这样任何 setState 调用都只可能来自组件自身。
		const removeSpy = vi
			.spyOn(useTextRoomStore.getState(), "removeMessage")
			.mockImplementation(() => {});

		render(<MessageItem msg={failed} coarsePointer={false} />);
		fireEvent.click(screen.getByRole("button", { name: "删除" }));

		expect(removeSpy).toHaveBeenCalledWith(failed.uuid);
		expect(setStateSpy).not.toHaveBeenCalled();
	});
});

describe("MessageItem 时间小字", () => {
	it("每条消息右下角显示 HH:mm，续行同样有", () => {
		const created = new Date(2026, 0, 2, 9, 5).toISOString();
		const { rerender } = render(
			<MessageItem
				msg={{ ...msg, created_at: created }}
				coarsePointer={false}
			/>,
		);
		expect(screen.getByText("09:05")).toBeTruthy();

		rerender(
			<MessageItem
				msg={{ ...msg, created_at: created }}
				compact
				coarsePointer={false}
			/>,
		);
		expect(screen.getByText("09:05")).toBeTruthy();
	});
});
