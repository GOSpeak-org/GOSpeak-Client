import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JoinRequestTable } from "./JoinRequestTable";

const spies = vi.hoisted(() => ({ ManagePagination: vi.fn() }));

vi.mock("@/components/manage/ManageShell", async () => {
	const actual = await vi.importActual<
		typeof import("@/components/manage/ManageShell")
	>("@/components/manage/ManageShell");
	return {
		...actual,
		ManagePagination: (props: Record<string, unknown>) => {
			spies.ManagePagination(props);
			return actual.ManagePagination(
				props as Parameters<typeof actual.ManagePagination>[0],
			);
		},
	};
});

const baseProps = {
	items: [],
	total: 0,
	counts: { pending: 0, approved: 0, rejected: 0 },
	status: "pending" as const,
	keyword: "",
	page: 1,
	pageSize: 10,
	loading: false,
	error: "",
	reviewing: 0,
	onStatusChange: () => {},
	onKeywordChange: () => {},
	onSearch: () => {},
	onPageChange: () => {},
	onReview: () => {},
};

const pageBtnClass =
	"hover:bg-muted inline-flex h-7 max-md:min-h-11 cursor-pointer items-center rounded-sm px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50";

afterEach(cleanup);

beforeEach(() => {
	spies.ManagePagination.mockClear();
});

describe("JoinRequestTable", () => {
	it("shows the empty state", () => {
		render(<JoinRequestTable {...baseProps} />);
		expect(screen.getByText("暂无加入申请")).toBeTruthy();
	});

	it("renders rows with applicant names and review actions", () => {
		const onReview = vi.fn();
		render(
			<JoinRequestTable
				{...baseProps}
				total={1}
				counts={{ pending: 1, approved: 0, rejected: 0 }}
				items={[
					{
						id: 7,
						domain_uuid: "d1",
						user_uuid: "u1",
						invite_id: 1,
						status: "pending",
						reviewed_by: "",
						reviewed_at: null,
						created_at: "2026-11-10T04:00:00Z",
						updated_at: "2026-11-10T04:00:00Z",
						name: "alice",
						display_name: "爱丽丝",
					},
				]}
				onReview={onReview}
			/>,
		);
		expect(screen.getByText("爱丽丝")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "通过" }));
		expect(onReview).toHaveBeenCalledWith(7, true);
		fireEvent.click(screen.getByRole("button", { name: "拒绝" }));
		expect(onReview).toHaveBeenCalledWith(7, false);
	});

	it("hides review actions for already reviewed rows", () => {
		render(
			<JoinRequestTable
				{...baseProps}
				status="approved"
				total={1}
				items={[
					{
						id: 8,
						domain_uuid: "d1",
						user_uuid: "u2",
						invite_id: 1,
						status: "approved",
						reviewed_by: "admin-1",
						reviewed_at: null,
						created_at: "2026-11-10T05:00:00Z",
						updated_at: "2026-11-10T05:00:00Z",
						name: "bob",
						display_name: "鲍勃",
					},
				]}
			/>,
		);
		expect(screen.queryByRole("button", { name: "通过" })).toBeNull();
		expect(screen.getByText("已通过")).toBeTruthy();
	});

	it("shows the error banner", () => {
		render(<JoinRequestTable {...baseProps} error="加载失败" />);
		expect(screen.getByRole("alert").textContent).toContain("加载失败");
	});

	it("加载态占位行与真实表头同为 4 列", () => {
		const { container } = render(<JoinRequestTable {...baseProps} loading />);
		expect(container.querySelectorAll("thead th")).toHaveLength(4);
		const cells = container.querySelectorAll("tbody td");
		expect(cells.length).toBeGreaterThan(0);
		expect(cells.length % 4).toBe(0);
	});

	it("分页使用 ManagePagination，文案与按钮样式与 users 基线一致", () => {
		const onPageChange = vi.fn();
		render(
			<JoinRequestTable
				{...baseProps}
				total={50}
				page={2}
				onPageChange={onPageChange}
			/>,
		);

		expect(spies.ManagePagination).toHaveBeenCalledTimes(1);
		expect(spies.ManagePagination.mock.calls[0][0]).toMatchObject({
			page: 2,
			totalPages: 5,
			total: 50,
		});
		expect(screen.getByText("第 2 / 5 页，共 50 条")).toBeTruthy();
		const prev = screen.getByRole("button", { name: "上一页" });
		const next = screen.getByRole("button", { name: "下一页" });
		expect(prev.getAttribute("class")).toBe(pageBtnClass);
		expect(next.getAttribute("class")).toBe(pageBtnClass);
		fireEvent.click(prev);
		fireEvent.click(next);
		expect(onPageChange.mock.calls).toEqual([[1], [3]]);
	});

	it("总数不超过每页条数时不渲染分页", () => {
		render(<JoinRequestTable {...baseProps} total={10} />);
		expect(spies.ManagePagination).not.toHaveBeenCalled();
		expect(screen.queryByRole("button", { name: "上一页" })).toBeNull();
	});
});
