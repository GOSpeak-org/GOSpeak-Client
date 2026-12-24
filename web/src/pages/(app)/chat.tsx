import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import ChatWindow from "@/components/chat/chatWindow";
import MobileChat from "@/components/chat/mobileChat";
import MembersDrawer from "@/components/memberSidebar/membersDrawer";
import MemberSidebar from "@/components/memberSidebar/memberSidebar";
import { useKeepAliveActive } from "@/components/common/keepAliveOutlet";
import { useMembersPanel } from "@/hooks/useMembersPanel";
import { useMobileViewport } from "@/hooks/useMobileViewport";
import { directMessageStore } from "@/stores/directMessageStore";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/chat")({
	component: ChatPage,
	staticData: { title: t("聊天") },
});

export function ChatPage() {
	const isActive = useKeepAliveActive();
	const isMobile = useMobileViewport();
	const membersPanel = useMembersPanel();

	// 挂载时接入信令以获取服务器成员列表。keep-alive 下隐藏页的 effect 常驻，
	// 只在页面可见时保持连接，切走后断开，避免后台占用信令通道。
	useEffect(() => {
		if (!isActive) return;
		let cancelled = false;
		void import("@/socket/lifecycle").then(({ connect }) => {
			if (!cancelled) connect();
		});
		return () => {
			cancelled = true;
		};
	}, [isActive]);

	const onStartChat = (
		identity: string,
		displayName: string,
		avatar: string,
	) => {
		void directMessageStore.startConversation(identity, displayName, avatar);
	};

	// 移动端（≤767px / 原生壳）两栏并排会各挤 ~180px 且无会话列表入口，改走单栏。
	if (isMobile) {
		return (
			<div className="bg-card flex h-full w-full flex-col overflow-hidden">
				<MobileChat onStartChat={onStartChat} />
			</div>
		);
	}

	return (
		<div className="flex h-full min-h-0 w-full min-w-0 flex-row gap-2.5">
			<div className="border-border bg-card flex h-full min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border shadow-sm">
				<ChatWindow
					membersOpen={membersPanel.open}
					onToggleMembers={membersPanel.toggle}
				/>
			</div>
			{/* 宽屏（≥1024px）常驻成员栏；768–1023px 紧凑模式改右侧抽屉（R3-5） */}
			{!membersPanel.isOverlay && membersPanel.open && (
				<MemberSidebar mode="chat" onStartChat={onStartChat} />
			)}
			{membersPanel.isOverlay && (
				<MembersDrawer
					open={membersPanel.open}
					onOpenChange={membersPanel.setOpen}
					mode="chat"
					onStartChat={(identity, displayName, avatar) => {
						membersPanel.close();
						onStartChat(identity, displayName, avatar);
					}}
				/>
			)}
		</div>
	);
}
