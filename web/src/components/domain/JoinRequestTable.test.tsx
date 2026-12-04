import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { JoinRequestTable } from "./JoinRequestTable";

afterEach(cleanup);

const baseProps = {
	items: [],
	total: 0,
	counts: {},
	status: "pending" as const,
	keyword: "",
	page: 1,
	pageSize: 10,
	loading: true,
	error: "",
	reviewing: 0,
	onStatusChange: () => {},
	onKeywordChange: () => {},
	onSearch: () => {},
	onPageChange: () => {},
	onReview: () => {},
};

describe("JoinRequestTable 加载骨架", () => {
	it("加载态占位行与真实表头同为 4 列", () => {
		const { container } = render(<JoinRequestTable {...baseProps} />);
		expect(container.querySelectorAll("thead th")).toHaveLength(4);
		const cells = container.querySelectorAll("tbody td");
		expect(cells.length).toBeGreaterThan(0);
		expect(cells.length % 4).toBe(0);
	});
});
