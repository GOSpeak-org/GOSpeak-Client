import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	checkMobileUpdate: vi.fn(),
}));

vi.mock("@/utils/clientUpdate", () => ({
	checkMobileUpdate: mocks.checkMobileUpdate,
}));

import { MobileUpdateSection } from "./mobileUpdateSection";

const newer = {
	current: "1.4.0",
	latest: "1.5.0",
	available: true,
	comparable: true,
	notes: "移动端发布说明",
	url: "https://github.com/GOSpeak-org/GOSpeak-Client/releases/tag/gospeak-mobile-v1.5.0",
};

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("移动端更新展示", () => {
	beforeEach(() => {
		mocks.checkMobileUpdate.mockResolvedValue(newer);
	});

	it("点击检查后展示最新版本、说明与发布页链接，且不提供下载按钮", async () => {
		render(<MobileUpdateSection />);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() => expect(screen.getByText("1.5.0")).toBeTruthy());
		expect(screen.getByText("移动端发布说明")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "前往发布页 ↗" }).getAttribute("href"),
		).toBe(newer.url);
		expect(screen.queryByRole("button", { name: /下载/ })).toBeNull();
	});

	it("已是最新版本时不显示新版本提示", async () => {
		mocks.checkMobileUpdate.mockResolvedValue({ ...newer, available: false });

		render(<MobileUpdateSection />);
		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() => expect(screen.getByText("已是最新版本")).toBeTruthy());
		expect(screen.queryByText("发现新版本")).toBeNull();
	});

	it("版本不可比较时给出明确提示而非「已是最新版本」", async () => {
		mocks.checkMobileUpdate.mockResolvedValue({
			...newer,
			comparable: false,
			available: false,
		});

		render(<MobileUpdateSection />);
		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() =>
			expect(screen.getByText(/当前版本无法比较/)).toBeTruthy(),
		);
		expect(screen.queryByText("已是最新版本")).toBeNull();
	});

	it("检查失败时展示错误文案", async () => {
		mocks.checkMobileUpdate.mockRejectedValue(new Error("网络异常"));

		render(<MobileUpdateSection />);
		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() =>
			expect(screen.getByText(/检查失败：网络异常/)).toBeTruthy(),
		);
	});
});
