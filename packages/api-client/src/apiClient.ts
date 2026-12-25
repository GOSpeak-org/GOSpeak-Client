import axios, {
	type AxiosError,
	type AxiosInstance,
	type AxiosRequestConfig,
	type AxiosResponse,
} from "axios";
import { isAuthFailure, refreshSession } from "./authTransport";
import { clearSessionCache } from "./sessionCache";
import { backendMessage, unreachableMessage } from "./errors/apiError";
import { localizedApiMessage } from "./errors/messages";
import { notifyApiError } from "./notify";
import { DEFAULT_REQUEST_TIMEOUT_MS } from "./timeouts";

export interface Result<T = unknown> {
	code: number;
	msg: string;
	data?: T;
}

declare module "axios" {
	interface AxiosRequestConfig<D = any> {
		/**
		 * 为 true 时拦截器不弹统一错误提示，由调用方自己展示文案。
		 * 用于后端 msg 是英文/不友好、需要前端定制中文提示的接口。
		 */
		skipErrorToast?: boolean;
		/**
		 * 后台 / 非关键请求（轮询、探测、上报等）：失败时完全静默，
		 * 并把错误标记为「已提示」，避免下游 toast helper 再补一条。
		 */
		silentError?: boolean;
	}
}

/** 拦截器已提示过的错误都会打上这个标记，避免调用方再弹一次（重复 toast）。 */
type ToastMarked = { __toastShown?: boolean };

/**
 * 统一的提示标记写入口。
 *
 * `true` = 拦截器已经提示过（或调用方声明全程静默），下游不应重复弹；
 * `false` = 调用方用 skipErrorToast 让拦截器闭嘴，下游仍需自己提示。
 * 两个方向必须走同一函数，避免两处手写属性导致语义分叉。
 */
const markToastShown = (target: unknown, shown: boolean) => {
	if (target && typeof target === "object") {
		(target as ToastMarked).__toastShown = shown;
	}
};

/** 有后端 msg 就翻中文/保留原文，否则用按状态码定制的兜底，避免全是「请求失败」。 */
const toastMessage = (error: unknown, fallback: string): string => {
	const raw = backendMessage(error);
	return raw ? localizedApiMessage(error, raw) : fallback;
};

/** 限流（429 / 业务码 1017）的兜底文案：不能退化成「请求失败」。 */
const RATE_LIMITED_MESSAGE = "请求过于频繁，请稍后再试";

/** 服务端通过 Retry-After 给出的等待秒数，用于让限流提示说明何时重试。 */
const retryAfterSeconds = (error: unknown): number | null => {
	const headers = (
		error as { response?: { headers?: Record<string, unknown> } }
	)?.response?.headers;
	if (!headers) return null;
	const raw = headers["retry-after"] ?? headers["Retry-After"];
	const seconds = Number(raw);
	return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
};

/** 429 的专用文案：有 Retry-After 就说清楚等多久。 */
const rateLimitedMessage = (error: unknown): string => {
	const seconds = retryAfterSeconds(error);
	return seconds
		? `请求过于频繁，请 ${seconds} 秒后再试`
		: RATE_LIMITED_MESSAGE;
};

const statusFallback = (status: number | undefined): string => {
	if (status === 429) return RATE_LIMITED_MESSAGE;
	if (status === 404) return "请求的接口不存在（404）";
	if (status === 403) return "没有操作权限";
	if (status === 400) return "请求参数不正确";
	if (status && status >= 500) return "服务器错误，请稍后重试";
	return "请求失败";
};

// Token 相关错误码
const TOKEN_ERROR_CODES = new Set([1001, 1002, 1003, 1014]);
const RATE_LIMITED_CODE = 1017;
// 直接登出的错误码（不尝试刷新）
const FORCE_LOGOUT_CODES = new Set([1015]);
// 禁言提示但不登出的错误码
const MUTE_ERROR_CODES = new Set([1016]);

/**
 * 这些路径上的 401 属于「尚未登录」的正常状态，不能由拦截器整页硬跳登录：
 * - login / register：避免与 ensureSession 的路由跳转互相触发整页刷新循环
 * - invite：对外公开入口，路由 beforeLoad 会带着邀请码决定去向；
 *   拦截器硬跳 /login 会吞掉邀请码，让所有分享链接失效
 */
export function shouldSkipLoginRedirect(path: string): boolean {
	return (
		path === "/login" || path === "/register" || path.startsWith("/invite/")
	);
}

