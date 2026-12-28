import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomRecord } from "@gospeak/api-client/room";
import { registerErrorReporter } from "@gospeak/diagnostics";

const h = vi.hoisted(() => ({
	canReview: false,
	uuid: "d1",
	permissionsError: "" as string,
	domainError: "" as string,
	domainMissing: false,
	throwInRooms: false,
	tableProps: null as null | {
		rooms: RoomRecord[];
		loading: boolean;
		refreshing: boolean;
		onRefresh?: () => void;
	},
	listRooms: vi.fn(),
	listJoinRequests: vi.fn(),
	loadMyPermissions: vi.fn(async () => []),
	setCurrentDomain: vi.fn(),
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
	}),
	useLocation: () => ({ pathname: `/manage/domains/${h.uuid}` }),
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
	Button: ({ children }: { children: React.ReactNode }) => (
		<button type="button">{children}</button>
	),
	toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

// AsyncState 作为标记组件渲染，直接断言页面把三态交给了统一容器。
vi.mock("@/components/common/AsyncState", () => ({
	default: (props: {
		loading?: boolean;
		error?: string | null;
		empty?: boolean;
		emptyText?: React.ReactNode;
		loadingText?: React.ReactNode;
		skeleton?: React.ReactNode;
		onRetry?: () => void;
		children?: React.ReactNode;
	}) => (
		<div
			data-testid="async-state"
			data-loading={props.loading ? "true" : "false"}
			data-error={props.error ?? ""}
			data-empty={props.empty ? "true" : "false"}
			data-loading-text={
				typeof props.loadingText === "string" ? props.loadingText : ""
			}
			data-empty-text={
				typeof props.emptyText === "string" ? props.emptyText : ""
			}
		>
			{props.skeleton}
			{props.loading || props.error || props.empty ? null : props.children}
			{props.error && props.onRetry ? (
				<button type="button" onClick={props.onRetry}>
					重试
				</button>
			) : null}
		</div>
	),
}));
vi.mock("@gospeak/api-client/domain", () => ({
	getRoomLayout: vi.fn(async () => ({ groups: [], items: [] })),
	listDomainRoles: vi.fn(async () => ({ roles: [], assignable_codes: [] })),
	createDomainRole: vi.fn(),
	deleteDomainRole: vi.fn(),
	updateDomainRolePermissions: vi.fn(),
	updateDomain: vi.fn(),
}));
vi.mock("@gospeak/api-client/inviteJoin", () => ({
	listJoinRequests: h.listJoinRequests,
	reviewJoinRequest: vi.fn(),
	setJoinApproval: vi.fn(),
}));
vi.mock("@gospeak/api-client/room", () => ({
	listRooms: h.listRooms,
	deleteRoom: vi.fn(),
}));
vi.mock("@/stores/domainStore", () => ({
	useDomainStore: (selector: (s: unknown) => unknown) =>
		selector({
			domainCache: h.domainMissing
				? {}
				: {
						d1: { uuid: "d1", name: "Domain", owner_uuid: "u-other" },
						d2: { uuid: "d2", name: "Domain 2", owner_uuid: "u-other" },
					},
			memberCache: {},
			domainErrors: h.domainError ? { d1: h.domainError } : {},
			memberLoading: {},
			memberErrors: {},
			myPermissionsErrors: h.permissionsError ? { d1: h.permissionsError } : {},
		}),
	domainStore: {
		setCurrentDomain: h.setCurrentDomain,
		loadMembers: vi.fn(async () => []),
		loadMyPermissions: h.loadMyPermissions,
		setMemberCache: vi.fn(),
		updateCachedDomain: vi.fn(),
	},
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: (selector: (s: unknown) => unknown) =>
		selector({ user: { uuid: "u-me", name: "me", display_name: "Me" } }),
}));
vi.mock("@/access/permissions", () => ({
	hasPermission: () => h.canReview,
}));
vi.mock("@/access/domainPermissions", () => ({
	hasDomainPermission: () => h.canReview,
}));
vi.mock("@/hooks/useUpload", () => ({
	useUpload: () => ({ upload: vi.fn(), uploading: false, progress: 0 }),
}));
vi.mock("@/components/manage/domain/DomainRoomTable", () => ({
	default: (props: typeof h.tableProps) => {
		if (h.throwInRooms) throw new Error("room table boom");
		h.tableProps = props;
		return <div data-testid="room-table" />;
	},
}));
vi.mock("@/components/manage/domain/JoinRequestTable", () => ({
	default: () => <div data-testid="join-table" />,
	JoinRequestTable: () => <div data-testid="join-table" />,
}));
vi.mock("@/components/manage/domain/DomainMemberTable", () => ({
	default: () => <div data-testid="member-table" />,
	memberDisplayName: () => "",
}));
vi.mock("@/components/manage/ManageShell", () => ({
	ManagePage: ({ children }: { children: React.ReactNode }) => (
		<div data-testid="manage-page">{children}</div>
	),
	ManageSection: ({ children }: { children: React.ReactNode }) => (
		<div data-testid="manage-section">{children}</div>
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
vi.mock("@/components/manage/domain/DomainSettingsForm", () => ({
	DomainSettingsForm: () => null,
}));

import { DomainDetailPage as Page } from "./-domainDetailPage";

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
	h.permissionsError = "";
	h.domainError = "";
	h.domainMissing = false;
	h.throwInRooms = false;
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

describe("域管理页异步态统一（AsyncState）", () => {
	it("权限加载失败交给 AsyncState 的 error 槽，重试重新拉权限", () => {
		h.permissionsError = "权限加载失败";
		render(<Page />);

		const state = screen
			.getAllByTestId("async-state")
			.filter((node) => node.getAttribute("data-error") === "权限加载失败")[0];
		expect(state.getAttribute("data-error")).toBe("权限加载失败");
		fireEvent.click(within(state).getByRole("button", { name: "重试" }));
		expect(h.loadMyPermissions).toHaveBeenCalledWith("d1");
	});

	it("域加载失败交给 AsyncState 的 error 槽，重试重新设置当前域", () => {
		h.domainMissing = true;
		h.domainError = "网络错误";
		render(<Page />);

		const state = screen.getByTestId("async-state");
		expect(state.getAttribute("data-error")).toBe("域加载失败：网络错误");
		fireEvent.click(within(state).getByRole("button", { name: "重试" }));
		expect(h.setCurrentDomain).toHaveBeenCalledWith("d1");
	});

	it("域加载中交给 AsyncState 的 loading 槽并带骨架", () => {
		h.domainMissing = true;
		render(<Page />);

		const state = screen.getByTestId("async-state");
		expect(state.getAttribute("data-loading")).toBe("true");
		expect(state.getAttribute("data-loading-text")).toBe("正在加载域");
		expect(state.querySelector("span")).not.toBeNull();
	});
});

describe("域管理页组件级错误边界", () => {
	it("房间表格抛错只卸载该区块，页面壳与兄弟区块保留并上报", () => {
		const reports: Array<{
			scope?: string;
			source?: string;
			message?: string;
		}> = [];
		const unregister = registerErrorReporter((payload) => {
			reports.push({
				scope: payload.scope,
				source: payload.source,
				message: payload.error.message,
			});
		});
		const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		h.throwInRooms = true;
		render(<Page />);

		expect(screen.getByText("模块加载失败")).toBeTruthy();
		expect(screen.getByTestId("manage-page")).toBeTruthy();
		expect(screen.getByTestId("member-table")).toBeTruthy();
		expect(screen.queryByTestId("room-table")).toBeNull();
		expect(reports).toEqual([
			{
				scope: "component",
				source: "domain-rooms",
				message: "room table boom",
			},
		]);

		unregister();
		consoleSpy.mockRestore();
	});
});
