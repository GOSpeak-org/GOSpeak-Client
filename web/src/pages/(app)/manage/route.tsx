import { createFileRoute, redirect } from "@tanstack/react-router";
import { USER_STORAGE_KEY } from "@gospeak/api-client";
import { KeepAliveOutlet } from "@/components/common/keepAliveOutlet";
import { resolveManageKeepAlivePage } from "./-manageKeepAlive";
import { useUserStore } from "@/stores/userStore";
import { denyAccess } from "@/utils/accessDenied";
import { hasManageAccess } from "@/access/permissions";
import { t } from "@gospeak/i18n";

/** 管理台权限确认的复用窗口：切 tab 不重复拉 profile，过期或清会话后重新校验。 */
const MANAGE_PROFILE_FRESH_MS = 30_000;

/** 被踢回登录页后，登录成功要能回到原来的管理页。 */
function rememberRedirect() {
	if (typeof window === "undefined") return;
	try {
		sessionStorage.setItem(
			"gospeak_redirect",
			window.location.pathname + window.location.search,
		);
	} catch {
		// 隐私模式等场景 sessionStorage 不可写，不影响跳登录
	}
}

export const Route = createFileRoute("/(app)/manage")({
	// 管理台不能只信本地缓存：服务端可能已经封禁/降权，而本地 permissions/role
	// 还是旧快照。进入前做一次服务端 profile 确认（(app) 外壳仍然只读缓存），
	// 短窗口内复用同一份结果，避免管理台内切 tab 每次都重发 /user/profile。
	beforeLoad: async () => {
		const store = useUserStore.getState();
		if (!store.user) {
			rememberRedirect();
			throw redirect({ to: "/login" });
		}

		const verified = store.hasFreshProfile(MANAGE_PROFILE_FRESH_MS)
			? true
			: await store.fetchProfile();
		if (!verified) {
			// 401/1015 会走 apiClient 的拦截器：清掉本地会话缓存（sessionCache 是
			// 唯一清理入口）并硬跳登录。这里同步 store 再兜底一次路由级跳转，
			// 避免「缓存还在 → hasManageAccess 仍为 true → 管理台先渲染」的窗口。
			const sessionCleared =
				typeof window !== "undefined" &&
				!localStorage.getItem(USER_STORAGE_KEY);
			if (sessionCleared) {
				useUserStore.getState().clearAuth();
				rememberRedirect();
				throw redirect({ to: "/login" });
			}
			// 网络/限流/5xx 无法完成确认：管理台按不放行处理（fail-closed），
			// 但不当作会话失效，不清会话也不踢到登录页。
			denyAccess(t("暂时无法确认管理权限，请检查网络后重试"));
		}

		if (!hasManageAccess()) denyAccess(t("你没有进入管理后台的权限"));
	},
	component: ManageLayout,
	staticData: {
		title: t("管理"),
	},
});

function ManageLayout() {
	return (
		<div className="manage-shell flex h-full w-full min-h-0 min-w-0 flex-col">
			{/* 管理导航由外层布局统一渲染（桌面 DynamicRender / 移动端 ManageNavMobile），
			    此处不要再放一份，否则左侧会出现两列重复菜单。 */}
			{/* 静态子页与动态域详情都常驻（筛选/页码/滚动位置保留）；
			    每个常驻页有自己的滚动容器，不再共用一个容器来回滚顶。 */}
			<div className="relative min-h-0 w-full flex-1">
				<KeepAliveOutlet resolvePage={resolveManageKeepAlivePage} />
			</div>
		</div>
	);
}
