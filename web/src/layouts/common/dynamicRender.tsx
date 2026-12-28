import { useLocation } from "@tanstack/react-router";
import type { ComponentType } from "react";
import { ErrorBoundary } from "@/components/common/errorBoundary";
import ConversationList from "@/components/chat/conversationList";
import HomePage from "@/components/home/homePage";
import DiscoverSideDomains from "@/components/discover/DiscoverSideDomains";
import ManageNav from "@/components/manage/manageNav";
import RoomList from "@/components/room/roomList";

type PanelId = "manage" | "domain" | "chat" | "discover" | "home";

// 面板按路径前缀选择（长前缀优先匹配）
const PANELS: Record<PanelId, ComponentType> = {
	manage: ManageNav,
	domain: RoomList,
	chat: ConversationList,
	discover: DiscoverSideDomains,
	home: HomePage,
};

function panelOf(pathname: string): PanelId {
	if (pathname === "/manage" || pathname.startsWith("/manage/"))
		return "manage";
	if (pathname === "/domain" || pathname.startsWith("/domain/"))
		return "domain";
	if (pathname === "/chat" || pathname.startsWith("/chat/")) return "chat";
	if (pathname === "/discover" || pathname.startsWith("/discover/"))
		return "discover";
	return "home";
}

export default function DynamicRender() {
	// 只订阅「面板身份」：同一面板内的路径变化不触发重渲染，外壳与面板都保持稳定。
	const panel = useLocation({ select: (l) => panelOf(l.pathname) });
	return <SidePanel panel={panel} />;
}

function SidePanel({ panel }: { panel: PanelId }) {
	const path = useLocation({ select: (l) => l.pathname });
	const Current = PANELS[panel];

	// 组件级边界：左侧面板按路径切换，任一面板崩溃只影响这一栏，
	// 且切到别的路径时自动恢复。
	return (
		<ErrorBoundary
			name="side-panel"
			resetKeys={[path]}
			title="侧边面板加载失败"
		>
			<Current />
		</ErrorBoundary>
	);
}
