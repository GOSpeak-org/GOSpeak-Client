import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOBILE_BUILD } from "../conditional";
import { createDeepLink, normalizeDeepLink } from "./deeplink";

/** 合法的 36 位邀请码（字符集 [A-HJ-NP-Z2-9]）。 */
const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ234567892345";
/** 另一条合法邀请码，用来区分两次归一化的结果。 */
const CODE2 = "234567892345ABCDEFGHJKLMNPQRSTUVWXYZ";

const { listeners, plugin, registerPlugin } = vi.hoisted(() => {
	const listeners = new Map<string, (payload: unknown) => void>();
	const plugin = {
		getLaunchUrl: vi.fn(async () => ({ url: "" })),
		addListener: vi.fn(
			async (event: string, handler: (payload: unknown) => void) => {
				listeners.set(event, handler);
				return { remove: async () => {} };
			},
		),
	};
	return { listeners, plugin, registerPlugin: vi.fn(() => plugin) };
});

vi.mock("@capacitor/core", () => ({ registerPlugin }));

beforeEach(() => {
	listeners.clear();
	registerPlugin.mockClear();
	registerPlugin.mockImplementation(() => plugin);
	plugin.getLaunchUrl.mockReset();
	plugin.getLaunchUrl.mockImplementation(async () => ({ url: "" }));
	plugin.addListener.mockClear();
	plugin.addListener.mockImplementation(
		async (event: string, handler: (payload: unknown) => void) => {
			listeners.set(event, handler);
			return { remove: async () => {} };
		},
	);
});

afterEach(() => {
	vi.restoreAllMocks();
});

const waitForLinkListener = () =>
	vi.waitFor(() => expect(plugin.addListener).toHaveBeenCalledTimes(1));

describe("normalizeDeepLink", () => {
	it("converts the invite scheme to an in-app path", () => {
		expect(normalizeDeepLink(`gospeak://invite/d/${CODE}`)).toBe(
			`/invite/d/${CODE}`,
		);
		// 与桌面端 deeplink.go 的测试同形：路径形式同样只取邀请路径。
		expect(normalizeDeepLink(`gospeak:///invite/d/${CODE}`)).toBe(
			`/invite/d/${CODE}`,
		);
	});

	it("keeps an already normalized invite path", () => {
		expect(normalizeDeepLink(`/invite/d/${CODE}`)).toBe(`/invite/d/${CODE}`);
	});

	it("accepts an https invite link and keeps only the path", () => {
		expect(
			normalizeDeepLink(`https://gospeak.example/invite/d/${CODE}?from=x`),
		).toBe(`/invite/d/${CODE}`);
	});

	it("uppercases the invite code", () => {
		expect(normalizeDeepLink(`gospeak://invite/d/${CODE.toLowerCase()}`)).toBe(
			`/invite/d/${CODE}`,
		);
	});

	it("rejects a protocol-relative URL", () => {
		expect(normalizeDeepLink("//evil.com")).toBeNull();
		expect(normalizeDeepLink("//evil.com/settings")).toBeNull();
	});

	it("rejects an invite code that is not 36 characters", () => {
		expect(normalizeDeepLink("gospeak://invite/d/ABC123")).toBeNull();
		expect(normalizeDeepLink(`/invite/d/${CODE.slice(1)}`)).toBeNull();
	});

	it("rejects invite codes with ambiguous characters", () => {
		// I / O / 0 / 1 不在字符集里，与后端生成规则一致。
		const withI = `${CODE.slice(0, 35)}I`;
		const withZero = `${CODE.slice(0, 35)}0`;
		expect(normalizeDeepLink(`gospeak://invite/d/${withI}`)).toBeNull();
		expect(normalizeDeepLink(`gospeak://invite/d/${withZero}`)).toBeNull();
	});

	it("rejects an invite code with trailing garbage", () => {
		expect(normalizeDeepLink(`gospeak://invite/d/${CODE}x`)).toBeNull();
	});

	it("rejects in-app paths outside the invite route", () => {
		expect(normalizeDeepLink("/settings")).toBeNull();
		expect(normalizeDeepLink("/invite/d")).toBeNull();
	});

	it("rejects foreign schemes without an invite path", () => {
		expect(normalizeDeepLink("https://evil.example/invite/d/x")).toBeNull();
		expect(normalizeDeepLink("javascript:alert(1)")).toBeNull();
	});

	it("rejects non-string input", () => {
		expect(normalizeDeepLink(undefined as unknown as string)).toBeNull();
	});
});

