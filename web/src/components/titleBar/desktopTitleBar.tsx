import { createDesktop, DESKTOP_BUILD } from "@gospeak/platform";
import { useEffect } from "react";
import { useThemeStore } from "@/stores/themeStore";
import { useUserStore } from "@/stores/userStore";
import AppTitleBar from "./appTitleBar";
import { useRouteTitle } from "@/hooks/useRouteTitle";

/**
 * 桌面构建的窗口标题栏。Web 构建里 `DESKTOP_BUILD` 恒为 false，
 * 组件返回 null，DOM 与改动前一致。
 */
export default function DesktopTitleBar() {
	if (!DESKTOP_BUILD) return null;
	return <DesktopTitleBarLive />;
}

function DesktopTitleBarLive() {
	const title = useRouteTitle();
	const isDark = useThemeStore((s) => s.isDark);
	const loggedIn = useUserStore((s) => !!s.user);

	// 原生外观（Windows 标题按钮字形、macOS / Linux 的菜单与对话框）跟随应用主题。
	useEffect(() => {
		void createDesktop()
			.window.setAppearance(isDark ? "dark" : "light")
			.catch(() => {});
	}, [isDark]);

	return <AppTitleBar title={title} showConnection={loggedIn} />;
}
