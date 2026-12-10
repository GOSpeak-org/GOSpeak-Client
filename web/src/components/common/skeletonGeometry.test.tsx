import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import InviteCodeTable from "@/components/domain/InviteCodeTable";
import { JoinRequestTable } from "@/components/manage/domain/JoinRequestTable";
import MessageItem from "@/components/textRoom/MessageItem";
import OAuthProviderTable from "@/pages/(app)/manage/oauth/components/OAuthProviderTable";

afterEach(cleanup);

const skeletonClasses = (root: HTMLElement) =>
	Array.from(root.querySelectorAll('[data-slot="skeleton"]')).map(
		(el) => (el as HTMLElement).className,
	);

describe("骨架占位几何与真实排版 token 对齐", () => {
	it("JoinRequestTable 申请人骨架用 h-5/h-4 且无 gap", () => {
		const { container } = render(
			<JoinRequestTable
				items={[]}
				total={0}
				counts={{}}
				status="pending"
				keyword=""
				page={1}
				pageSize={10}
				loading
				error=""
				reviewing={0}
				onStatusChange={() => {}}
				onKeywordChange={() => {}}
				onSearch={() => {}}
				onPageChange={() => {}}
				onReview={() => {}}
			/>,
		);
		const firstCell = container.querySelector("tbody td") as HTMLElement;
		const wrapper = firstCell.querySelector("div") as HTMLElement;
		expect(wrapper.className).not.toContain("gap-");
		const classes = skeletonClasses(firstCell);
		expect(classes[0]).toContain("h-5");
		expect(classes[1]).toContain("h-4");
	});

	it("InviteCodeTable 备注骨架用 h-5 对齐 text-sm", () => {
		const { container } = render(
			<InviteCodeTable
				loading
				invites={[]}
				onDisable={() => {}}
				onShowRedemptions={() => {}}
			/>,
		);
		const firstCell = container.querySelector("tbody td") as HTMLElement;
		expect(skeletonClasses(firstCell)[0]).toContain("h-5");
	});

	it("OAuthProviderTable 操作骨架用 size-11 对齐图标按钮", () => {
		const { container } = render(
			<OAuthProviderTable
				loading
				providers={[]}
				deletingId={null}
				onEdit={() => {}}
				onDelete={() => {}}
			/>,
		);
		const cells = container.querySelectorAll("tbody td");
		expect(skeletonClasses(cells[5] as HTMLElement)[0]).toContain("size-11");
	});

	it("MessageItem 骨架行高为 leading-[1.375rem] 对应的 22px", () => {
		const { container } = render(<MessageItem loading coarsePointer={false} />);
		const row = container.firstElementChild as HTMLElement;
		const classes = skeletonClasses(row);
		expect(classes[1]).toContain("h-[22px]");
		expect(classes[2]).toContain("h-[22px]");
		expect(classes[3]).toContain("h-[22px]");
	});
});
