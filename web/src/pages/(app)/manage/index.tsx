import { createFileRoute, redirect } from "@tanstack/react-router";
import {
	MANAGE_TABS,
	firstAccessibleManagePath,
} from "@/components/manage/manageNav";

/**
 * `/manage` 裸路由：重定向到当前用户第一个有权限的管理子页。
 * 父路由（manage/route.tsx）已做服务端权限确认，这里只负责落位，
 * 避免内容区空白但左侧导航有高亮。
 */
export const Route = createFileRoute("/(app)/manage/")({
	beforeLoad: () => {
		const first = firstAccessibleManagePath();
		const tab =
			MANAGE_TABS.find((item) => item.path === first) ?? MANAGE_TABS[0];
		throw redirect({ to: tab.to });
	},
});