const redirectToLogin = (banned = false) => {
	// 会话确实失效才走到这里：先清掉本地缓存的 user，
	// 否则 /login 的 beforeLoad 看到缓存又 redirect 回 '/'，形成整页重载死循环。
	clearSessionCache();
	const path = window.location.pathname;
	// 封禁是强制登出信号，公开入口也要走；但已在登录页时不要重复刷新
	if (banned) {
		if (path !== "/login") window.location.href = "/login?banned=1";
		return;
	}
	if (shouldSkipLoginRedirect(path)) return;
	// 记录来源：登录后 resolveLoginRedirect 会把用户带回原来的页面，
	// 而不是一律落到 / 再被送去 /discover。
	try {
		sessionStorage.setItem("gospeak_redirect", path + window.location.search);
	} catch {
		// 隐私模式等场景下 sessionStorage 可能不可写，不影响跳登录
	}
	window.location.href = "/login";
};

const createInstance = (baseURL?: string) => {
	const axiosInstance = axios.create({
		baseURL: baseURL,
		timeout: DEFAULT_REQUEST_TIMEOUT_MS,
		withCredentials: true,
		headers: { "Content-Type": "application/json;charset=utf-8" },
	});

	// 响应拦截 — 统一处理接口错误 toast，组件不再重复处理
	axiosInstance.interceptors.response.use(
		(res: AxiosResponse<Result>) => {
			// 业务失败码也统一 toast（当前后端走 HTTP 4xx/5xx，此分支保底）。
			// 只有带数值 code 的 JSON 才算业务响应：反代/网关返回纯文本或 HTML 时
			// （如 502、SPA 回退页），res.data 是字符串，code 为 undefined，
			// 旧写法会命中这个分支并弹出没有文案的空 toast。
			const body = res.data as unknown as { code?: unknown; msg?: unknown };
			const businessCode = body?.code;
			if (typeof businessCode === "number" && businessCode !== 0) {
				const silent = res.config?.silentError === true;
				const skipToast = silent || res.config?.skipErrorToast === true;
				if (!skipToast) {
					const raw =
						typeof body.msg === "string" && body.msg.trim() !== ""
							? body.msg
							: "";
					const msg = raw
						? localizedApiMessage({ response: { data: { msg: raw } } }, raw)
						: businessCode === RATE_LIMITED_CODE
							? RATE_LIMITED_MESSAGE
							: `请求失败（错误码 ${businessCode}）`;
					notifyApiError(msg);
				}
				// silent 请求让下游 helper 也闭嘴；skipErrorToast 留给调用方出文案
				markToastShown(res.config, silent ? true : !skipToast);
			}
			return res;
		},
		async (error: AxiosError<Result>) => {
			// 请求被主动取消，静默忽略
			if (error.code === "ERR_CANCELED" || error.name === "CanceledError") {
				// 取消不是失败：显式标记为已处理，避免下游 toast helper 补一条「操作失败」
				markToastShown(error, true);
				return Promise.reject(error);
			}
			const originalRequest = error.config as AxiosRequestConfig & {
				_retry?: boolean;
			};
			// silentError：后台/非关键请求，拦截器与下游 helper 全程静默；
			// skipErrorToast：调用方自己展示定制文案，拦截器不弹但保留「未提示」标记。
			const silent = originalRequest?.silentError === true;
			const skipToast = silent || originalRequest?.skipErrorToast === true;
			if (silent) markToastShown(error, true);
			else if (skipToast) markToastShown(error, false);

			// 被封禁等需要强制登出的错误
			if (
				error.response?.data?.code &&
				FORCE_LOGOUT_CODES.has(error.response.data.code)
			) {
				// 跳登录页本身就是提示，标记为已提示避免调用方再弹一条
				markToastShown(error, true);
				redirectToLogin(true);
				return Promise.reject(error);
			}

			// 被禁言显示提示但不登出
			if (
				error.response?.data?.code &&
				MUTE_ERROR_CODES.has(error.response.data.code)
			) {
				if (!skipToast) {
					notifyApiError(error.response.data?.msg || "你已被禁言");
					markToastShown(error, true);
				}
				return Promise.reject(error);
			}

			// 本地回环代理报告后端不可达（6002）：提示网络/地址，
			// 不要和普通服务器错误混在一起，避免用户误以为要重新登录。
			const unreachable = unreachableMessage(error);
			if (unreachable) {
				if (!skipToast) {
					notifyApiError(unreachable);
					markToastShown(error, true);
				}
				return Promise.reject(error);
			}

			// 有响应体且是 token 相关错误
			if (
				error.response?.data?.code &&
				TOKEN_ERROR_CODES.has(error.response.data.code)
			) {
				if (!originalRequest._retry) {
					originalRequest._retry = true;
					try {
						await refreshSession();
						return axiosInstance(originalRequest);
					} catch (e) {
						const code = (e as AxiosError<Result>)?.response?.data?.code;
						// refresh 被限流(1017)：沿用现有会话，不跳登录；只提示一次且不自动重试
						if (code === RATE_LIMITED_CODE) {
							if (!skipToast) {
								notifyApiError(RATE_LIMITED_MESSAGE);
								markToastShown(error, true);
							}
							return Promise.reject(error);
						}
						// 断网/超时/5xx/网关非 JSON 响应都不代表会话失效：
						// 只提示，不清本地会话、不跳登录，避免把在线用户误踢下线。
						// 只有明确的鉴权失败（token 错误码 / 401）才真正登出。
						const refreshStatus = (e as AxiosError)?.response?.status;
						if (!isAuthFailure(e) && refreshStatus !== 401) {
							if (!skipToast) {
								notifyApiError(
									refreshStatus
										? "登录状态刷新失败，请稍后重试"
										: "网络连接失败，请检查网络",
								);
								markToastShown(error, true);
							}
							return Promise.reject(error);
						}
						redirectToLogin();
						return Promise.reject(error);
					}
				}
				redirectToLogin();
				return Promise.reject(error);
			}

			// 其余 HTTP/网络错误：后台/自行处理的请求直接静默返回
			if (skipToast) return Promise.reject(error);
			const status = error.response?.status;
			let message: string;
			if (!error.response) {
				message = "网络连接失败，请检查网络";
			} else if (status === 429) {
				// 限流单独提示；也不自动重试，避免把服务端限流打得更狠
				message = toastMessage(error, rateLimitedMessage(error));
			} else if (status && status >= 400) {
				message = toastMessage(error, statusFallback(status));
			} else {
				return Promise.reject(error);
			}
			notifyApiError(message);
			markToastShown(error, true);

			return Promise.reject(error);
		},
	);
	return axiosInstance;
};