describe.skipIf(MOBILE_BUILD)("createDeepLink in web fallback", () => {
	it("returns an unsubscribe function", () => {
		const off = createDeepLink().onLink(() => {});
		expect(typeof off).toBe("function");
	});

	it("resolves the initial link to null", async () => {
		await expect(createDeepLink().initial()).resolves.toBeNull();
	});

	it("never touches the Capacitor plugin", async () => {
		const deepLink = createDeepLink();
		await deepLink.initial();
		deepLink.onLink(() => {});
		expect(registerPlugin).not.toHaveBeenCalled();
	});
});

describe.runIf(MOBILE_BUILD)("createDeepLink on the native plugin", () => {
	it("normalizes the launch url reported by App.getLaunchUrl", async () => {
		plugin.getLaunchUrl.mockResolvedValueOnce({
			url: `gospeak://invite/d/${CODE}`,
		});

		await expect(createDeepLink().initial()).resolves.toBe(`/invite/d/${CODE}`);
		expect(registerPlugin).toHaveBeenCalledWith("App");
	});

	it("caches the launch url after the first read", async () => {
		const deepLink = createDeepLink();
		plugin.getLaunchUrl.mockResolvedValue({
			url: `gospeak://invite/d/${CODE}`,
		});

		await expect(deepLink.initial()).resolves.toBe(`/invite/d/${CODE}`);
		await expect(deepLink.initial()).resolves.toBe(`/invite/d/${CODE}`);
		expect(plugin.getLaunchUrl).toHaveBeenCalledTimes(1);
		expect(registerPlugin).toHaveBeenCalledTimes(1);
	});

	it("returns null for a foreign launch url", async () => {
		plugin.getLaunchUrl.mockResolvedValueOnce({
			url: "https://evil.example/invite/d/x",
		});

		await expect(createDeepLink().initial()).resolves.toBeNull();
	});

	it("returns null for a launch url with an invalid invite code", async () => {
		plugin.getLaunchUrl.mockResolvedValueOnce({
			url: "gospeak://invite/d/ABC123",
		});

		await expect(createDeepLink().initial()).resolves.toBeNull();
	});

	it("returns null and warns when getLaunchUrl fails", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		plugin.getLaunchUrl.mockRejectedValueOnce(new Error("UNIMPLEMENTED"));

		await expect(createDeepLink().initial()).resolves.toBeNull();
		expect(warn).toHaveBeenCalledWith(
			"[gospeak/mobile] getLaunchUrl failed",
			expect.any(Error),
		);
	});

	it("subscribes to appUrlOpen only once", async () => {
		const deepLink = createDeepLink();
		deepLink.onLink(() => {});
		deepLink.onLink(() => {});

		await waitForLinkListener();
		expect(plugin.addListener).toHaveBeenCalledTimes(1);
		expect(plugin.addListener.mock.calls[0]?.[0]).toBe("appUrlOpen");
	});

	it("dispatches normalized deep links to every handler", async () => {
		const seen: string[] = [];
		const deepLink = createDeepLink();
		deepLink.onLink((path) => seen.push(path));
		deepLink.onLink((path) => seen.push(`second:${path}`));

		await waitForLinkListener();
		listeners.get("appUrlOpen")?.({ url: `gospeak://invite/d/${CODE}` });

		expect(seen).toEqual([`/invite/d/${CODE}`, `second:/invite/d/${CODE}`]);
	});

	it("ignores links outside the invite route", async () => {
		const handler = vi.fn();
		createDeepLink().onLink(handler);

		await waitForLinkListener();
		listeners.get("appUrlOpen")?.({ url: "https://evil.example/x" });
		listeners.get("appUrlOpen")?.({ url: "//evil.com" });
		listeners.get("appUrlOpen")?.({ url: "gospeak://invite/d/ABC123" });
		listeners.get("appUrlOpen")?.({ url: "" });
		listeners.get("appUrlOpen")?.(null);

		expect(handler).not.toHaveBeenCalled();
	});

	it("stops delivering after unsubscribe", async () => {
		const handler = vi.fn();
		const off = createDeepLink().onLink(handler);

		await waitForLinkListener();
		off();
		listeners.get("appUrlOpen")?.({ url: `gospeak://invite/d/${CODE2}` });

		expect(handler).not.toHaveBeenCalled();
	});

	it("warns when the deep link listener cannot be attached", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		plugin.addListener.mockRejectedValueOnce(new Error("UNIMPLEMENTED"));

		createDeepLink().onLink(() => {});

		await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
		expect(warn).toHaveBeenCalledWith(
			"[gospeak/mobile] deeplink listener failed",
			expect.any(Error),
		);
	});
});
