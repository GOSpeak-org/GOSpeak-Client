import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import InviteCodeTable from "./InviteCodeTable";

afterEach(cleanup);

const handlers = {
	onDisable: () => {},
	onShowRedemptions: () => {},
};

describe("InviteCodeTable 加载骨架", () => {
	it("加载态占位行与真实表头同为 6 列", () => {
		const { container } = render(
			<InviteCodeTable loading invites={[]} {...handlers} />,
		);
		expect(container.querySelectorAll("thead th")).toHaveLength(6);
		const cells = container.querySelectorAll("tbody td");
		expect(cells.length).toBeGreaterThan(0);
		expect(cells.length % 6).toBe(0);
	});

	it("有数据时渲染真实行且不出现骨架", () => {
		const invite = {
			id: 1,
			domain_uuid: "d1",
			code: "abcdefghijklmnop",
			label: "测试邀请码",
			used_count: 0,
			max_uses: 0,
			expires_at: null,
			disabled: false,
			created_at: "2026-11-10T04:00:00Z",
		} as unknown as React.ComponentProps<
			typeof InviteCodeTable
		>["invites"][number];
		const { container } = render(
			<InviteCodeTable invites={[invite]} {...handlers} />,
		);
		expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(
			0,
		);
		expect(container.querySelectorAll("tbody tr")).toHaveLength(1);
	});
});
