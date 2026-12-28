import { useEffect } from "react";
import ChatWindow from "@/components/chat/chatWindow";
import MobileChat from "@/components/chat/mobileChat";
import MembersDrawer from "@/components/memberSidebar/membersDrawer";
import MemberSidebar from "@/components/memberSidebar/memberSidebar";
import { useKeepAliveActive } from "@/components/common/keepAliveOutlet";
import { useMembersPanel } from "@/hooks/useMembersPanel";
import { useMobileViewport } from "@/hooks/useMobileViewport";
import { directMessageStore } from "@/stores/directMessageStore";

export function ChatPage() {
	const isMobile = useMobileViewport();
	const membersPanel = useMembersPanel();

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
			<>
				<ChatActivation />
				<div className="bg-card flex h-full w-full flex-col overflow-hidden">
					<MobileChat onStartChat={onStartChat} />
				</div>
			</>
		);
	}

	return (
		<>
			<ChatActivation />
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
		</>
	);
}

/**
 * 只把 keep-alive 可见性订阅隔离在这个空组件里：页面主体不因 active 翻转而重渲染。
 * 可见时接入信令以获取服务器成员列表；隐藏时停止（原逻辑保持不变）。
 */
function ChatActivation() {
	const isActive = useKeepAliveActive();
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
	return null;
}
