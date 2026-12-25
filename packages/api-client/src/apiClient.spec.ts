import { beforeEach, describe, expect, it, vi } from "vitest";

const mockInstance = vi.hoisted(() => {
	const instance = {
		interceptors: {
			request: { use: vi.fn() },
			response: { use: vi.fn() },
		},
		request: vi.fn(),
	};
	return { instance };
});

vi.mock("axios", () => ({
	default: {
		create: vi.fn(() => mockInstance.instance),
	},
}));

import axios from "axios";
import { APIClient } from "./apiClient";
import { setApiErrorNotifier } from "./notify";
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./timeouts";

const notify = vi.fn();

const response = (
	data: { code: number; msg: string; data?: unknown },
	config: Record<string, unknown> = {},
) => ({
	data,
	status: 200,
	statusText: "OK",
	headers: {},
	config,
});

describe("APIClient", () => {
	it("uses a tightened default request timeout instead of 50s", () => {
		const createMock = vi.mocked(axios.create);
		createMock.mockClear();
		new APIClient("/");
		expect(createMock).toHaveBeenCalledWith(
			expect.objectContaining({ timeout: DEFAULT_REQUEST_TIMEOUT_MS }),
		);
		expect(DEFAULT_REQUEST_TIMEOUT_MS).toBeLessThan(50_000);
	});

	it("resolves Result.data instead of AxiosResponse", async () => {
		const client = new APIClient("/");
		mockInstance.instance.request.mockResolvedValue(
			response({ code: 0, msg: "success", data: { ok: true } }),
		);

		const value = await client.get<{ ok: boolean }>({ url: "/x" });
		expect(value.ok).toBe(true);
	});

	it("rejects with an Error carrying the backend msg when code !== 0", async () => {
		const client = new APIClient("/");
		mockInstance.instance.request.mockResolvedValue(
			response({ code: 3001, msg: "房间不存在", data: null }),
		);

		const error = await client.get({ url: "/room" }).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(Error);
		expect((error as Error).message).toBe("房间不存在");
	});

	it("propagates the interceptor __toastShown mark from the request config", async () => {
		const client = new APIClient("/");
		mockInstance.instance.request.mockResolvedValue(
			response({ code: 3001, msg: "房间不存在" }, { __toastShown: true }),
		);

		const error = (await client
			.post({ url: "/room" })
			.catch((e: unknown) => e)) as
			| (Error & { __toastShown?: boolean })
			| undefined;
		expect(error?.__toastShown).toBe(true);
	});

	it("defaults __toastShown to false when the config is unmarked", async () => {
		const client = new APIClient("/");
		mockInstance.instance.request.mockResolvedValue(
			response({ code: 3001, msg: "房间不存在" }),
		);

		const error = (await client
			.post({ url: "/room" })
			.catch((e: unknown) => e)) as
			| (Error & { __toastShown?: boolean })
			| undefined;
		expect(error?.__toastShown).toBe(false);
	});
});

const httpError = (
	status: number | undefined,
	data?: { code?: number; msg?: string } | string,
	config: Record<string, unknown> = {},
) => ({ config, response: { status, data } });

// 注册发生在 apiClient 模块加载时（default new APIClient），clearAllMocks 会清掉调用记录，
// 所以在模块作用域捕获一次 reject handler 供各用例复用。
const rejectHandler = vi.mocked(mockInstance.instance.interceptors.response.use)
	.mock.calls[0][1] as (error: unknown) => Promise<unknown>;
const resolveHandler = vi.mocked(
	mockInstance.instance.interceptors.response.use,
).mock.calls[0][0] as (res: unknown) => unknown;

