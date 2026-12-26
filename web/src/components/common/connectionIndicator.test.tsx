import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/socket/lifecycle", () => ({ connect: vi.fn() }));
vi.mock("@/stores/socketStore", () => ({
	useSocketStore: (selector: (s: unknown) => unknown) =>
		selector({ connected: true, connecting: false, socketState: "open" }),
}));

import ConnectionIndicator from "./connectionIndicator";

afterEach(cleanup);

describe("ConnectionIndicator 命中区", () => {
	it("移动端连接状态按钮命中区 ≥44px（M3 / R5-2）", () => {
		render(<ConnectionIndicator />);
		const btn = screen.getByRole("button", { name: "实时连接：已连接" });
		expect(btn.className).toContain("min-h-8");
		expect(btn.className).toContain("min-w-8");
		expect(btn.className).toContain("max-md:min-h-11");
		expect(btn.className).toContain("max-md:min-w-11");
	});
});