export class APIClient {
	private axiosInstance: AxiosInstance;
	constructor(baseUrl?: string) {
		this.axiosInstance = createInstance(baseUrl);
	}

	get<T = unknown, U = unknown>(config: AxiosRequestConfig<U>): Promise<T> {
		return this.request({ ...config, method: "GET" });
	}

	post<T = unknown, U = unknown>(config: AxiosRequestConfig<U>): Promise<T> {
		return this.request({ ...config, method: "POST" });
	}

	put<T = unknown, U = unknown>(config: AxiosRequestConfig<U>): Promise<T> {
		return this.request({ ...config, method: "PUT" });
	}

	delete<T = unknown, U = unknown>(config: AxiosRequestConfig<U>): Promise<T> {
		return this.request({ ...config, method: "DELETE" });
	}

	request<T = unknown, U = unknown>(config: AxiosRequestConfig<U>): Promise<T> {
		// 直接返回 axios 的 promise：原先再包一层 new Promise 只会复制 settled 状态，
		// 没有任何行为增益，还多一条可能压掉原始栈的 catch 路径。
		return this.axiosInstance
			.request<unknown, AxiosResponse<Result<T>>>(config)
			.then((res) => {
				const body: unknown = res.data;
				// 只有「对象 + 数值 code」才是后端统一 Result。反代/网关返回 200 + HTML/纯文本时
				// body 是字符串，code 为 undefined，不能当成业务失败，否则会抛一个空 msg 的错误。
				const result =
					body !== null && typeof body === "object"
						? (body as { code?: unknown; msg?: unknown; data?: unknown })
						: null;
				if (result && typeof result.code === "number") {
					if (result.code !== 0) {
						const message =
							typeof result.msg === "string" && result.msg.trim() !== ""
								? result.msg
								: `请求失败（错误码 ${result.code}）`;
						// 拦截器已经弹过提示（或调用方声明跳过），把标记带给调用方
						const err = new Error(message) as Error & ToastMarked;
						markToastShown(
							err,
							(res.config as ToastMarked)?.__toastShown === true,
						);
						throw err;
					}
					return result.data as T;
				}
				// 非统一 Result（网关 HTML/纯文本、裸数组等）：原样交给调用方，
				// 不判为业务失败，也不产生空 msg 的 toast。
				return body as T;
			});
	}
}

export default new APIClient("/");
