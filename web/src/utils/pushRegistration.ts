import { inMobile } from "@gospeak/mobile-capabilities";
import { apiClient } from "@gospeak/api-client";
import { reportError } from "@/utils/errorReport";
import { t } from "@gospeak/i18n";

type PushTokenReporter = (token: string) => void | Promise<void>;

let reporter: PushTokenReporter | null = null;

export function setPushTokenReporter(fn: PushTokenReporter): void {
	reporter = fn;
}

/** 默认上报通道：错误交给 reportPushToken 统一退避重试与上报。 */
export const defaultPushTokenReporter: PushTokenReporter = async (token) => {
	await apiClient.post({
		url: "/api/v1/user/push-token",
		data: { token, platform: inMobile() ? "mobile" : "web" },
		silentError: true,
	});
};

setPushTokenReporter(defaultPushTokenReporter);

/**
 * 失败后的退避间隔（毫秒）：首次失败后再试 2 次（1s / 3s）。
 *
 * token 只在启动 / 拿到新 token 时上报一次，失败即丢意味着这台设备此后再也收不到
 * 推送，直到下次冷启动；服务端滚动发布期间的一次 5xx 不该造成这种永久丢失。
 */
export const PUSH_TOKEN_RETRY_DELAYS_MS: readonly number[] = [1000, 3000];

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

async function reportOnce(token: string): Promise<void> {
	if (!reporter) {
		console.info(t("[push] token 上报未配置"), token.slice(0, 6));
		return;
	}
	await reporter(token);
}

export async function reportPushToken(token: string): Promise<void> {
	const maxAttempts = PUSH_TOKEN_RETRY_DELAYS_MS.length + 1;
	let lastError: unknown;
	for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
		try {
			await reportOnce(token);
			return;
		} catch (error) {
			lastError = error;
			const backoff = PUSH_TOKEN_RETRY_DELAYS_MS[attempt];
			// 最后一次失败没有下一次，直接落到统一上报
			if (backoff === undefined) break;
			await delay(backoff);
		}
	}
	// 旁路失败不上抛（调用方是 void reportPushToken()），但必须可观测：
	// 统一走 reportError，接上 Sentry / 日志端点后能发现「推送悄悄失效」。
	reportError({
		error: lastError,
		scope: "global",
		source: "push.token.report",
	});
}
