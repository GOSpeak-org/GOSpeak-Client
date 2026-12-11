import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	checkRelease: vi.fn(),
	downloadRelease: vi.fn(),
	openReleasePage: vi.fn(),
	openExternal: vi.fn(() => Promise.resolve()),
	onProgress: vi.fn(() => () => {}),
	logsPath: vi.fn(() => Promise.resolve("")),
	inDesktop: vi.fn(() => true),
}));

vi.mock("@gospeak/desktop", () => ({
	inDesktop: () => mocks.inDesktop(),
	createUpdater: () => ({
		checkRelease: mocks.checkRelease,
		downloadRelease: mocks.downloadRelease,
		openReleasePage: mocks.openReleasePage,
		onProgress: mocks.onProgress,
	}),
	createBrowser: () => ({ openExternal: mocks.openExternal }),
	createClientLog: () => ({ logsPath: mocks.logsPath, revealLogs: vi.fn() }),
}));

import AboutTab, { AboutContent } from "./about";

const availableRelease = {
	available: true,
	version: "9.9.9",
	notes: "新版本说明",
	current: "1.1.0-rc.1",
	assetName: "gospeak-desktop-v9.9.9-darwin-arm64.dmg",
	url: "https://github.com/GOSpeak-org/GOSpeak-Client/releases/download/x/y.dmg",
};

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("关于页 桌面端检查即下载", () => {
	beforeEach(() => {
		mocks.inDesktop.mockReturnValue(true);
		mocks.checkRelease.mockResolvedValue(availableRelease);
		mocks.downloadRelease.mockResolvedValue(undefined);
	});

	it("检查到匹配安装包后自动下载，不需要二次点击下载按钮", async () => {
		render(<AboutTab.component />);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() =>
			expect(mocks.downloadRelease).toHaveBeenCalledWith(availableRelease.url),
		);
		expect(screen.queryByRole("button", { name: "下载更新" })).toBeNull();
		expect(screen.getByText("9.9.9")).toBeTruthy();
		expect(screen.getByText("新版本说明")).toBeTruthy();
	});

	it("下载完成提示落盘文件名", async () => {
		render(<AboutTab.component />);
		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() => expect(screen.getByText(/已下载到 ~/)).toBeTruthy());
	});

	it("已是最新版本时不触发下载", async () => {
		mocks.checkRelease.mockResolvedValue({
			available: false,
			version: "1.1.0-rc.1",
			notes: "",
			current: "1.1.0-rc.1",
			assetName: "",
			url: "",
		});

		render(<AboutTab.component />);
		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() => expect(screen.getByText("已是最新版本")).toBeTruthy());
		expect(mocks.downloadRelease).not.toHaveBeenCalled();
	});

	it("无匹配安装包时提供发布页入口", async () => {
		mocks.checkRelease.mockResolvedValue({
			...availableRelease,
			assetName: "",
			url: "",
		});

		render(<AboutTab.component />);
		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() =>
			expect(screen.getByRole("button", { name: "前往发布页" })).toBeTruthy(),
		);
		fireEvent.click(screen.getByRole("button", { name: "前往发布页" }));
		expect(mocks.openReleasePage).toHaveBeenCalled();
	});

	it("Web 环境不渲染桌面更新区块", () => {
		mocks.inDesktop.mockReturnValue(false);
		render(<AboutTab.component />);
		expect(screen.queryByRole("button", { name: "检查更新" })).toBeNull();
	});
});

describe("AboutContent 复用", () => {
	it("不含 Page 标题壳，客户端版本仍可见", () => {
		mocks.inDesktop.mockReturnValue(false);
		const { container } = render(<AboutContent />);
		expect(container.querySelector("h3")).toBeNull();
		expect(screen.getByText("客户端版本")).toBeTruthy();
	});
});

describe("关于页 项目地址", () => {
	const repoURL = "https://github.com/GOSpeak-org/GOSpeak-Client";

	it("桌面端点击项目地址走宿主系统浏览器", () => {
		mocks.inDesktop.mockReturnValue(true);
		render(<AboutTab.component />);
		const link = screen.getByRole("link", { name: "GitHub ↗" });
		expect(link.getAttribute("href")).toBe(repoURL);
		fireEvent.click(link);
		expect(mocks.openExternal).toHaveBeenCalledWith(repoURL);
	});

	it("Web 端点击项目地址保留默认新标签行为", () => {
		mocks.inDesktop.mockReturnValue(false);
		render(<AboutTab.component />);
		const link = screen.getByRole("link", { name: "GitHub ↗" });
		expect(link.getAttribute("href")).toBe(repoURL);
		fireEvent.click(link);
		expect(mocks.openExternal).not.toHaveBeenCalled();
	});
});
