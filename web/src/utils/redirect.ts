/**
 * 登录 / 注册成功后的站内跳转校验。
 *
 * 历史写法 `redirectTo?.startsWith("/")` 会把 `//evil.com` 当成站内路径：
 * 协议相对地址同样以 "/" 开头，交给 navigate 后会跳到外部站点（开放重定向）。
 * 路由守卫会把自己看到的 location.pathname 写进 gospeak_redirect，所以
 * 访问 https://host//evil.com 再登录即可命中该链，必须按同源严格校验。
 */

export const REDIRECT_STORAGE_KEY = "gospeak_redirect";

/**
 * 只接受与当前站点同源的站内地址。
 *
 * 拒绝：空值、不以 "/" 开头、以 "//" 开头的协议相对地址、解析后 origin
 * 与当前站点不一致的绝对 URL（含浏览器会把反斜杠归一化成斜杠的情形）。
 */
export function isSameOriginRedirect(
	value: string | null | undefined,
): value is string {
	if (!value?.startsWith("/") || value.startsWith("//")) return false;
	try {
		return (
			new URL(value, window.location.origin).origin === window.location.origin
		);
	} catch {
		// 非法 URL：按不可信处理
		return false;
	}
}

/**
 * 记住登录后要回跳的站内地址（登录成功时由 takeStoredRedirect 读取并清除）。
 * 用于非路由守卫主动送用户去登录页的场景（例如邀请落地页的「已有账号？登录」）。
 */
export function storeRedirect(path: string): void {
	if (!isSameOriginRedirect(path)) return;
	try {
		sessionStorage.setItem(REDIRECT_STORAGE_KEY, path);
	} catch {
		// 隐私模式等场景 sessionStorage 不可写：跳过回跳，不影响去登录页
	}
}

/**
 * 取出登录/注册成功后要跳回的目标：读取后立即清除（保持既有行为，
 * 避免同一次跳转被重放），不合法一律回退 "/"。
 */
export function takeStoredRedirect(): string {
	let redirectTo: string | null = null;
	try {
		redirectTo = sessionStorage.getItem(REDIRECT_STORAGE_KEY);
	} catch {
		// 隐私模式等场景 sessionStorage 不可读：直接回首页
		return "/";
	}
	try {
		sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
	} catch {
		// 清除失败不影响跳转；下次写入会覆盖旧值
	}
	return isSameOriginRedirect(redirectTo) ? redirectTo : "/";
}
