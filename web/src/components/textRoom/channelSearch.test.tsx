import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTextRoomStore } from "@/stores/textRoomStore";
import { useTextRoomUiStore } from "@/stores/textRoomUiStore";
import ChannelSearch from "./channelSearch";

vi.mock("@gospeak/api-client/message", () => ({
	searchMessages: vi.fn().mockResolvedValue([]),
}));

import { searchMessages } from "@gospeak/api-client/message";

beforeEach(() => {
	useTextRoomStore.setState({ textRoom: "room-1", textRoomName: "general" });
	useTextRoomUiStore.setState({
		query: "",
		searchActive: false,
		searchResults: [],
		searching: false,
		threadParent: null,
		replyTo: null,
	});
	vi.mocked(searchMessages).mockClear();
});

afterEach(cleanup);

describe.skip("ChannelSearch / 标题栏搜索胶囊（暂时停用）", () => {
	it("输入并回车后按当前频道搜索", async () => {
		render(<ChannelSearch />);

		const input = screen.getByRole("textbox", { name: "搜索频道消息" });
		fireEvent.change(input, { target: { value: "hello" } });
		fireEvent.submit(input.closest("form") as HTMLFormElement);

		await waitFor(() => {
			expect(searchMessages).toHaveBeenCalledWith("room-1", "hello");
		});
		expect(useTextRoomUiStore.getState().searchActive).toBe(true);
	});

	it("点叉号清空查询并退出搜索态", async () => {
		render(<ChannelSearch />);

		const input = screen.getByRole("textbox", { name: "搜索频道消息" });
		fireEvent.change(input, { target: { value: "hello" } });
		fireEvent.submit(input.closest("form") as HTMLFormElement);
		await waitFor(() => {
			expect(useTextRoomUiStore.getState().searchActive).toBe(true);
		});

		fireEvent.click(screen.getByRole("button", { name: "清除搜索" }));
		expect(useTextRoomUiStore.getState().query).toBe("");
		expect(useTextRoomUiStore.getState().searchActive).toBe(false);
	});
});