describe("apiClient error toast policy", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		setApiErrorNotifier(notify);
	});

	it("never toasts for silent background requests", async () => {
		const error = httpError(404, undefined, {
			url: "/api/v1/announcement/unread-count",
			silentError: true,
		});
		await expect(rejectHandler(error)).rejects.toBe(error);
		expect(notify).not.toHaveBeenCalled();
		expect((error as { __toastShown?: boolean }).__toastShown).toBe(true);
	});

	it("marks canceled requests as handled without toasting", async () => {
		const error = { code: "ERR_CANCELED", config: {} };
		await expect(rejectHandler(error)).rejects.toBe(error);
		expect(notify).not.toHaveBeenCalled();
		expect((error as { __toastShown?: boolean }).__toastShown).toBe(true);
	});

	it("keeps the interceptor quiet for skipErrorToast callers but marks them unhandled", async () => {
		const error = httpError(400, { msg: "bad" }, { skipErrorToast: true });
		await expect(rejectHandler(error)).rejects.toBe(error);
		expect(notify).not.toHaveBeenCalled();
		expect((error as { __toastShown?: boolean }).__toastShown).toBe(false);
	});

	it("uses a specific 404 fallback instead of a bare 请求失败", async () => {
		const error = httpError(404, undefined);
		await expect(rejectHandler(error)).rejects.toBe(error);
		expect(notify).toHaveBeenCalledWith("请求的接口不存在（404）");
	});

	it("translates a known backend message into Chinese", async () => {
		const error = httpError(400, { msg: "room is full (3/10)" });
		await expect(rejectHandler(error)).rejects.toBe(error);
		expect(notify).toHaveBeenCalledWith("房间已满");
	});

	it("forwards every polling failure to the host notifier（去重由宿主 toast 层负责）", async () => {
		const first = httpError(404, undefined);
		const second = httpError(404, undefined);
		const third = httpError(404, undefined);
		await rejectHandler(first).catch(() => {});
		await rejectHandler(second).catch(() => {});
		await rejectHandler(third).catch(() => {});
		expect(notify).toHaveBeenCalledTimes(3);
	});
});

describe("apiClient non-JSON and rate-limit handling", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		setApiErrorNotifier(notify);
	});

	it("does not treat a 200 HTML gateway page as a business failure", async () => {
		const res = {
			data: "<html>SPA fallback</html>",
			status: 200,
			config: {},
		};
		expect(resolveHandler(res)).toBe(res);
		expect(notify).not.toHaveBeenCalled();
	});

	it("resolves the raw body for a non-Result 200 response without an empty error", async () => {
		const client = new APIClient("/");
		mockInstance.instance.request.mockResolvedValue({
			data: "<html>SPA fallback</html>",
			status: 200,
			config: {},
		});

		await expect(client.get({ url: "/x" })).resolves.toBe(
			"<html>SPA fallback</html>",
		);
		expect(notify).not.toHaveBeenCalled();
	});

	it("never rejects with an empty message when a business code has no msg", async () => {
		const client = new APIClient("/");
		mockInstance.instance.request.mockResolvedValue(
			response({ code: 3001, msg: "" }),
		);

		const error = (await client
			.get({ url: "/x" })
			.catch((e: unknown) => e)) as Error;
		expect(error).toBeInstanceOf(Error);
		expect(error.message).toBe("请求失败（错误码 3001）");
	});

	it("uses a dedicated rate-limit message for business code 1017", async () => {
		const res = { data: { code: 1017, msg: "" }, status: 200, config: {} };
		expect(resolveHandler(res)).toBe(res);
		expect(notify).toHaveBeenCalledWith("请求过于频繁，请稍后再试");
	});

	it("uses a dedicated rate-limit message for HTTP 429", async () => {
		const error = httpError(429);
		await expect(rejectHandler(error)).rejects.toBe(error);
		expect(notify).toHaveBeenCalledWith("请求过于频繁，请稍后再试");
	});

	it("mentions how long to wait when the 429 carries Retry-After", async () => {
		const error = {
			config: {},
			response: {
				status: 429,
				headers: { "retry-after": "7" },
				data: undefined,
			},
		};
		await expect(rejectHandler(error)).rejects.toBe(error);
		expect(notify).toHaveBeenCalledWith("请求过于频繁，请 7 秒后再试");
	});
});
