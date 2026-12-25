import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
const inMobile = vi.hoisted(() => vi.fn(() => false));
const reportError = vi.hoisted(() => vi.fn());

vi.mock("@gospeak/api-client", () => ({ apiClient: { post } }));
vi.mock("@gospeak/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform")>()),
	inMobile,
}));
vi.mock("@gospeak/diagnostics", () => ({ reportError }));

import {
	defaultPushTokenReporter,
	PUSH_TOKEN_RETRY_DELAYS_MS,
	reportPushToken,
	setPushTokenReporter,
} from "./pushRegistration";

let infoSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	post.mockReset();
	reportError.mockReset();
	inMobile.mockReturnValue(false);
	setPushTokenReporter(defaultPushTokenReporter);
	infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	infoSpy.mockRestore();
});

describe("reportPushToken", () => {
	it("默认 reporter 把 token 静默上报到后端", async () => {
		post.mockResolvedValue(null);

		await reportPushToken("token-abc");

		expect(post).toHaveBeenCalledWith(
			expect.objectContaining({
				url: "/api/v1/user/push-token",
				data: { token: "token-abc", platform: "web" },
				silentError: true,
			}),
		);
		expect(reportError).not.toHaveBeenCalled();
	});

	it("移动端上报 platform=mobile", async () => {
		inMobile.mockReturnValue(true);
		post.mockResolvedValue(null);

		await reportPushToken("token-mobile");

		expect(post).toHaveBeenCalledWith(
			expect.objectContaining({
				data: { token: "token-mobile", platform: "mobile" },
			}),
		);
	});

	it("失败后按退避重试，耗尽次数后走统一错误上报", async () => {
		post.mockRejectedValue(new Error("offline"));

		const run = reportPushToken("token-abc");
		await vi.advanceTimersByTimeAsync(0);
		expect(post).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(PUSH_TOKEN_RETRY_DELAYS_MS[0]);
		expect(post).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(PUSH_TOKEN_RETRY_DELAYS_MS[1]);
		await run;

		expect(post).toHaveBeenCalledTimes(PUSH_TOKEN_RETRY_DELAYS_MS.length + 1);
		expect(reportError).toHaveBeenCalledTimes(1);
		expect(reportError).toHaveBeenCalledWith(
			expect.objectContaining({
				error: expect.any(Error),
				scope: "global",
				source: "push.token.report",
			}),
		);
	});

	it("重试成功就不再上报错误", async () => {
		post.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(null);

		const run = reportPushToken("token-abc");
		await vi.advanceTimersByTimeAsync(0);
		expect(post).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(PUSH_TOKEN_RETRY_DELAYS_MS[0]);
		await run;

		expect(post).toHaveBeenCalledTimes(2);
		expect(reportError).not.toHaveBeenCalled();
	});

	it("注入的 reporter 覆盖默认实现，失败同样退避重试后上报", async () => {
		const custom = vi.fn().mockRejectedValue(new Error("boom"));
		setPushTokenReporter(custom);

		const run = reportPushToken("token-custom");
		await vi.advanceTimersByTimeAsync(
			PUSH_TOKEN_RETRY_DELAYS_MS[0] + PUSH_TOKEN_RETRY_DELAYS_MS[1],
		);
		await run;

		expect(custom).toHaveBeenCalledTimes(PUSH_TOKEN_RETRY_DELAYS_MS.length + 1);
		expect(post).not.toHaveBeenCalled();
		expect(reportError).toHaveBeenCalledTimes(1);
	});

	it("未配置 reporter 时不发请求、不重试、不上报", async () => {
		setPushTokenReporter(null as unknown as typeof defaultPushTokenReporter);

		await reportPushToken("token-unconfigured");

		expect(post).not.toHaveBeenCalled();
		expect(infoSpy).toHaveBeenCalledWith("[push] token 上报未配置", "token-");
		expect(reportError).not.toHaveBeenCalled();
	});
});
