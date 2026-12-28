import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
	useQuery: vi.fn(),
	ManageEmpty: vi.fn(),
	ManageSkeletonTable: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
	useQuery: spies.useQuery,
	useQueryClient: () => ({}),
}));
vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => () => ({}),
}));
vi.mock("@gospeak/components", async () => {
	const React = await import("react");
	return {
		Button: (props: Record<string, unknown>) =>
			React.createElement("button", props),
		Skeleton: (props: Record<string, unknown>) =>
			React.createElement("div", props),
		toast: Object.assign(vi.fn(), {
			success: vi.fn(),
			error: vi.fn(),
			warning: vi.fn(),
			info: vi.fn(),
		}),
	};
});
vi.mock("@gospeak/api-client/mute", () => ({
	listMutes: vi.fn(),
	createMute: vi.fn(),
	cancelMute: vi.fn(),
}));
vi.mock("@gospeak/api-client/user", () => ({ listUsers: vi.fn() }));
vi.mock("@/access/permissions", () => ({ hasPermission: () => true }));
vi.mock("@/utils/accessDenied", () => ({ denyAccess: () => {} }));
vi.mock("@/components/manage/UserSearchSelect", () => ({
	default: () => null,
}));
vi.mock("@/components/manage/MuteDurationPicker", () => ({
	default: () => null,
}));
vi.mock("@/components/common/ConfirmModal", () => ({ default: () => null }));

vi.mock("@/components/manage/ManageShell", async () => {
	const actual = await vi.importActual<
		typeof import("@/components/manage/ManageShell")
	>("@/components/manage/ManageShell");
	return {
		...actual,
		ManageEmpty: (props: Record<string, unknown>) => {
			spies.ManageEmpty(props);
			return actual.ManageEmpty(
				props as Parameters<typeof actual.ManageEmpty>[0],
			);
		},
		ManageSkeletonTable: (props: Record<string, unknown>) => {
			spies.ManageSkeletonTable(props);
			return actual.ManageSkeletonTable(
				props as Parameters<typeof actual.ManageSkeletonTable>[0],
			);
		},
	};
});

import MutePage from "./-mutePage";

const headClass =
	"border-border bg-muted/50 text-muted-foreground border-b text-xs font-semibold tracking-wide";
const rowClass = "border-border text-foreground hover:bg-muted/40 border-b";
const emptyClass =
	"border-border bg-muted/40 text-faint-foreground m-4 rounded-lg border border-dashed py-10 text-center text-sm";

afterEach(cleanup);

beforeEach(() => {
	spies.ManageEmpty.mockClear();
	spies.ManageSkeletonTable.mockClear();
});

describe("禁言管理共享骨架/空态", () => {
	it("加载态使用 ManageSkeletonTable 且 DOM 与基线逐字一致", () => {
		spies.useQuery
			.mockReturnValueOnce({ data: [], isLoading: true })
			.mockReturnValueOnce({ data: { users: [] }, isLoading: true });
		const { container } = render(<MutePage />);

		expect(spies.ManageSkeletonTable).toHaveBeenCalledTimes(1);
		expect(spies.ManageSkeletonTable.mock.calls[0][0]).toMatchObject({
			label: "正在加载禁言列表",
			ariaLabel: "正在加载禁言列表",
		});

		const status = screen.getByRole("status");
		expect(status.getAttribute("class")).toBe("overflow-x-auto");
		expect(status.getAttribute("aria-live")).toBe("polite");
		expect(status.getAttribute("aria-busy")).toBe("true");
		expect(status.getAttribute("aria-label")).toBe("正在加载禁言列表");
		expect(status.querySelector("span.sr-only")?.textContent).toBe(
			"正在加载禁言列表",
		);
		expect(status.querySelector("table")?.getAttribute("class")).toBe(
			"w-full min-w-max text-sm",
		);
		expect(status.querySelectorAll("thead tr")[0].getAttribute("class")).toBe(
			headClass,
		);
		expect(status.querySelectorAll("thead th")).toHaveLength(6);
		expect(status.querySelectorAll("tbody tr")).toHaveLength(4);
		expect(status.querySelectorAll("tbody tr")[0].getAttribute("class")).toBe(
			rowClass,
		);
		expect(container.querySelectorAll("tbody td")).toHaveLength(24);
	});

	it("空态使用 ManageEmpty 且 class 与文案与基线一致", () => {
		spies.useQuery
			.mockReturnValueOnce({ data: [], isLoading: false })
			.mockReturnValueOnce({ data: { users: [] }, isLoading: false });
		render(<MutePage />);

		expect(spies.ManageEmpty).toHaveBeenCalledTimes(1);
		expect(screen.getByText("暂无禁言记录").getAttribute("class")).toBe(
			emptyClass,
		);
		expect(screen.queryByRole("status")).toBeNull();
	});
});
