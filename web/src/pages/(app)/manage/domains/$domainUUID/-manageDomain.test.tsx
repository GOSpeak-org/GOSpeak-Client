import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomRecord } from "@/api/room";

const h = vi.hoisted(() => ({
	canReview: false,
	uuid: "d1",
	tableProps: null as null | {
		rooms: RoomRecord[];
		loading: boolean;
		refreshing: boolean;
		onRefresh?: () => void;
	},
	listRooms: vi.fn(),
	listJoinRequests: vi.fn(),
	resolveRefresh: null as null | ((value: unknown) => void),
	resolveSwitch: null as null | ((value: unknown) => void),
}));

const room = (id: number): RoomRecord => ({
	id,
	uuid: `room-${id}`,
	name: `Room ${id}`,
	description: "",
	limit: 10,
	audio_only: false,
	allow_audience: false,
});

vi.mock("@tanstack/react-router", () => ({
	lazyRouteComponent: () => () => null,
	createFileRoute: () => (opts: Record<string, unknown>) => ({
		...opts,
		useParams: () => ({ domainUUID: h.uuid }),
	}),
	Link: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({ data: undefined, isError: false, error: null }),
	useQueryClient: () => ({
		setQueriesData: vi.fn(),
		invalidateQueries: vi.fn(),
	}),
}));
vi.mock("@gospeak/components", () => ({
	Skeleton: () => <span />,
	toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
vi.mock("@/api/domain", () => ({
	getRoomLayout: vi.fn(async () => ({ groups: [], items: [] })),
	listDomainRoles: vi.fn(async () => ({ roles: [], assignable_codes: [] })),
	createDomainRole: vi.fn(),
	deleteDomainRole: vi.fn(),
	updateDomainRolePermissions: vi.fn(),
	updateDomain: vi.fn(),
}));
vi.mock("@/api/inviteJoin", () => ({
	listJoinRequests: h.listJoinRequests,
	reviewJoinRequest: vi.fn(),
	setJoinApproval: vi.fn(),
}));
vi.mock("@/api/room", () => ({
	listRooms: h.listRooms,
	deleteRoom: vi.fn(),
}));
vi.mock("@/stores/domainStore", () => ({
	useDomainStore: (selector: (s: unknown) => unknown) =>
		selector({
			domainCache: {
				d1: { uuid: "d1", name: "Domain", owner_uuid: "u-other" },
				d2: { uuid: "d2", name: "Domain 2", owner_uuid: "u-other" },
			},
			memberCache: {},
			domainErrors: {},
			memberLoading: {},
			memberErrors: {},
			myPermissionsErrors: {},
		}),
	domainStore: {
		setCurrentDomain: vi.fn(),
		loadMembers: vi.fn(async () => []),
		loadMyPermissions: vi.fn(async () => []),
		setMemberCache: vi.fn(),
		updateCachedDomain: vi.fn(),
	},
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: (selector: (s: unknown) => unknown) =>
		selector({ user: { uuid: "u-me", name: "me", display_name: "Me" } }),
}));
vi.mock("@/utils/permissions", () => ({
	hasPermission: () => h.canReview,
}));
vi.mock("@/utils/domainPermissions", () => ({
	hasDomainPermission: () => h.canReview,
}));
vi.mock("@/hooks/useUpload", () => ({
	useUpload: () => ({ upload: vi.fn(), uploading: false, progress: 0 }),
}));
vi.mock("@/components/domain/DomainRoomTable", () => ({
	default: (props: typeof h.tableProps) => {
		h.tableProps = props;
		return <div data-testid="room-table" />;
	},
}));
vi.mock("@/components/domain/JoinRequestTable", () => ({
	default: () => <div data-testid="join-table" />,
	JoinRequestTable: () => <div data-testid="join-table" />,
}));
vi.mock("@/components/domain/DomainMemberTable", () => ({
	default: () => <div data-testid="member-table" />,
	memberDisplayName: () => "",
}));
vi.mock("@/components/manage/ManageShell", () => ({
	ManagePage: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
	ManageSection: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
	ManageHeader: () => null,
}));
vi.mock("@/components/manage/DomainRolePanel", () => ({ default: () => null }));
vi.mock("@/components/manage/DomainRoomLayoutPanel", () => ({
	default: () => null,
}));
vi.mock("@/components/modal/createRoomModal", () => ({ default: () => null }));
vi.mock("@/components/modal/editRoomModal", () => ({ default: () => null }));
vi.mock("@/components/common/ConfirmModal", () => ({ default: () => null }));
vi.mock("@/components/common/Skeletons", () => ({ LoadingRegion: () => null }));
vi.mock("./components/DomainSettingsForm", () => ({
	DomainSettingsForm: () => null,
}));

import { RouteComponent as Page } from "./index";

function tableStatus(): string {
	const props = h.tableProps;
	if (!props) return "missing";
	if (props.rooms.length === 0 && props.loading) return "loading";
	if (props.rooms.length === 0) return "empty";
	return "ready";
}

beforeEach(() => {
	h.canReview = false;
	h.uuid = "d1";
	h.resolveRefresh = null;
	h.resolveSwitch = null;
	h.tableProps = null;
	h.listRooms.mockReset();
	h.listJoinRequests.mockReset();
	h.listRooms.mockResolvedValue({
		rooms: [room(1), room(2)],
		total: 2,
		page: 1,
	});
	h.listJoinRequests.mockResolvedValue({
		items: [],
		total: 0,
		counts: { pending: 0, approved: 0, rejected: 0 },
	});
});

afterEach(() => {
	cleanup();
});

describe("域管理页数据加载", () => {
	it("权限异步到达后补拉加入申请，且只拉一次", async () => {
		const view = render(<Page />);
		await waitFor(() => expect(h.listRooms).toHaveBeenCalled());

		expect(h.listJoinRequests).not.toHaveBeenCalled();

		await act(async () => {
			h.canReview = true;
			view.rerender(<Page />);
		});

		await waitFor(() => expect(h.listJoinRequests).toHaveBeenCalledTimes(1));
		expect(h.listJoinRequests).toHaveBeenCalledWith(
			expect.objectContaining({ status: "pending", page: 1 }),
		);

		await act(async () => {
			view.rerender(<Page />);
			view.rerender(<Page />);
		});
		expect(h.listJoinRequests).toHaveBeenCalledTimes(1);
	});

	it("刷新期间保留旧房间数据，列表不是 empty", async () => {
		render(<Page />);
		await waitFor(() => expect(h.tableProps?.rooms).toHaveLength(2));
		expect(tableStatus()).toBe("ready");

		h.listRooms.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					h.resolveRefresh = resolve;
				}),
		);

		await act(async () => {
			h.tableProps?.onRefresh?.();
		});

		expect(h.listRooms).toHaveBeenCalledTimes(2);
		expect(h.tableProps?.rooms).toHaveLength(2);
		expect(tableStatus()).not.toBe("empty");

		await act(async () => {
			h.resolveRefresh?.({ rooms: [room(3)], total: 1, page: 1 });
		});
		await waitFor(() => expect(h.tableProps?.rooms).toEqual([room(3)]));
	});

	it("切换域时清空旧房间并显式置 loading，不是旧数据也不是 empty 闪帧", async () => {
		const view = render(<Page />);
		await waitFor(() => expect(h.tableProps?.rooms).toHaveLength(2));
		expect(tableStatus()).toBe("ready");

		h.listRooms.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					h.resolveSwitch = resolve;
				}),
		);

		await act(async () => {
			h.uuid = "d2";
			view.rerender(<Page />);
		});

		expect(h.listRooms).toHaveBeenCalledTimes(2);
		expect(h.listRooms).toHaveBeenLastCalledWith(1, 10, "d2");
		expect(h.tableProps?.rooms).toEqual([]);
		expect(h.tableProps?.loading).toBe(true);
		expect(tableStatus()).toBe("loading");

		await act(async () => {
			h.resolveSwitch?.({ rooms: [room(4), room(5)], total: 2, page: 1 });
		});
		await waitFor(() =>
			expect(h.tableProps?.rooms).toEqual([room(4), room(5)]),
		);
		expect(tableStatus()).toBe("ready");
	});
});
