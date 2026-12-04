import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import * as Skeletons from "./Skeletons";
import { AppLoadingSpinner, LoadingRegion, SkeletonPage } from "./Skeletons";

afterEach(cleanup);

describe("Skeletons 应用级外壳", () => {
	it("只导出应用级加载外壳，不保留通用近似骨架", () => {
		const removed = [
			"SkeletonTableRows",
			"SkeletonListRows",
			"SkeletonChatMessages",
			"SkeletonNotificationList",
			"SkeletonNotificationDetail",
			"SkeletonIconRail",
			"SkeletonCardGrid",
			"SkeletonForm",
			"SkeletonLine",
		];
		for (const name of removed) {
			expect(name in Skeletons).toBe(false);
		}
	});

	it("LoadingRegion 暴露 status 语义与读屏文案", () => {
		const { getByRole } = render(
			<LoadingRegion label="正在加载用户">
				<div>加载内容</div>
			</LoadingRegion>,
		);
		const region = getByRole("status");
		expect(region.getAttribute("aria-busy")).toBe("true");
		expect(region.getAttribute("aria-label")).toBe("正在加载用户");
	});

	it("AppLoadingSpinner 以居中转圈暴露 status 语义", () => {
		const { getByRole } = render(<AppLoadingSpinner />);
		const region = getByRole("status");
		expect(region.getAttribute("aria-label")).toBe("正在加载");
		expect(region.querySelector(".animate-spin")).not.toBeNull();
	});

	it("SkeletonPage 保留页面加载骨架的可访问性契约", () => {
		const { getByRole } = render(<SkeletonPage />);
		const region = getByRole("status");
		expect(region.getAttribute("aria-label")).toBe("页面加载中");
		expect(region.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(5);
	});
});
