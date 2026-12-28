import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (opts: Record<string, unknown>) => opts,
}));
vi.mock("@/components/profile/profileForm", () => ({
	default: () => <div>资料表单</div>,
}));

import { ProfilePage } from "./-profilePage";

afterEach(cleanup);

describe("个人资料页", () => {
	it("页面主标题使用 h1（R2-7）", () => {
		render(<ProfilePage />);
		expect(
			screen.getByRole("heading", { level: 1, name: "个人资料" }),
		).toBeTruthy();
		expect(screen.getByText("资料表单")).toBeTruthy();
	});
});
