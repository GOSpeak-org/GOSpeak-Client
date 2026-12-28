import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MemberRoster, RosterMember } from "@/hooks/useMemberRoster";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { useSocketStore } from "@/stores/socketStore";
import MemberSidebar from "./memberSidebar";

// jsdom 无真实视口高度：让虚拟列表返回全部行，保留原有的可见性断言。
vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: (options: {
		count: number;
		getItemKey?: (index: number) => string | number;
	}) => ({
		getTotalSize: () => options.count * 34,
		getVirtualItems: () =>
			Array.from({ length: options.count }, (_, index) => ({
				index,
				key: options.getItemKey?.(index) ?? index,
				start: index * 34,
				size: 34,
			})),
		measureElement: () => {},
	}),
}));

const mocks = vi.hoisted(() => ({
	roster: { online: [], offline: [], total: 0, loading: false } as MemberRoster,
}));

vi.mock("@/hooks/useMemberRoster", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/hooks/useMemberRoster")>()),
	useMemberRoster: () => mocks.roster,
}));
vi.mock("@/components/room/components/userInfoPopover", () => ({
	default: () => null,
}));
vi.mock("@/components/room/components/memberActionsMenu", () => ({
	default: () => null,
}));

const online: RosterMember = {
	identity: "alice",
	user_uuid: "uuid-alice",
	name: "alice",
	display_name: "Alice",
	avatar: "",
	online: true,
	is_me: false,
	is_mic_muted: true,
	is_muted: false,
};

const offline: RosterMember = {
	identity: "bob",
	user_uuid: "uuid-bob",
	name: "bob",
	display_name: "Bob",
	avatar: "",
	online: false,
	is_me: true,
	is_mic_muted: false,
	is_muted: false,
};

afterEach(() => {
	cleanup();
	useSocketStore.setState({ connected: false, currentRoom: null });
	useDomainStore.setState({ myDomainDetails: [], currentDomainUUID: null });
	vi.restoreAllMocks();
});

describe("MemberSidebar / 全量成员分组（房间）", () => {
	it("在线与离线分组展示，计数含全部成员", () => {
		mocks.roster = {
			online: [online],
			offline: [offline],
			total: 2,
			loading: false,
		};
		render(<MemberSidebar mode="room" />);

		expect(screen.getByText("成员 (2)")).toBeTruthy();
		expect(screen.getByText("在线")).toBeTruthy();
		expect(screen.getAllByText("— 1")).toHaveLength(2);
		expect(screen.getByText("Alice")).toBeTruthy();
		expect(screen.getByText("Bob")).toBeTruthy();
		// 分组标题 + 行内离线标记
		expect(screen.getAllByText("离线")).toHaveLength(2);
	});

	it("无离线成员时不渲染离线分组", () => {
		mocks.roster = {
			online: [online],
			offline: [],
			total: 1,
			loading: false,
		};
		render(<MemberSidebar mode="room" />);

		expect(screen.queryByText("离线")).toBeNull();
	});

	it("成员为空时显示空状态", () => {
		mocks.roster = { online: [], offline: [], total: 0, loading: false };
		render(<MemberSidebar mode="room" />);

		expect(screen.getByText("暂无成员")).toBeTruthy();
	});
});

describe("MemberSidebar / 聊天选中态", () => {
	it("点击成员后出现可见选中态，并回调 onStartChat", () => {
		mocks.roster = { online: [online], offline: [], total: 1, loading: false };
		useSocketStore.setState({ connected: true });
		const onStartChat = vi.fn();

		render(<MemberSidebar mode="chat" onStartChat={onStartChat} />);
		const row = screen.getByText("Alice").closest("button");
		if (!row) throw new Error("member row not found");
		expect(row.getAttribute("data-active")).not.toBe("true");

		fireEvent.click(row);
		expect(onStartChat).toHaveBeenCalledWith("alice", "Alice", "");
		expect(row.getAttribute("data-active")).toBe("true");
		expect(row.className).toContain("bg-muted");
	});

	it("未连接但已有缓存成员时直接展示，不等信令", () => {
		mocks.roster = {
			online: [],
			offline: [{ ...offline, online: false }],
			total: 1,
			loading: false,
		};
		useSocketStore.setState({ connected: false });

		render(<MemberSidebar mode="chat" onStartChat={vi.fn()} />);

		expect(screen.getByText("Bob")).toBeTruthy();
		expect(screen.queryByText("正在加载成员")).toBeNull();
	});
});

describe("MemberSidebar / 聊天域口径（R3-7）", () => {
	const details = [
		{ uuid: "d1", name: "默认域" },
		{ uuid: "d2", name: "开黑域" },
	] as unknown as ReturnType<typeof useDomainStore.getState>["myDomainDetails"];

	it("多域聊天成员栏显示域选择器，切换时更新 currentDomainUUID", () => {
		useDomainStore.setState({
			myDomainDetails: details,
			currentDomainUUID: "d1",
		});
		const spy = vi
			.spyOn(domainStore, "setCurrentDomain")
			.mockImplementation(() => {});
		mocks.roster = { online: [online], offline: [], total: 1, loading: false };
		useSocketStore.setState({ connected: true });

		render(<MemberSidebar mode="chat" onStartChat={vi.fn()} />);

		const select = screen.getByRole("combobox", {
			name: "选择成员所属域",
		}) as HTMLSelectElement;
		expect(select.value).toBe("d1");
		expect(screen.getByText("域成员 (1)")).toBeTruthy();
		fireEvent.change(select, { target: { value: "d2" } });
		expect(spy).toHaveBeenCalledWith("d2");
	});

	it("单域或房间模式不渲染域选择器", () => {
		useDomainStore.setState({
			myDomainDetails: details.slice(0, 1),
			currentDomainUUID: "d1",
		});
		mocks.roster = { online: [online], offline: [], total: 1, loading: false };
		useSocketStore.setState({ connected: true });

		const { rerender } = render(
			<MemberSidebar mode="chat" onStartChat={vi.fn()} />,
		);
		expect(screen.queryByRole("combobox")).toBeNull();
		act(() => useDomainStore.setState({ myDomainDetails: details }));
		rerender(<MemberSidebar mode="room" />);
		expect(screen.queryByRole("combobox")).toBeNull();
	});
});
