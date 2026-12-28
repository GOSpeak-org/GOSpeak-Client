import {
	createFileRoute,
	redirect,
	useLocation,
	useNavigate,
} from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import Layout from "@/layouts/layout";
import { ErrorBoundary } from "@/components/common/errorBoundary";
import { KeepAliveOutlet } from "@/components/common/keepAliveOutlet";
import { resolveAppKeepAlivePage } from "./-keepAlivePages";
import { useUserStore } from "@/stores/userStore";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)")({
	// 冷启动只读本地缓存，不等网络：有缓存用户就立刻放行，页面直接渲染出来。
	// 等会话校验会让后端不可达时的回环代理上限（12s）变成一段白屏转圈。
	// 会话到底还有没有效，交给下面组件里的后台校验和 apiClient 的 401 拦截器。
	beforeLoad: () => {
		if (useUserStore.getState().user) return;
		if (typeof window !== "undefined") {
			sessionStorage.setItem(
				"gospeak_redirect",
				window.location.pathname + window.location.search,
			);
		}
		throw redirect({ to: "/login" });
	},
	component: RouteComponent,
});

function RouteComponent() {
	const navigate = useNavigate();

	useEffect(() => {
		let cancelled = false;
		// 后台确认会话：页面已经画出来了，只有真的失效才送去登录页。
		void (async () => {
			const ok = await useUserStore.getState().ensureSession();
			if (cancelled || ok) return;
			// ensureSession 返回 false 只可能是「确认会话失效」或「本地已无用户」：
			// 先清掉残留登录态（store + 本地缓存），再跳登录，避免外壳继续用旧缓存渲染。
			useUserStore.getState().clearAuth();
			try {
				sessionStorage.setItem(
					"gospeak_redirect",
					window.location.pathname + window.location.search,
				);
			} catch {
				// 隐私模式等场景 sessionStorage 不可写，不影响跳登录
			}
			navigate({ to: "/login", replace: true });
		})();
		// 会话走快速路径（未过期）时 profile 不会被顺带拉取，这里补一次；
		// 刚校验过则会跳过，不产生重复请求。
		useUserStore.getState().refreshUserInBackground();
		return () => {
			cancelled = true;
		};
	}, [navigate]);

	return (
		<ShellErrorBoundary>
			<Layout>
				<KeepAliveOutlet resolvePage={resolveAppKeepAlivePage} />
			</Layout>
		</ShellErrorBoundary>
	);
}

/**
 * 页面级边界：整个应用外壳（布局 + 路由出口）崩溃时给整页兜底，切换路由自动恢复。
 * 只在这里订阅 pathname 作为 resetKeys，RouteComponent 本身不订阅路由，
 * 这样切路由不会让整个 Layout 跟着重渲染。
 */
function ShellErrorBoundary({ children }: { children: ReactNode }) {
	const pathname = useLocation({ select: (l) => l.pathname });
	return (
		<ErrorBoundary
			name="app-shell"
			level="page"
			resetKeys={[pathname]}
			title={t("界面加载失败")}
			description={t("应用界面遇到异常，错误已记录。可以重试或返回首页。")}
		>
			{children}
		</ErrorBoundary>
	);
}
