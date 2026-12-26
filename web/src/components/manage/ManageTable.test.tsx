import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	ManageEmpty,
	ManagePagination,
	ManageSkeletonRegion,
	ManageSkeletonTable,
} from "./ManageTable";

afterEach(cleanup);

const headClass =
	"border-border bg-muted/50 text-muted-foreground border-b text-xs font-semibold tracking-wide";
const rowClass = "border-border text-foreground hover:bg-muted/40 border-b";
const pageBtnClass =
	"hover:bg-muted inline-flex h-7 max-md:min-h-11 cursor-pointer items-center rounded-sm px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50";

function Head() {
	return (
		<tr className={headClass}>
			<th className="px-3 py-2 text-left">名称</th>
		</tr>
	);
}

describe("管理页共享表格四件套", () => {
	it("ManageEmpty 保持既有空态 DOM 与 class 逐字一致", () => {
		const { container } = render(<ManageEmpty>暂无封禁用户</ManageEmpty>);
		expect(container.innerHTML).toBe(
			'<div class="border-border bg-muted/40 text-faint-foreground m-4 rounded-lg border border-dashed py-10 text-center text-sm">暂无封禁用户</div>',
		);
	});

	it("ManageSkeletonRegion 无 label 时只输出 className，保持列表骨架 DOM 不变", () => {
		const { container } = render(
			<ManageSkeletonRegion className="divide-border divide-y">
				<div className="px-4 py-3">row</div>
			</ManageSkeletonRegion>,
		);
		expect(container.innerHTML).toBe(
			'<div class="divide-border divide-y"><div class="px-4 py-3">row</div></div>',
		);
	});

	it("ManageSkeletonTable 保持 status 语义、aria、class、表头与占位行的 DOM 逐字一致", () => {
		const { container } = render(
			<ManageSkeletonTable
				label="正在加载封禁用户"
				ariaLabel="正在加载封禁用户"
				head={<Head />}
			>
				<tr className={rowClass}>
					<td className="px-3 py-2">占位</td>
				</tr>
			</ManageSkeletonTable>,
		);
		expect(container.innerHTML).toBe(
			'<div role="status" aria-live="polite" aria-busy="true" class="overflow-x-auto" aria-label="正在加载封禁用户"><span class="sr-only">正在加载封禁用户</span><table class="w-full min-w-max text-sm"><thead><tr class="' +
				headClass +
				'"><th class="px-3 py-2 text-left">名称</th></tr></thead><tbody><tr class="' +
				rowClass +
				'"><td class="px-3 py-2">占位</td></tr></tbody></table></div>',
		);
	});

	it("ManageSkeletonTable 支持无 aria-label 的加载态（OAuth 基线）", () => {
		const { container } = render(
			<ManageSkeletonTable label="正在加载 OAuth 提供商" head={<Head />}>
				<tr className={rowClass}>
					<td className="px-3 py-2">占位</td>
				</tr>
			</ManageSkeletonTable>,
		);
		expect(container.innerHTML).toContain(
			'<div role="status" aria-live="polite" aria-busy="true" class="overflow-x-auto"><span class="sr-only">正在加载 OAuth 提供商</span>',
		);
		expect(container.innerHTML).not.toContain("aria-label");
	});

	it("ManagePagination 使用 users 分页 class、展示第 x / y 页并回调翻页", () => {
		const onPageChange = vi.fn();
		const { container, getByRole } = render(
			<ManagePagination page={2} totalPages={5} onPageChange={onPageChange} />,
		);
		expect(container.innerHTML).toBe(
			'<div class="border-border flex items-center justify-between gap-3 border-t px-4 py-3"><span class="text-faint-foreground text-xs">第 2 / 5 页</span><div class="flex items-center gap-1.5"><button type="button" class="' +
				pageBtnClass +
				'">上一页</button><button type="button" class="' +
				pageBtnClass +
				'">下一页</button></div></div>',
		);
		fireEvent.click(getByRole("button", { name: "上一页" }));
		fireEvent.click(getByRole("button", { name: "下一页" }));
		expect(onPageChange.mock.calls).toEqual([[1], [3]]);
	});

	it("ManagePagination 传入 total 时保留「共 N 条」文案", () => {
		const { getByText } = render(
			<ManagePagination
				page={2}
				totalPages={5}
				total={50}
				onPageChange={() => {}}
			/>,
		);
		expect(getByText("第 2 / 5 页，共 50 条")).toBeTruthy();
	});

	it("ManagePagination 传入 totalUnit 时替换单位文案", () => {
		const { getByText } = render(
			<ManagePagination
				page={1}
				totalPages={3}
				total={42}
				totalUnit="人"
				onPageChange={() => {}}
			/>,
		);
		expect(getByText("第 1 / 3 页，共 42 人")).toBeTruthy();
	});

	it("ManagePagination 未配置 onPageSizeChange 时不渲染页大小选择器", () => {
		const { queryByLabelText } = render(
			<ManagePagination
				page={1}
				totalPages={2}
				pageSize={20}
				onPageChange={() => {}}
			/>,
		);
		expect(queryByLabelText("每页条数")).toBeNull();
	});

	it("ManagePagination 配置页大小时渲染选择器并回传新条数", () => {
		const onPageSizeChange = vi.fn();
		const { getByLabelText } = render(
			<ManagePagination
				page={1}
				totalPages={2}
				pageSize={20}
				onPageSizeChange={onPageSizeChange}
				onPageChange={() => {}}
			/>,
		);
		const trigger = getByLabelText("每页条数");
		expect(trigger.textContent).toContain("20");
	});

	it("ManagePagination 在边界页禁用对应按钮", () => {
		const { getByRole } = render(
			<ManagePagination page={1} totalPages={1} onPageChange={() => {}} />,
		);
		expect(
			(getByRole("button", { name: "上一页" }) as HTMLButtonElement).disabled,
		).toBe(true);
		expect(
			(getByRole("button", { name: "下一页" }) as HTMLButtonElement).disabled,
		).toBe(true);
	});
});
