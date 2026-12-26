import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BackendUser } from "@gospeak/api-client/auth";
import type { MuteRecord } from "@gospeak/api-client/mute";
import { UsersTable } from "./UsersTable";

afterEach(cleanup);

const admin = {
	uuid: "11111111-aaaa-bbbb-cccc-000000000001",
	name: "admin",
	display_name: "管理员A",
	role: "admin",
} as unknown as BackendUser;

const baseProps = {
	users: [admin],
	muteMap: new Map<string, MuteRecord>(),
	canManageMute: true,
	canUpdateUser: true,
	canDeleteUser: true,
	selfUUID: "uuid-self",
	cancellingId: null,
	onRoleChange: vi.fn(),
	onMute: vi.fn(),
	onUnmute: vi.fn(),
	onDelete: vi.fn(),
};

describe("UsersTable 移动端卡片（M2）", () => {
	it("小屏卡片展示用户名、显示名、ID、角色、禁言状态与操作入口", () => {
		const onMute = vi.fn();
		const onDelete = vi.fn();
		const { container } = render(
			<UsersTable {...baseProps} onMute={onMute} onDelete={onDelete} />,
		);
		const cards = container.querySelector(
			'[data-slot="user-cards"]',
		) as HTMLElement;
		expect(cards).toBeTruthy();
		expect(cards.className).toContain("md:hidden");
		const table = container.querySelector("table") as HTMLElement;
		expect(table.className).toContain("hidden");
		expect(table.className).toContain("md:table");

		const card = within(cards)
			.getByText("管理员A")
			.closest("li") as HTMLElement;
		expect(card).toBeTruthy();
		expect(within(card).getAllByText("admin").length).toBeGreaterThan(0);
		expect(within(card).getByText("11111111")).toBeTruthy();
		expect(within(card).getByText("正常")).toBeTruthy();
		expect(
			within(card).getByRole("combobox", { name: "角色 管理员A" }),
		).toBeTruthy();

		fireEvent.click(within(card).getByTitle("禁言"));
		expect(onMute).toHaveBeenCalledWith(admin.uuid);
		fireEvent.click(within(card).getByTitle("删除用户"));
		expect(onDelete).toHaveBeenCalledWith(admin.uuid);
	});

	it("无禁言管理权限时卡片不渲染禁言状态与按钮", () => {
		const { container } = render(
			<UsersTable {...baseProps} canManageMute={false} />,
		);
		const cards = container.querySelector(
			'[data-slot="user-cards"]',
		) as HTMLElement;
		expect(within(cards).queryByText("正常")).toBeNull();
		expect(within(cards).queryByTitle("禁言")).toBeNull();
		expect(within(cards).queryByTitle("解除禁言")).toBeNull();
	});
});
