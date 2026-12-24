import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button";

describe("Button 移动端触控尺寸（M3）", () => {
	it.each(["xs", "sm", "default", "icon", "icon-xs"] as const)(
		"%s 尺寸在移动端至少 44×44px",
		(size) => {
			const cls = buttonVariants({ size });
			expect(cls).toContain("max-sm:min-h-11");
			expect(cls).toContain("max-sm:min-w-11");
		},
	);
});
