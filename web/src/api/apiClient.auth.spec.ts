import { beforeEach, describe, expect, it, vi } from "vitest";

const mockInstance = vi.hoisted(() => {
	// axiosInstance in apiClient is invoked as a function on the retry path.
	const instance = vi.fn() as ReturnType<typeof vi.fn> & {
		interceptors: {
			request: { use: ReturnType<typeof vi.fn> };
			response: { use: ReturnType<typeof vi.fn> };
		};
		request: ReturnType<typeof vi.fn>;
	};
	instance.interceptors = {
		request: { use: vi.fn() },
		response: { use: vi.fn() },
	};
	instance.request = vi.fn();
	return { instance };
});

const refreshMock = vi.hoisted(() => vi.fn());
const clearCacheMock = vi.hoisted(() => vi.fn());

vi.mock("axios", () => ({
	default: { create: vi.fn(() => mockInstance.instance) },
}));
vi.mock("@gospeak/components", () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn(), info: vi.fn() },
}));
vi.mock("@/api/authTransport", async (importOriginal) => {
	// 只替换 refreshSession，isAuthFailure 用真实实现：apiClient 靠它区分
	// 「会话真的失效」和「断网/5xx 导致的刷新失败」。
	const actual = await importOriginal<typeof import("@/api/authTransport")>();
	return {
		...actual,
		refreshSession: (...args: unknown[]) => refreshMock(...args),
	};
});
vi.mock("@/api/sessionCache", () => ({
	clearSessionCache: (...args: unknown[]) => clearCacheMock(...args),
}));

import "./apiClient";

const rejectHandler = vi.mocked(mockInstance.instance.interceptors.response.use)
	.mock.calls[0][1] as (error: unknown) => Promise<unknown>;

const tokenError = (
	config: Record<string, unknown> = {},
	data: { code?: number; msg?: string } = {
		code: 1001,
		msg: "token does not exist",
	},
) => ({ config, response: { status: 401, data } });

describe("apiClient auth-failure redirect", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("clears cached session when token errors exhaust refresh (breaks login/app bounce loop)", async () => {
		refreshMock.mockRejectedValueOnce({ response: { data: { code: 1001 } } });

		await expect(rejectHandler(tokenError())).rejects.toBeDefined();

		expect(clearCacheMock).toHaveBeenCalledTimes(1);
	});

	it("does NOT clear cache when refresh succeeds (silent refresh keeps session)", async () => {
		mockInstance.instance.mockResolvedValueOnce({
			data: { code: 0, msg: "success", data: {} },
			status: 200,
			config: {},
		});
		refreshMock.mockResolvedValueOnce(900);

		await expect(rejectHandler(tokenError())).resolves.toBeDefined();

		expect(clearCacheMock).not.toHaveBeenCalled();
	});

	it("clears cache on a repeated token error where retry was already attempted", async () => {
		await expect(
			rejectHandler(tokenError({ _retry: true })),
		).rejects.toBeDefined();

		expect(clearCacheMock).toHaveBeenCalledTimes(1);
	});

	it("keeps the session when refresh fails because of a network error", async () => {
		refreshMock.mockRejectedValueOnce(new Error("Network Error"));

		await expect(rejectHandler(tokenError())).rejects.toBeDefined();

		// 断网不是会话失效：不清缓存（redirectToLogin 一定会先清缓存），不踢下线
		expect(clearCacheMock).not.toHaveBeenCalled();
	});

	it("keeps the session when refresh fails with a 5xx / non-JSON gateway page", async () => {
		refreshMock.mockRejectedValueOnce({
			response: { status: 502, data: "<html>bad gateway</html>" },
		});

		await expect(rejectHandler(tokenError())).rejects.toBeDefined();

		expect(clearCacheMock).not.toHaveBeenCalled();
	});

	it("redirects when refresh itself answers 401 (credentials really invalid)", async () => {
		refreshMock.mockRejectedValueOnce({
			response: { status: 401, data: "" },
		});

		await expect(rejectHandler(tokenError())).rejects.toBeDefined();

		expect(clearCacheMock).toHaveBeenCalledTimes(1);
	});

	it("keeps the session when refresh is rate limited (1017)", async () => {
		refreshMock.mockRejectedValueOnce({
			response: { status: 429, data: { code: 1017, msg: "" } },
		});

		await expect(rejectHandler(tokenError())).rejects.toBeDefined();

		expect(clearCacheMock).not.toHaveBeenCalled();
	});

	it("never refreshes or redirects on a plain rate-limited response", async () => {
		const error = {
			config: { url: "/api/v1/plugin/pages/demo" },
			response: { status: 429, data: { code: 1017, msg: "" } },
		};

		await expect(rejectHandler(error)).rejects.toBe(error);

		// 429 不进续期重试链，也就不会无限重试；会话保持不变
		expect(refreshMock).not.toHaveBeenCalled();
		expect(clearCacheMock).not.toHaveBeenCalled();
	});
});
