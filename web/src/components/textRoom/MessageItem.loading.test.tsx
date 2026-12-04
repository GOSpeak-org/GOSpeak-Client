import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import MessageItem from "./MessageItem";

afterEach(cleanup);

describe("MessageItem 加载态", () => {
	it("骨架行复用真实消息行的 72px 左内边距与绝对定位头像", () => {
		const { container } = render(<MessageItem loading coarsePointer={false} />);
		const row = container.firstElementChild as HTMLElement;
		expect(row.className).toContain("pl-[72px]");
		const avatar = row.querySelector('[data-slot="skeleton"]');
		expect(avatar?.className).toContain("size-10");
		expect(avatar?.className).toContain("absolute");
	});
});
