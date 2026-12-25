import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomInfo } from "@gospeak/realtime/types";
import { useDomainStore } from "@/stores/domainStore";
import { useSocketStore } from "@/stores/socketStore";
import { useTextRoomStore } from "@/stores/textRoomStore";
import { useTextRoomUiStore } from "@/stores/textRoomUiStore";
import { useWorkspaceUiStore } from "@/stores/workspaceUiStore";
import DomainWorkspace from "./domainWorkspace";

const viewport = vi.hoisted(() => ({ wide: false }));
vi.mock("@/hooks/useWideViewport", () => ({
	useWideViewport: () => viewport.wide,
}));
vi.mock("@/components/room/roomDetail", () => ({
	default: () => <div data-testid="voice-stage" />,
}));
vi.mock("@/components/textRoom/TextRoomPanel", () => ({
	default: () => <div data-testid="text-panel" />,
}));
vi.mock("@/components/memberSidebar/memberSidebar", () => ({
	default: () => <div data-testid="member-sidebar" />,
}));

/** 不带 domain_uuid：域 UUID 为空时才能与 store 里的房间对上（与线上「未激活域」一致）。 */
const room: RoomInfo = {
	id: 1,
	uuid: "room-1",
	name: "大厅",
	has_password: false,
	limit: 8,
	members: [],
	count: 3,
};

beforeEach(() => {
	viewport.wide = false;
	useDomainStore.setState({ currentDomainUUID: null });
	useWorkspaceUiStore.setState({
		chatOpen: true,
		membersOpen: false,
		membersDrawerOpen: false,
		chatFullscreen: false,
	});
	useTextRoomStore.setState({ textRoom: null, textRoomName: null });
	useSocketStore.setState({
		selectedRoomInfo: null,
		currentRoom: null,
		rooms: [],
	});
});

afterEach(cleanup);

describe("DomainWorkspace / 主工作区标题栏", () => {
	it("纯文字频道也只有一条标题栏，名称与标签由它承担", () => {
		useTextRoomStore.setState({
			textRoom: "room-text",
			textRoomName: "general",
		});

		render(<DomainWorkspace isDomain />);

		// 聊天区曾自带一条同名标题栏：这里断言全屏只剩顶栏这一条
		expect(document.querySelectorAll("header")).toHaveLength(1);
		// 顶栏只有一条频道名（Hash 图标已表达文字频道，不再重复拼接 "# 名称"）
		const header = document.querySelector("header");
		expect(header?.textContent).toContain("general");
		expect(header?.textContent).not.toContain("# general");
		expect(screen.getByTestId("text-panel")).toBeTruthy();
	});

	it("文字频道顶栏带搜索胶囊、通知铃与设置入口（搜索写入 textRoomUiStore）", () => {
		useTextRoomStore.setState({
			textRoom: "room-text",
			textRoomName: "general",
		});
		const onOpenSettings = vi.fn();
		render(<DomainWorkspace isDomain onOpenSettings={onOpenSettings} />);

		const search = screen.getByRole("textbox", { name: "搜索频道消息" });
		fireEvent.change(search, { target: { value: "hi" } });
		expect(useTextRoomUiStore.getState().query).toBe("hi");

		expect(screen.getByRole("button", { name: "通知" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "设置" }));
		expect(onOpenSettings).toHaveBeenCalledTimes(1);
	});

	it("进入文字频道（currentRoom 被设成该频道名）不会误显语音舞台：顶栏为频道名，聊天占满", () => {
		useTextRoomStore.setState({
			textRoom: "room-text",
			textRoomName: "验收文字房",
		});
		useSocketStore.setState({
			selectedRoomInfo: null,
			currentRoom: "验收文字房",
			rooms: [
				{
					...room,
					uuid: "room-text",
					name: "验收文字房",
					type: "text",
					count: 0,
					limit: 0,
				},
			],
		});

		render(<DomainWorkspace isDomain />);

		const header = document.querySelector("header");
		expect(header?.textContent).toContain("验收文字房");
		expect(header?.textContent).not.toContain("# 验收文字房");
		expect(header?.textContent).not.toContain("0 / 0 人");
		// 不再渲染语音舞台 / 语音空态
		expect(screen.queryByTestId("voice-stage")).toBeNull();
		expect(screen.getByTestId("text-panel")).toBeTruthy();
		// 纯文字频道无语音舞台，不需要上下分栏的中间控制条
		expect(document.querySelector('[role="separator"]')).toBeNull();
	});

	it("语音与聊天同屏时，上下两块各自为独立卡片", () => {
		useSocketStore.setState({
			selectedRoomInfo: room,
			currentRoom: room.name,
			rooms: [room],
		});
		useTextRoomStore.setState({
			textRoom: "room-text",
			textRoomName: "general",
		});

		render(<DomainWorkspace isDomain />);

		const chat = screen.getByRole("region", { name: "文字聊天" });
		expect(chat.className).toContain("rounded-xl");
		expect(chat.className).toContain("bg-card");
		const voiceCard = screen.getByTestId("voice-stage").closest(".rounded-xl");
		expect(voiceCard).not.toBeNull();
		expect(voiceCard).not.toBe(chat);
		expect(chat.parentElement).toBe(voiceCard?.parentElement);
		const separator = document.querySelector('[role="separator"]');
		expect(separator).not.toBeNull();
		// 上下卡片间距 = 左右卡片间距的 10px（h-2.5）
		expect(separator?.className).toContain("h-2.5");
	});

	it("收起后只留卡片自己的标题栏，另一张卡片占满剩余高度", () => {
		useSocketStore.setState({
			selectedRoomInfo: room,
			currentRoom: room.name,
			rooms: [room],
		});
		useTextRoomStore.setState({
			textRoom: "room-text",
			textRoomName: "general",
		});

		render(<DomainWorkspace isDomain />);

		const chatCardOf = () =>
			screen.getByRole("region", { name: "文字聊天" }) as HTMLElement;

		// 同屏时两张卡各有一条标题栏，分隔条里不放按钮（避免压断卡片边框）
		expect(document.querySelectorAll("header")).toHaveLength(2);
		expect(
			document.querySelector('[role="separator"]')?.querySelector("button"),
		).toBeNull();

		// 收起上方 -> 语音卡只剩 ChannelHeader，聊天卡 flex-grow 占满
		fireEvent.click(screen.getByRole("button", { name: "收起上方" }));
		expect(useWorkspaceUiStore.getState().chatFullscreen).toBe(true);
		expect(screen.queryByTestId("voice-stage")).toBeNull();
		expect(document.querySelectorAll("header")).toHaveLength(2);
		expect(screen.getByText("大厅")).toBeTruthy();
		expect(screen.getByRole("button", { name: "展开上方" })).toBeTruthy();
		expect(chatCardOf().style.flexGrow).toBe("1");
		expect(chatCardOf().style.flexBasis).toBe("0px");

		// 展开上方 -> 恢复同屏
		fireEvent.click(screen.getByRole("button", { name: "展开上方" }));
		expect(useWorkspaceUiStore.getState().chatFullscreen).toBe(false);
		expect(screen.getByTestId("voice-stage")).toBeTruthy();
		expect(chatCardOf().style.flexGrow).toBe("0");
		expect(chatCardOf().style.flexBasis).toBe("320px");

		// 收起下方 -> 聊天卡只剩自己的标题栏（保留频道名），语音卡占满
		fireEvent.click(screen.getByRole("button", { name: "收起下方" }));
		expect(useWorkspaceUiStore.getState().chatOpen).toBe(false);
		expect(screen.queryByTestId("text-panel")).toBeNull();
		expect(screen.getAllByText("general").length).toBeGreaterThan(0);
		expect(screen.getByRole("button", { name: "展开下方" })).toBeTruthy();
		expect(document.querySelectorAll("header")).toHaveLength(2);
		expect(chatCardOf().style.flexBasis).toBe("58px");

		// 展开下方 -> 恢复同屏
		fireEvent.click(screen.getByRole("button", { name: "展开下方" }));
		expect(useWorkspaceUiStore.getState().chatOpen).toBe(true);
		expect(screen.getByTestId("text-panel")).toBeTruthy();
	});

	it("语音频道在顶栏显示房间实时人数与上限", () => {
		useSocketStore.setState({
			selectedRoomInfo: room,
			currentRoom: room.name,
			rooms: [room],
		});

		render(<DomainWorkspace isDomain />);

		expect(document.querySelectorAll("header")).toHaveLength(1);
		expect(screen.getByText("3 / 8 人")).toBeTruthy();
		expect(screen.getByTestId("voice-stage")).toBeTruthy();
	});
});

