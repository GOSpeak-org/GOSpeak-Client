import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Domain } from "@gospeak/api-client/domain";
import DiscoverDomainCard from "./DiscoverDomainCard";

afterEach(cleanup);

const domain = {
	uuid: "d1",
	name: "测试域",
	description: "描述",
	icon_url: "",
} as unknown as Domain;

function renderCard(extra: { joined?: boolean; pending?: boolean } = {}) {
	const onOpen = vi.fn();
	const onEnter = vi.fn();
	render(
		<DiscoverDomainCard
			domain={domain}
			joined={extra.joined ?? false}
			pending={extra.pending ?? false}
			onOpen={onOpen}
			onEnter={onEnter}
		/>,
	);
	return { onOpen, onEnter };
}

describe("DiscoverDomainCard 移动端按钮（M3）", () => {
	it("已加入域的进入按钮移动端至少 44px 高", () => {
		const { onEnter } = renderCard({ joined: true });
		const btn = screen.getByRole("button", { name: "进入" });
		expect(btn.className).toContain("max-sm:min-h-11");
		fireEvent.click(btn);
		expect(onEnter).toHaveBeenCalled();
	});

	it("审核中与查看并加入按钮同样满足移动端高度", () => {
		renderCard({ joined: false, pending: true });
		expect(
			screen.getByRole("button", { name: "申请审核中" }).className,
		).toContain("max-sm:min-h-11");
		cleanup();
		const { onOpen } = renderCard({ joined: false, pending: false });
		const btn = screen.getByRole("button", { name: "查看并加入" });
		expect(btn.className).toContain("max-sm:min-h-11");
		fireEvent.click(btn);
		expect(onOpen).toHaveBeenCalled();
	});
});
