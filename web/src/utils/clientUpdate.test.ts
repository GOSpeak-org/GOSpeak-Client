import { afterEach, describe, expect, it, vi } from "vitest";
import { checkMobileUpdate } from "./clientUpdate";

interface FakeRelease {
	tag_name: string;
	body: string;
	html_url: string;
	draft: boolean;
	prerelease: boolean;
}

function release(
	tag_name: string,
	overrides: Partial<FakeRelease> = {},
): FakeRelease {
	return {
		tag_name,
		body: "发布说明",
		html_url:
			"https://github.com/GOSpeak-org/GOSpeak-Client/releases/tag/" + tag_name,
		draft: false,
		prerelease: false,
		...overrides,
	};
}

function stubReleases(body: unknown, status = 200) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => ({
			ok: status >= 200 && status < 300,
			status,
			json: async () => body,
		})),
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("checkMobileUpdate", () => {
	it("选择最新稳定的移动端版本并报告有新版本", async () => {
		stubReleases([
			release("gospeak-mobile-v1.3.0"),
			release("gospeak-mobile-v1.6.0-rc.1", { prerelease: true }),
			release("gospeak-mobile-v1.5.0"),
			release("gospeak-desktop-v9.9.9"),
			release("gospeak-mobile-v1.4.0", { draft: true }),
		]);

		const info = await checkMobileUpdate("1.4.0");

		expect(info.latest).toBe("1.5.0");
		expect(info.available).toBe(true);
		expect(info.comparable).toBe(true);
		expect(info.notes).toBe("发布说明");
		expect(info.url).toContain("gospeak-mobile-v1.5.0");
	});

	it("当前版本等于最新版本时不报新版本", async () => {
		stubReleases([release("gospeak-mobile-v1.5.0")]);

		const info = await checkMobileUpdate("1.5.0");

		expect(info.available).toBe(false);
		expect(info.comparable).toBe(true);
	});

	it("当前版本不可解析时标记为不可比较且不报新版本", async () => {
		stubReleases([release("gospeak-mobile-v9.0.0")]);

		const info = await checkMobileUpdate("dev");

		expect(info.comparable).toBe(false);
		expect(info.available).toBe(false);
	});

	it("发布说明按字符截断到 2000 字", async () => {
		stubReleases([
			release("gospeak-mobile-v1.5.0", { body: "长".repeat(2500) }),
		]);

		const info = await checkMobileUpdate("1.0.0");

		expect(Array.from(info.notes).length).toBe(2000);
	});

	it("GitHub 返回非 200 时抛出错误", async () => {
		stubReleases({}, 403);

		await expect(checkMobileUpdate("1.0.0")).rejects.toThrow("403");
	});

	it("拒绝非 http(s) 的发布页链接", async () => {
		stubReleases([
			release("gospeak-mobile-v1.5.0", { html_url: "javascript:alert(1)" }),
		]);

		const info = await checkMobileUpdate("1.0.0");

		expect(info.url).toBeNull();
	});
});
