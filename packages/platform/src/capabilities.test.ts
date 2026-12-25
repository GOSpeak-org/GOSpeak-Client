import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
	desktopClipboard: vi.fn(),
	desktopServer: vi.fn(),
	mobilePush: vi.fn(),
	mobileServer: vi.fn(),
}));

vi.mock("@gospeak/desktop", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@gospeak/desktop")>();
	return {
		...actual,
		createClipboard: calls.desktopClipboard,
		createServerConfig: calls.desktopServer,
	};
});

vi.mock("@gospeak/mobile-capabilities", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@gospeak/mobile-capabilities")>();
	return {
		...actual,
		createPush: calls.mobilePush,
		createServerConfig: calls.mobileServer,
	};
});

beforeEach(() => {
	calls.desktopClipboard
		.mockReset()
		.mockReturnValue({ kind: "desktop-clipboard" });
	calls.desktopServer.mockReset().mockReturnValue({ kind: "desktop-server" });
	calls.mobilePush.mockReset().mockReturnValue({ kind: "mobile-push" });
	calls.mobileServer.mockReset().mockReturnValue({ kind: "mobile-server" });
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetModules();
});

async function loadPlatform(
	target: "web" | "desktop" | "mobile",
	options: { mygo?: boolean } = {},
) {
	vi.resetModules();
	vi.stubGlobal("__GOSPEAK_TARGET__", target);
	if (options.mygo) vi.stubGlobal("mygo", {});
	return import("./index");
}

describe("platform 能力门面分派", () => {
	it("web 构建：serverConfig/clipboard 走 desktop 实现，push 走移动降级实现", async () => {
		const platform = await loadPlatform("web");

		expect(platform.BUILD_TARGET).toBe("web");
		expect(platform.WEB_BUILD).toBe(true);
		expect(platform.createServerConfig()).toEqual({ kind: "desktop-server" });
		expect(platform.createClipboard()).toEqual({ kind: "desktop-clipboard" });
		expect(platform.createPush()).toEqual({ kind: "mobile-push" });
		expect(calls.mobileServer).not.toHaveBeenCalled();
	});

	it("desktop 构建：即使没有 mygo 宿主，构建期常量也优先选择桌面实现", async () => {
		const platform = await loadPlatform("desktop");

		expect(platform.BUILD_TARGET).toBe("desktop");
		expect(platform.DESKTOP_BUILD).toBe(true);
		expect(platform.createServerConfig()).toEqual({ kind: "desktop-server" });
		expect(platform.createClipboard()).toEqual({ kind: "desktop-clipboard" });
		expect(calls.mobileServer).not.toHaveBeenCalled();
	});

	it("mobile 构建：serverConfig 分派到移动原生实现", async () => {
		const platform = await loadPlatform("mobile");

		expect(platform.BUILD_TARGET).toBe("mobile");
		expect(platform.MOBILE_BUILD).toBe(true);
		expect(platform.createServerConfig()).toEqual({ kind: "mobile-server" });
		expect(platform.createPush()).toEqual({ kind: "mobile-push" });
		expect(calls.desktopServer).not.toHaveBeenCalled();
	});
});
