import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import InviteCodeTable from "./InviteCodeTable";

afterEach(cleanup);

const handlers = {
	onDisable: () => {},
	onShowRedemptions: () => {},
};

const invite = {
	id: 1,
	domain_uuid: "d1",
	code: "abcdefghijklmnopqrstuvwxyz234567",
	label: "测试邀请码",
	used_count: 2,
	max_uses: 5,
	expires_at: null,
	disabled: false,
	created_at: "2026-11-10T04:00:00Z",
} as unknown as React.ComponentProps<typeof InviteCodeTable>["invites"][number];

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

describe("InviteCodeTable 移动端卡片（M1）", () => {
	it("小屏卡片展示备注、完整码、有效期、已用上限、状态和操作", () => {
		const onDisable = vi.fn();
		const onShowRedemptions = vi.fn();
		const onCopyLink = vi.fn();
		const onShare = vi.fn();
		const { container } = render(
			<InviteCodeTable
				invites={[invite]}
				onDisable={onDisable}
				onShowRedemptions={onShowRedemptions}
				onCopyLink={onCopyLink}
				onShare={onShare}
			/>,
		);
		const cards = container.querySelector(
			'[data-slot="invite-cards"]',
		) as HTMLElement;
		expect(cards).toBeTruthy();
		expect(cards.className).toContain("md:hidden");
		expect(within(cards).getByText("测试邀请码")).toBeTruthy();
		expect(within(cards).getByText(invite.code)).toBeTruthy();
		expect(within(cards).getByText(/永久/)).toBeTruthy();
		expect(within(cards).getByText(/2 \/ 5/)).toBeTruthy();
		expect(within(cards).getByText("生效中")).toBeTruthy();

		fireEvent.click(
			within(cards).getByRole("button", { name: "复制邀请链接" }),
		);
		fireEvent.click(within(cards).getByRole("button", { name: "分享邀请" }));
		fireEvent.click(
			within(cards).getByRole("button", { name: "查看使用记录" }),
		);
		fireEvent.click(within(cards).getByRole("button", { name: "禁用" }));
		expect(onCopyLink).toHaveBeenCalledWith(invite);
		expect(onShare).toHaveBeenCalledWith(invite);
		expect(onShowRedemptions).toHaveBeenCalledWith(invite);
		expect(onDisable).toHaveBeenCalledWith(invite.id);
	});

	it("加载态同时渲染小屏骨架卡片", () => {
		const { container } = render(
			<InviteCodeTable loading invites={[]} {...handlers} />,
		);
		const cards = container.querySelector(
			'[data-slot="invite-cards"]',
		) as HTMLElement;
		expect(cards).toBeTruthy();
		expect(
			cards.querySelectorAll('[data-slot="skeleton"]').length,
		).toBeGreaterThan(0);
	});
});
