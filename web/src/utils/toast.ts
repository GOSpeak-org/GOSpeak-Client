import { toast } from "@gospeak/components";
import { apiErrorMessage } from "@gospeak/api-client";
import { t } from "@gospeak/i18n";

/**
 * 写操作失败提示。
 *
 * 接口错误已由 axios 拦截器统一 toast（网络错误 / 4xx / 5xx / 业务码 / 禁言），
 * 拦截器弹过的错误会被打上 `__toastShown` 标记，这里只补拦截器覆盖不到的情况
 * （本地校验抛错、socket/上传等非 axios 错误，以及重新包装后丢失标记的错误），
 * 避免同一个失败弹两条。
 */
type ToastMarked = { __toastShown?: boolean };

const TOAST_DEDUP_MS = 30_000;
const recentToasts = new Map<string, number>();

/**
 * 同一文案在短时间内只弹一次。轮询型后台请求失败时每 10 秒就会重复一次，
 * 没有这层节流即使调用方已经做了 scope 去重，仍会看到同一句话反复刷屏。
 */
export function toastErrorOnce(message: string, key = message): boolean {
	const now = Date.now();
	const last = recentToasts.get(key);
	if (last !== undefined && now - last < TOAST_DEDUP_MS) return false;
	recentToasts.set(key, now);
	toast.error(message);
	return true;
}

/** 仅用于测试隔离。 */
export function resetToastDedup(): void {
	recentToasts.clear();
}

function alreadyToasted(error: unknown): boolean {
	// 只有明确标记 true 才静默；false（skipErrorToast）与未标记都要提示。
	// 未标记不能按 axios 错误兜底：错误被重新包装丢了标记时，用户会既无 toast 也无日志。
	return (error as ToastMarked)?.__toastShown === true;
}

/** 操作失败：拦截器已提示时静默，否则按后端 msg 提示。返回最终文案供内联展示。 */
export function toastActionError(
	error: unknown,
	fallback = t("操作失败"),
): string {
	const message = apiErrorMessage(error, fallback);
	if (!alreadyToasted(error)) toastErrorOnce(message);
	return message;
}
