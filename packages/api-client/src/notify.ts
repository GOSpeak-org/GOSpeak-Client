/**
 * 统一错误提示端口。
 *
 * api 层不依赖任何 UI 库：拦截器决定「该提示什么」，由宿主注入「怎么提示」
 * （web 注入 `toastErrorOnce`，测试注入 spy）。这样 axios 拦截器可以被单独测试，
 * 也避免网络层反向依赖 `@gospeak/components`。
 */
export type ApiErrorNotifier = (message: string) => void;

let notifier: ApiErrorNotifier | null = null;

/** 宿主注入提示实现；传 null 复位（测试隔离）。 */
export function setApiErrorNotifier(fn: ApiErrorNotifier | null): void {
	notifier = fn;
}

/** 拦截器的统一出口：未注入时退回 console，不静默吞掉错误。 */
export function notifyApiError(message: string): void {
	if (notifier) {
		notifier(message);
		return;
	}
	console.warn("[api]", message);
}
