import { getInitialDeepLink, onDeepLink } from "@gospeak/desktop";
import { createDeepLink } from "@gospeak/mobile-capabilities";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { reportError } from "@/utils/errorReport";
import { isSameOriginRedirect } from "@/utils/redirect";

interface PathNavigator {
	navigate: (options: { to: string }) => unknown;
}

export function navigateByPath(router: PathNavigator, target: unknown): void {
	// 深链来自桌面/移动宿主，属于外部输入：//evil.com 同样以 "/" 开头，
	// 只用 startsWith("/") 会把它当成站内路径交给 router。复用登录/注册的
	// 同一套同源校验，非法目标直接忽略（不导航、也不上报错误刷屏）。
	if (typeof target !== "string" || !isSameOriginRedirect(target)) return;
	const current = `${window.location.pathname}${window.location.search}`;
	if (current === target) return;
	void router.navigate({ to: target });
}

/**
 * 一个深链来源：运行期链接的订阅 + 冷启动时宿主缓存的那条链接。
 *
 * 桌面（MyGo 桥接）与移动端（Capacitor App 插件）的形态一致，抽出来后
 * 「卸载后晚到不导航」的守卫才有单测可覆盖。
 */
export interface DeepLinkSource {
	/** 订阅运行期深链，返回退订函数。 */
	onLink(handler: (path: string) => void): () => void;
	/** 取冷启动链接；可能晚于订阅才 resolve。 */
	initial(): Promise<string | null>;
}

/**
 * 绑定一个深链来源，返回清理函数。
 *
 * 清理后再到达的运行期链接与冷启动链接一律忽略：页面已经卸载 / router 已换，
 * 晚到的 .then 再跳转就会把人带到错误的路由。
 */
export function bindDeepLinkSource(
	source: DeepLinkSource,
	onNavigate: (path: string) => void,
	onError: (error: unknown) => void,
): () => void {
	let disposed = false;
	const offLink = source.onLink((path) => {
		if (disposed) return;
		onNavigate(path);
	});
	void source
		.initial()
		.then((initial) => {
			if (disposed || !initial) return;
			onNavigate(initial);
		})
		.catch(onError);
	return () => {
		disposed = true;
		offLink();
	};
}

/**
 * 把宿主收到的深链（gospeak://invite/d/CODE，宿主已归一化为 /invite/d/CODE）
 * 变成应用内跳转。桌面走 MyGo 桥接，移动端走 Capacitor App 插件。
 *
 * 冷启动时链接早于页面订阅，所以先订阅再取 Initial —— 顺序反了会丢掉启动链接。
 * 只处理与本站同源的站内路径（经 utils/redirect 的同一套校验），
 * 避免宿主传来的任意 URL / 协议相对地址把页面带走。
 */
export function useDeepLinkNavigation() {
	const router = useRouter();

	useEffect(() => {
		const go = (target: unknown) => navigateByPath(router, target);
		const unsubscribers: (() => void)[] = [];

		if (__GOSPEAK_DESKTOP__) {
			unsubscribers.push(
				bindDeepLinkSource(
					{ onLink: onDeepLink, initial: getInitialDeepLink },
					go,
					(error) => {
						reportError({
							error,
							scope: "global",
							source: "deeplink.init.desktop",
						});
					},
				),
			);
		}

		if (__GOSPEAK_MOBILE__) {
			const deepLink = createDeepLink();
			unsubscribers.push(
				bindDeepLinkSource(
					{
						onLink: (handler) => deepLink.onLink(handler),
						initial: () => deepLink.initial(),
					},
					go,
					(error) => {
						reportError({
							error,
							scope: "global",
							source: "deeplink.init.mobile",
						});
					},
				),
			);
		}

		return () => {
			for (const off of unsubscribers) off();
		};
	}, [router]);
}
