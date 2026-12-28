import { DESKTOP_BUILD } from "@gospeak/platform";
import { Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { RouteErrorComponent } from "@/components/common/errorBoundary";
import DesktopInviteBridge from "@/components/common/desktopInviteBridge";
import DesktopTitleBar from "@/components/titleBar/desktopTitleBar";
import WebTitleBar from "@/components/titleBar/webTitleBar";

export interface RouterContext {
	queryClient: QueryClient;
}

function PlainRoot() {
	return (
		<div className="flex h-full min-h-0 flex-col">
			<DesktopInviteBridge />
			{/* 与桌面构建一样在根路由提供标题栏；移动端 Web 用 Layout 内的紧凑顶栏 */}
			<div className="hidden md:block">
				<WebTitleBar />
			</div>
			<div className="min-h-0 flex-1">
				<Outlet />
			</div>
		</div>
	);
}

function DesktopRoot() {
	return (
		<div className="flex h-full min-h-0 flex-col">
			<DesktopInviteBridge />
			<DesktopTitleBar />
			<div className="min-h-0 flex-1">
				<Outlet />
			</div>
		</div>
	);
}

export const Route = createRootRouteWithContext<RouterContext>()({
	// 桌面与 Web 均由根路由承载 AppTitleBar，页面标题/状态区行为一致。
	component: DESKTOP_BUILD ? DesktopRoot : PlainRoot,
	// 根路由自身的错误兜底（子路由错误由 router 的 defaultErrorComponent 处理）
	errorComponent: RouteErrorComponent,
});
