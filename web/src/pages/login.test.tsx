import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@tanstack/react-router")>();
	return {
		...actual,
		// 路由文件被 import 时不需要真实 router 上下文
		createFileRoute: () => (opts: Record<string, unknown>) => opts,
	};
});
vi.mock("@gospeak/components", () => ({
	Button: () => null,
	Input: () => null,
	toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({ data: undefined }),
}));
vi.mock("@gospeak/api-client/auth", () => ({
	login: vi.fn(),
	firstChangePassword: vi.fn(),
}));
vi.mock("@gospeak/api-client/oauth", () => ({
	getEnabledProviders: vi.fn(async () => []),
	getOAuthLoginURL: vi.fn(() => ""),
}));
vi.mock("@/components/common/passwordInput", () => ({ default: () => null }));
vi.mock("@/components/common/serverUrlField", () => ({ default: () => null }));
vi.mock("@/components/oauth/ProviderIcon", () => ({ default: () => null }));
vi.mock("@/stores/userStore", () => ({
	useUserStore: {
		getState: () => ({
			user: null,
			recordSessionExpiry: vi.fn(),
			ensureSession: vi.fn(async () => true),
			clearAuth: vi.fn(),
			login: vi.fn(),
		}),
	},
}));
vi.mock("@/hooks/useAuthParallax", () => ({
	depth: () => ({}),
	useAuthParallax: () => {},
}));
vi.mock("@/pages/login/components/ForcePasswordChangeModal", () => ({
	default: () => null,
}));
vi.mock("@/pages/login/components/ForgotPasswordModal", () => ({
	default: () => null,
}));
vi.mock("@/pages/login/components/loginSuccessToast", () => ({
	showLoginSuccessToast: vi.fn(),
}));
vi.mock("@gospeak/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform")>()),
	inDesktop: () => false,
	inMobile: () => false,
	createServerConfig: () => ({
		getBaseUrlSync: () => "",
		getBaseUrl: async () => "",
		setBaseUrl: async () => {},
	}),
}));

import { resolveLoginRedirect } from "./login";

const REDIRECT_KEY = "gospeak_redirect";

describe("resolveLoginRedirect", () => {
	beforeEach(() => {
		sessionStorage.clear();
	});

	it("keeps a same-origin station path", () => {
		sessionStorage.setItem(REDIRECT_KEY, "/chat");

		expect(resolveLoginRedirect()).toBe("/chat");
	});

	it("keeps query strings on same-origin paths", () => {
		sessionStorage.setItem(REDIRECT_KEY, "/domain/d1/room/r1?tab=chat");

		expect(resolveLoginRedirect()).toBe("/domain/d1/room/r1?tab=chat");
	});

	it("rejects protocol-relative //host", () => {
		sessionStorage.setItem(REDIRECT_KEY, "//evil.com");

		expect(resolveLoginRedirect()).toBe("/");
	});

	it("rejects absolute external URLs", () => {
		sessionStorage.setItem(REDIRECT_KEY, "https://evil.com/login");

		expect(resolveLoginRedirect()).toBe("/");
	});

	it("falls back to / when nothing was stored", () => {
		expect(resolveLoginRedirect()).toBe("/");
	});

	it("rejects backslash protocol-relative URLs that browsers normalize", () => {
		sessionStorage.setItem(REDIRECT_KEY, "/\\evil.com");

		expect(resolveLoginRedirect()).toBe("/");
	});

	it("consumes the stored redirect so it cannot be replayed", () => {
		sessionStorage.setItem(REDIRECT_KEY, "/chat");

		expect(resolveLoginRedirect()).toBe("/chat");
		expect(sessionStorage.getItem(REDIRECT_KEY)).toBeNull();
	});
});
