import { lazy, type ReactNode } from "react";

/**
 * (app) 外壳下需要保活的页面表（KeepAliveOutlet 在 `(app)/route` 里消费）。
 *
 * 懒加载：页面常驻是「访问过之后」的事，没理由在进入 (app) 时就把全部异步页面的
 * chunk 一起拉下来（单 chat 就有 128 kB）。Suspense 在 KeepAliveOutlet 内只包住
 * 各自页面，避免一页加载失败或变慢时把已渲染的页也一起退回占位。
 *
 * 约束见 `components/common/keepAliveOutlet`：按精确 pathname 解析，
 * 页面内不得使用 useParams / useSearch / useRouteContext。
 */
const DiscoverPage = lazy(() =>
	import("@/pages/(app)/-discoverPage").then((m) => ({
		default: m.DiscoverPage,
	})),
);
const ChatPage = lazy(() =>
	import("@/pages/(app)/-chatPage").then((m) => ({ default: m.ChatPage })),
);
const ProfilePage = lazy(() =>
	import("@/pages/(app)/-profilePage").then((m) => ({
		default: m.ProfilePage,
	})),
);
const SettingsPage = lazy(() => import("@/components/mobile/settingsPage"));

const APP_KEEP_ALIVE_PAGES: Record<string, ReactNode> = {
	"/discover": <DiscoverPage />,
	"/chat": <ChatPage />,
	"/profile": <ProfilePage />,
	"/settings": <SettingsPage />,
};

export function resolveAppKeepAlivePage(pathname: string): ReactNode | null {
	return APP_KEEP_ALIVE_PAGES[pathname] ?? null;
}