describe("DomainWorkspace / 成员栏断点（R4-1）", () => {
	it("紧凑模式（768–1023px）：持久化 membersOpen=true 不自动弹抽屉，顶栏成员按钮开关抽屉", () => {
		viewport.wide = false;
		useWorkspaceUiStore.setState({
			membersOpen: true,
			membersDrawerOpen: false,
		});
		useTextRoomStore.setState({
			textRoom: "room-text",
			textRoomName: "general",
		});

		render(<DomainWorkspace isDomain />);

		// 常驻成员栏不渲染；抽屉默认收起
		expect(screen.queryByTestId("member-sidebar")).toBeNull();
		const toggle = screen.getByRole("button", { name: "显示成员列表" });
		expect(toggle.getAttribute("aria-expanded")).toBe("false");

		fireEvent.click(toggle);
		expect(useWorkspaceUiStore.getState().membersDrawerOpen).toBe(true);
		expect(screen.getByRole("dialog", { name: "成员" })).toBeTruthy();
		expect(screen.getByTestId("member-sidebar")).toBeTruthy();
	});

	it("宽屏（≥1024px）：按持久化偏好渲染常驻成员栏，不渲染抽屉", () => {
		viewport.wide = true;
		useWorkspaceUiStore.setState({
			membersOpen: true,
			membersDrawerOpen: false,
		});
		useTextRoomStore.setState({
			textRoom: "room-text",
			textRoomName: "general",
		});

		render(<DomainWorkspace isDomain />);

		expect(screen.getByTestId("member-sidebar")).toBeTruthy();
		expect(screen.queryByRole("dialog", { name: "成员" })).toBeNull();
		const toggle = screen.getByRole("button", { name: "显示成员列表" });
		expect(toggle.getAttribute("aria-expanded")).toBe("true");
		fireEvent.click(toggle);
		expect(useWorkspaceUiStore.getState().membersOpen).toBe(false);
		expect(screen.queryByTestId("member-sidebar")).toBeNull();
	});
});
