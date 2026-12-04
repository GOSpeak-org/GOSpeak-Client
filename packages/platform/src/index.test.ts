import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

/**
 * 三种构建目标必须收敛到同一组派生规则：任何时刻只有一个 *_BUILD 为真，
 * WEB_BUILD 由「非桌面且非移动」唯一决定。这里用 stubGlobal + resetModules
 * 在同一测试进程里覆盖三个目标，避免为每种目标单跑一次 vitest。
 */
describe("build flags / 三目标一致性", () => {
	for (const target of ["web", "desktop", "mobile"] as const) {
		it(`BUILD_TARGET=${target} 时 WEB_BUILD 唯一且一致`, async () => {
			vi.resetModules();
			vi.stubGlobal("__GOSPEAK_TARGET__", target);
			const flags = await import("./index");

			expect(flags.BUILD_TARGET).toBe(target);
			expect(flags.DESKTOP_BUILD).toBe(target === "desktop");
			expect(flags.MOBILE_BUILD).toBe(target === "mobile");
			expect(flags.WEB_BUILD).toBe(target === "web");
			expect(flags.WEB_BUILD).toBe(
				!flags.DESKTOP_BUILD && !flags.MOBILE_BUILD,
			);
			expect(
				[
					flags.DESKTOP_BUILD,
					flags.MOBILE_BUILD,
					flags.WEB_BUILD,
				].filter(Boolean),
			).toHaveLength(1);
		});
	}

	it("未注入 token 时按 web 兜底", async () => {
		vi.resetModules();
		const flags = await import("./index");
		expect(flags.BUILD_TARGET).toBe("web");
		expect(flags.WEB_BUILD).toBe(true);
	});
});
