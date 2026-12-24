import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/memberSidebar/memberSidebar", () => ({
	default: ({ fullWidth }: { fullWidth?: boolean }) => (
		<div data-testid="member-sidebar" data-fullwidth={String(!!fullWidth)} />
	),
}));

import MembersDrawer from "./membersDrawer";

afterEach(cleanup);

describe("MembersDrawer", () => {
	it("打开时以右侧抽屉呈现全宽成员列表，Esc 请求关闭", () => {
		const onOpenChange = vi.fn();
		render(
			<MembersDrawer
				open
				onOpenChange={onOpenChange}
				mode="chat"
				onStartChat={() => {}}
			/>,
		);

		expect(screen.getByRole("dialog", { name: "成员" })).toBeTruthy();
		expect(screen.getByTestId("member-sidebar").dataset.fullwidth).toBe("true");

		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		expect(onOpenChange).toHaveBeenCalledWith(false);
	});

	it("关闭时不渲染成员内容", () => {
		render(<MembersDrawer open={false} onOpenChange={() => {}} mode="room" />);
		expect(screen.queryByTestId("member-sidebar")).toBeNull();
	});
});
