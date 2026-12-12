import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UpdatePanel } from "./updatePanel";
import type { UpdateCheckResult, UpdateSource } from "./types";

const base: UpdateCheckResult = {
	current: "1.4.0",
	latest: "1.5.0",
	available: true,
	comparable: true,
	notes: "发布说明",
	url: "https://github.com/GOSpeak-org/GOSpeak-Client/releases/tag/gospeak-mobile-v1.5.0",
};

function source(overrides: Partial<UpdateSource> = {}): UpdateSource {
	return {
		currentVersion: async () => "1.4.0",
		check: async () => base,
		...overrides,
	};
}

afterEach(cleanup);

describe("UpdatePanel 只展示不安装（移动端 / Web / 服务端）", () => {
	it("检查后展示新版本、说明与发布页链接，不出现下载按钮", async () => {
		render(<UpdatePanel source={source()} />);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() => expect(screen.getByText("1.5.0")).toBeTruthy());
		expect(screen.getByText("发布说明")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "前往发布页 ↗" }).getAttribute("href"),
		).toBe(base.url);
		expect(screen.queryByRole("button", { name: /下载/ })).toBeNull();
	});

	it("已是最新版本时展示当前版本", async () => {
		render(
			<UpdatePanel
				source={source({ check: async () => ({ ...base, available: false }) })}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() => expect(screen.getByText(/已是最新版本/)).toBeTruthy());
		expect(screen.queryByText("发现新版本")).toBeNull();
	});

	it("版本不可比较时明确提示，而不是报「已是最新版本」", async () => {
		render(
			<UpdatePanel
				source={source({
					check: async () => ({ ...base, comparable: false, available: false }),
				})}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() =>
			expect(screen.getByText(/当前版本无法比较/)).toBeTruthy(),
		);
		expect(screen.queryByText(/已是最新版本/)).toBeNull();
	});

	it("检查失败时展示错误文案", async () => {
		render(
			<UpdatePanel
				source={source({
					check: async () => {
						throw new Error("网络异常");
					},
				})}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() =>
			expect(screen.getByText(/检查\/下载失败：网络异常/)).toBeTruthy(),
		);
	});
});

describe("UpdatePanel 支持安装（桌面端）", () => {
	it("检查到新版本后自动下载并提示落盘文件名", async () => {
		const install = vi.fn(
			async () => "gospeak-desktop-v1.5.0-darwin-arm64.dmg",
		);
		render(
			<UpdatePanel
				source={source({
					check: async () => ({
						...base,
						assetName: "gospeak-desktop-v1.5.0-darwin-arm64.dmg",
						assetUrl: "https://github.com/x/y.dmg",
					}),
					install,
				})}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() => expect(install).toHaveBeenCalledTimes(1));
		await waitFor(() =>
			expect(screen.getByText(/已下载到 ~\/Downloads\//)).toBeTruthy(),
		);
	});

	it("没有匹配安装包时提示前往发布页", async () => {
		render(
			<UpdatePanel
				source={source({
					check: async () => ({ ...base, assetName: "", assetUrl: undefined }),
					install: vi.fn(async () => ""),
				})}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "检查更新" }));

		await waitFor(() =>
			expect(screen.getByText(/暂无匹配安装包/)).toBeTruthy(),
		);
	});
});
