import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DomainRoomTable from "./DomainRoomTable";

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

const pageBtnClass =
	"hover:bg-muted inline-flex h-7 max-md:min-h-11 cursor-pointer items-center rounded-sm px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50";

const baseProps = {
	rooms: [],
	loading: false,
	refreshing: false,
	error: null,
	page: 2,
	totalPages: 5,
	onPageChange: () => {},
	onEdit: () => {},
	onDelete: () => {},
};

afterEach(cleanup);

beforeEach(() => {
	spies.ManagePagination.mockClear();
});

describe("DomainRoomTable 统一分页", () => {
	it("使用 ManagePagination，按钮 class、文案与回调与 users 基线一致", () => {
		const onPageChange = vi.fn();
		const { container } = render(
			<DomainRoomTable {...baseProps} onPageChange={onPageChange} />,
		);

		expect(spies.ManagePagination).toHaveBeenCalledTimes(1);
		expect(spies.ManagePagination.mock.calls[0][0]).toMatchObject({
			page: 2,
			totalPages: 5,
		});
		expect(container.innerHTML).toContain(
			'<span class="text-faint-foreground text-xs">第 2 / 5 页</span>',
		);

		const prev = screen.getByRole("button", { name: "上一页" });
		const next = screen.getByRole("button", { name: "下一页" });
		expect(prev.getAttribute("class")).toBe(pageBtnClass);
		expect(next.getAttribute("class")).toBe(pageBtnClass);
		fireEvent.click(prev);
		fireEvent.click(next);
		expect(onPageChange.mock.calls).toEqual([[1], [3]]);
	});

	it("边界页禁用对应按钮", () => {
		render(<DomainRoomTable {...baseProps} page={1} totalPages={1} />);
		expect(
			(screen.getByRole("button", { name: "上一页" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
		expect(
			(screen.getByRole("button", { name: "下一页" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
	});
});
