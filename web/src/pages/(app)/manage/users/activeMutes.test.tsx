import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MuteRecord } from "@gospeak/api-client/mute";
import { registerErrorReporter } from "@gospeak/diagnostics";

interface VirtualOptions {
	count: number;
	estimateSize: (index: number) => number;
	getScrollElement: () => unknown;
	getItemKey?: (index: number) => string | number;
}

const harness = vi.hoisted(() => ({
	options: null as VirtualOptions | null,
	canManageMute: true,
	mutesNonEmpty: false,
	throwInVirtualizer: false,
}));

// jsdom 没有布局高度，用可控假 virtualizer 只吐可视窗口内的 10 行。
vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: (options: VirtualOptions) => {
		if (harness.throwInVirtualizer) throw new Error("active mutes boom");
		harness.options = options;
		const size = options.estimateSize(0);
		const visible = Math.min(options.count, 10);
		const items = Array.from({ length: visible }, (_, index) => ({
			index,
			key: options.getItemKey?.(index) ?? index,
			start: index * size,
			end: (index + 1) * size,
			size,
		}));
		return {
			getVirtualItems: () => items,
			getTotalSize: () => options.count * size,
			measureElement: () => {},
			scrollToIndex: () => {},
			scrollToOffset: () => {},
		};
	},
}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (opts: Record<string, unknown>) => opts,
	lazyRouteComponent: () => () => null,
	Link: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@tanstack/react-query", () => ({
	useQueryClient: () => ({
		invalidateQueries: vi.fn(),
		setQueriesData: vi.fn(),
		setQueryData: vi.fn(),
		getQueryData: vi.fn(),
	}),
	useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({
		data:
			queryKey[0] === "manage-users"
				? { users: [], total: 0 }
				: harness.mutesNonEmpty
					? [
							{
								id: 1,
								uuid: "m1",
								user_uuid: "u-1",
								muter_uuid: "u-admin",
								duration: 3600,
								permanent: false,
								expires_at: null,
								reason: "",
								created_at: "2026-01-01T00:00:00.000Z",
								updated_at: "2026-01-01T00:00:00.000Z",
							},
						]
					: [],
		isLoading: false,
	}),
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: (selector: (s: unknown) => unknown) =>
		selector({ user: { uuid: "self" } }),
}));
vi.mock("@/access/permissions", () => ({
	hasPermission: (code: string) =>
		code === "mute:manage" && harness.canManageMute,
}));
vi.mock("@/utils/accessDenied", () => ({ denyAccess: vi.fn() }));
vi.mock("@/components/common/ConfirmModal", () => ({ default: () => null }));
vi.mock("@/components/manage/MuteDurationPicker", () => ({
	default: () => null,
}));
// AsyncState 作为标记组件渲染，直接断言两处空态是否交给统一容器。
vi.mock("@/components/common/AsyncState", () => ({
	default: (props: {
		loading?: boolean;
		error?: string | null;
		empty?: boolean;
		emptyText?: ReactNode;
		skeleton?: ReactNode;
		children?: ReactNode;
	}) => (
		<div
			data-testid="async-state"
			data-loading={props.loading ? "true" : "false"}
			data-error={props.error ?? ""}
			data-empty={props.empty ? "true" : "false"}
			data-empty-text={
				typeof props.emptyText === "string" ? props.emptyText : ""
			}
		>
			{props.skeleton}
			{props.loading || props.error || props.empty ? null : props.children}
		</div>
	),
}));

import { ActiveMutesTable } from "@/components/manage/users/ActiveMutesTable";
import { UsersPage } from "./-usersPage";

function mute(i: number): MuteRecord {
	return {
		id: i + 1,
		uuid: `mute-${i}`,
		user_uuid: `u-${i}`,
		muter_uuid: "u-admin",
		duration: 3600,
		permanent: false,
		expires_at: null,
		reason: `原因${i}`,
		created_at: "2026-01-01T00:00:00.000Z",
		updated_at: "2026-01-01T00:00:00.000Z",
	};
}

afterEach(() => {
	cleanup();
	harness.options = null;
	harness.throwInVirtualizer = false;
	harness.mutesNonEmpty = false;
	harness.canManageMute = true;
});

describe("用户管理 / 活跃禁言大列表", () => {
	it("按全量条数接虚拟滚动，只渲染可视窗口内的行", () => {
		const mutes = Array.from({ length: 200 }, (_, i) => mute(i));
		render(
			<ActiveMutesTable
				mutes={mutes}
				userMap={new Map()}
				cancellingId={null}
				onCancel={vi.fn()}
			/>,
		);

		expect(harness.options).not.toBeNull();
		expect(harness.options?.count).toBe(200);
		expect(harness.options?.estimateSize(0)).toBeGreaterThan(0);
		// 表头 1 + 数据 10 + 最多 2 条上下 padding 占位，远小于 200
		expect(screen.getAllByRole("row").length).toBeLessThanOrEqual(13);
		expect(screen.getByText("原因0")).toBeTruthy();
		expect(screen.queryByText("原因199")).toBeNull();
	});

	it("解除按钮仍按 user_uuid 回调，用户映射命中时显示用户名", () => {
		const onCancel = vi.fn();
		render(
			<ActiveMutesTable
				mutes={[mute(0), mute(1)]}
				userMap={new Map([["u-0", "张三"]])}
				cancellingId={null}
				onCancel={onCancel}
			/>,
		);

		expect(screen.getByText("张三")).toBeTruthy();
		expect(screen.getByText("#u-1")).toBeTruthy();
		const buttons = screen.getAllByRole("button", { name: "解除" });
		expect(buttons).toHaveLength(2);
		fireEvent.click(buttons[1]);
		expect(onCancel).toHaveBeenCalledWith("u-1");
	});
});

describe("用户管理页异步态统一（AsyncState）", () => {
	it("用户列表空态交给 AsyncState 的 empty 槽", () => {
		render(<UsersPage />);

		expect(
			screen
				.getAllByTestId("async-state")
				.some((node) => node.getAttribute("data-empty-text") === "暂无用户"),
		).toBe(true);
	});

	it("活跃禁言空态交给 AsyncState 的 empty 槽", () => {
		render(<UsersPage />);

		expect(
			screen
				.getAllByTestId("async-state")
				.some(
					(node) => node.getAttribute("data-empty-text") === "暂无活跃禁言",
				),
		).toBe(true);
	});
});

describe("用户管理页组件级错误边界", () => {
	it("活跃禁言表格抛错只卸载该区块，页面壳与用户列表保留并上报", () => {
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
		harness.mutesNonEmpty = true;
		harness.throwInVirtualizer = true;
		render(<UsersPage />);

		expect(screen.getByText("模块加载失败")).toBeTruthy();
		expect(screen.getByText("用户管理")).toBeTruthy();
		expect(
			screen.getByPlaceholderText("搜索用户名、显示名、邮箱"),
		).toBeTruthy();
		expect(reports).toEqual([
			{
				scope: "component",
				source: "users-active-mutes",
				message: "active mutes boom",
			},
		]);

		unregister();
		consoleSpy.mockRestore();
	});
});
