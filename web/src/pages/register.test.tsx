import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@tanstack/react-router")>();
	return {
		...actual,
		// 只保留守卫可用的形状：路由文件被 import 时不需要真实的 router 上下文
		createFileRoute: () => (opts: Record<string, unknown>) => opts,
	};
});

vi.mock("@gospeak/components", () => ({
	Button: () => null,
	Input: () => null,
	toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("@gospeak/api-client/auth", () => ({ register: vi.fn() }));
vi.mock("@gospeak/api-client/email", () => ({ sendEmailCode: vi.fn() }));
vi.mock("@/components/common/passwordInput", () => ({ default: () => null }));
vi.mock("@/hooks/useAuthParallax", () => ({
	depth: () => ({}),
	useAuthParallax: () => {},
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: { getState: () => ({ user: null, login: vi.fn() }) },
}));

import { resolveRegisterRedirect } from "./register";

const REDIRECT_KEY = "gospeak_redirect";

describe("resolveRegisterRedirect", () => {
	beforeEach(() => {
		sessionStorage.clear();
	});

	it("keeps a same-origin station path", () => {
		sessionStorage.setItem(REDIRECT_KEY, "/chat");

		expect(resolveRegisterRedirect()).toBe("/chat");
	});

	it("rejects protocol-relative //host", () => {
		sessionStorage.setItem(REDIRECT_KEY, "//evil.com");

		expect(resolveRegisterRedirect()).toBe("/");
	});

	it("rejects absolute external URLs", () => {
		sessionStorage.setItem(REDIRECT_KEY, "https://evil.com/login");

		expect(resolveRegisterRedirect()).toBe("/");
	});

	it("falls back to / when nothing was stored", () => {
		expect(resolveRegisterRedirect()).toBe("/");
	});

	it("rejects backslash protocol-relative URLs that browsers normalize", () => {
		sessionStorage.setItem(REDIRECT_KEY, "/\\evil.com");

		expect(resolveRegisterRedirect()).toBe("/");
	});

	it("consumes the stored redirect so it cannot be replayed", () => {
		sessionStorage.setItem(REDIRECT_KEY, "/chat");

		expect(resolveRegisterRedirect()).toBe("/chat");
		expect(sessionStorage.getItem(REDIRECT_KEY)).toBeNull();
	});
});
