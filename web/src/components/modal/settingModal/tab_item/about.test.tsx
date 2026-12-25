import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	currentVersion: vi.fn(() => Promise.resolve("1.5.0-rc.1")),
	checkRelease: vi.fn(),
	downloadRelease: vi.fn(),
	openReleasePage: vi.fn(),
	openExternal: vi.fn(() => Promise.resolve()),
	onProgress: vi.fn(() => () => {}),
	logsPath: vi.fn(() => Promise.resolve("")),
	inDesktop: vi.fn(() => true),
	getServerVersion: vi.fn(),
	checkServerUpdate: vi.fn(),
	checkWebUpdate: vi.fn(),
	checkMobileUpdate: vi.fn(),
}));

vi.mock("@gospeak/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform")>()),
	inDesktop: () => mocks.inDesktop(),
	createUpdater: () => ({
		currentVersion: mocks.currentVersion,
		checkRelease: mocks.checkRelease,
		downloadRelease: mocks.downloadRelease,
		openReleasePage: mocks.openReleasePage,
		onProgress: mocks.onProgress,
	}),
	createBrowser: () => ({ openExternal: mocks.openExternal }),
	createClientLog: () => ({ logsPath: mocks.logsPath, revealLogs: vi.fn() }),
}));

vi.mock("@gospeak/api-client/system", () => ({
	getServerVersion: mocks.getServerVersion,
	checkServerUpdate: mocks.checkServerUpdate,
}));

vi.mock("@/utils/clientUpdate", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/utils/clientUpdate")>();
	return {
		...actual,
		checkWebUpdate: mocks.checkWebUpdate,
		checkMobileUpdate: mocks.checkMobileUpdate,
	};
});

import AboutTab, { AboutContent } from "./about";

const availableRelease = {
	available: true,
	version: "9.9.9",
	notes: "新版本说明",
	current: "1.1.0-rc.1",
	assetName: "gospeak-desktop-v9.9.9-darwin-arm64.dmg",
	url: "https://github.com/GOSpeak-org/GOSpeak-Client/releases/download/x/y.dmg",
};

const serverInfo = {
	current: "1.5.0",
	latest: "1.6.0",
	available: true,
	notes: "服务端发布说明",
	url: "https://github.com/GOSpeak-org/GOSpeak-Server/releases/tag/gospeak-server-v1.6.0",
};

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

beforeEach(() => {
	mocks.inDesktop.mockReturnValue(true);
	mocks.checkRelease.mockResolvedValue(availableRelease);
	mocks.downloadRelease.mockResolvedValue(undefined);
	mocks.getServerVersion.mockResolvedValue({ version: "1.5.0", commit: "abc" });
	mocks.checkServerUpdate.mockResolvedValue(serverInfo);
});

describe("关于页 桌面端检查即下载", () => {
	it("检查到匹配安装包后自动下载，不需要二次点击下载按钮", async () => {
		render(<AboutTab.component />);

		fireEvent.click(screen.getAllByRole("button", { name: "检查更新" })[0]);

		await waitFor(() =>
			expect(mocks.downloadRelease).toHaveBeenCalledWith(availableRelease.url),
		);
		expect(screen.queryByRole("button", { name: "下载更新" })).toBeNull();
		expect(screen.getByText("9.9.9")).toBeTruthy();
		expect(screen.getByText("新版本说明")).toBeTruthy();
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
		fireEvent.click(screen.getAllByRole("button", { name: "检查更新" })[0]);

		await waitFor(() => expect(screen.getByText(/已是最新版本/)).toBeTruthy());
		expect(mocks.downloadRelease).not.toHaveBeenCalled();
	});

	it("无匹配安装包时提供发布页入口", async () => {
		mocks.checkRelease.mockResolvedValue({
			...availableRelease,
			assetName: "",
			url: "",
		});

		render(<AboutTab.component />);
		fireEvent.click(screen.getAllByRole("button", { name: "检查更新" })[0]);

		await waitFor(() =>
			expect(screen.getByRole("button", { name: "前往发布页" })).toBeTruthy(),
		);
		fireEvent.click(screen.getByRole("button", { name: "前往发布页" }));
		expect(mocks.openReleasePage).toHaveBeenCalled();
	});
});

describe("关于页 版本与更新分区", () => {
	it("客户端版本以宿主版本为准，而不是前端构建版本", async () => {
		// 宿主构建版本与前端 bundle 版本可以不同：界面必须显示宿主版本，
		// 因为它才是 CheckRelease 用来比较的值。
		mocks.currentVersion.mockResolvedValue("2.0.0-host");
		mocks.checkRelease.mockResolvedValue({
			...availableRelease,
			available: false,
			current: "2.0.0-host",
			version: "2.0.0-host",
		});

		render(<AboutTab.component />);

		await waitFor(() => expect(screen.getByText("2.0.0-host")).toBeTruthy());
		expect(screen.queryByText(__APP_VERSION__)).toBeNull();
	});

	it("客户端更新与服务端更新是两个独立分区，各有一个检查入口", async () => {
		render(<AboutTab.component />);

		expect(screen.getByText("客户端更新")).toBeTruthy();
		expect(screen.getByText("服务端更新")).toBeTruthy();
		expect(screen.getAllByRole("button", { name: "检查更新" })).toHaveLength(2);
	});

	it("服务端更新分区走服务端接口并展示其发布说明", async () => {
		render(<AboutTab.component />);

		fireEvent.click(screen.getAllByRole("button", { name: "检查更新" })[1]);

		await waitFor(() => expect(mocks.checkServerUpdate).toHaveBeenCalled());
		await waitFor(() => expect(screen.getByText("1.6.0")).toBeTruthy());
		expect(screen.getByText("服务端发布说明")).toBeTruthy();
	});
});

describe("AboutContent 复用", () => {
	it("不含 Page 标题壳，客户端版本仍可见", () => {
		mocks.inDesktop.mockReturnValue(false);
		mocks.checkWebUpdate.mockResolvedValue({
			current: "1.5.0",
			latest: "1.5.0",
			available: false,
			comparable: true,
			notes: "",
			url: null,
		});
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
		mocks.checkWebUpdate.mockResolvedValue({
			current: "1.5.0",
			latest: "1.5.0",
			available: false,
			comparable: true,
			notes: "",
			url: null,
		});
		render(<AboutTab.component />);
		const link = screen.getByRole("link", { name: "GitHub ↗" });
		expect(link.getAttribute("href")).toBe(repoURL);
		fireEvent.click(link);
		expect(mocks.openExternal).not.toHaveBeenCalled();
	});
});
