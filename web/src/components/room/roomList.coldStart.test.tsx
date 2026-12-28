import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Domain, DomainDetail } from "@gospeak/api-client/domain";
import type { RoomInfo } from "@gospeak/realtime/types";
import { useDomainStore } from "@/stores/domainStore";
import { useSocketStore } from "@/stores/socketStore";
import RoomList from "./roomList";

vi.mock("@tanstack/react-query", () => ({
	useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
// jsdom 无视口高度：让虚拟列表返回全部行
vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: (options: { count: number }) => ({
		getTotalSize: () => options.count * 40,
		getVirtualItems: () =>
			Array.from({ length: options.count }, (_, index) => ({
				index,
				key: index,
				start: index * 40,
			})),
		measureElement: () => {},
	}),
}));
vi.mock("@gospeak/components", () => ({
	Button: ({ children }: { children: React.ReactNode }) => (
		<button type="button">{children}</button>
	),
	ScrollArea: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
	Skeleton: () => <span />,
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@/hooks/useConnection", () => ({ connect: vi.fn() }));
vi.mock("@/components/common/ConfirmModal", () => ({ default: () => null }));
vi.mock("@/components/common/tooltipIconButton", () => ({
	default: () => null,
}));
vi.mock("@/components/domain/DomainMenu", () => ({ default: () => null }));
vi.mock("@/components/room/components/userInfoPopover", () => ({
	default: () => null,
}));
vi.mock("@/components/modal/createRoomModal", () => ({ default: () => null }));
vi.mock("@/components/modal/editRoomModal", () => ({ default: () => null }));
vi.mock("@/components/room/components/roomGroupHeader", () => ({
	default: () => null,
}));
vi.mock("@/components/room/components/roomLayoutEditBar", () => ({
	default: () => null,
}));
vi.mock("@/components/room/components/roomLayoutEditList", () => ({
	default: () => null,
}));
vi.mock("@/components/room/components/roomItem", () => ({
	RoomItem: ({ room }: { room: RoomInfo }) => <span>{room.name}</span>,
}));

const DOMAIN_UUID = "123e4567-e89b-12d3-a456-426614174000";
const domain: DomainDetail = {
	id: 1,
	uuid: DOMAIN_UUID,
	name: "测试域",
	icon_url: "",
	description: "",
	owner_uuid: "u-1",
	is_public: false,
	created_at: "2026-01-01T00:00:00Z",
	member_count: 2,
	room_count: 1,
};

function room(name: string): RoomInfo {
	return {
		id: 1,
		uuid: `room-${name}`,
		name,
		domain_uuid: DOMAIN_UUID,
		has_password: false,
		limit: 10,
		members: [],
		count: 0,
	};
}

afterEach(() => {
	cleanup();
	useSocketStore.setState({
		connected: false,
		socketState: "new",
		rooms: [],
		roomsLoading: false,
		currentRoom: null,
		roomLayout: { groups: [], ungrouped_position: 0 },
	});
	useDomainStore.setState({
		currentDomainUUID: null,
		domainCache: {},
		myRolePermissions: {},
	});
});

describe("RoomList / 冷启动不等网络", () => {
	it("信令连接中但已有快照房间时直接渲染房间列表", () => {
		useDomainStore.setState({
			currentDomainUUID: DOMAIN_UUID,
			domainCache: { [DOMAIN_UUID]: domain as Domain },
		});
		useSocketStore.setState({
			connected: false,
			socketState: "connecting",
			rooms: [room("大厅")],
		});

		render(<RoomList />);

		expect(screen.getByText("大厅")).toBeTruthy();
		expect(screen.queryByText("正在连接服务器...")).toBeNull();
	});

	it("没有任何缓存的房间时才退回连接中占位", () => {
		useDomainStore.setState({
			currentDomainUUID: DOMAIN_UUID,
			domainCache: { [DOMAIN_UUID]: domain as Domain },
		});
		useSocketStore.setState({ connected: false, socketState: "connecting" });

		render(<RoomList />);

		expect(screen.getByText("正在连接服务器...")).toBeTruthy();
	});
});
