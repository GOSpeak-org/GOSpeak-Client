import { MessageSquare, Users } from "lucide-react";
import { useState } from "react";
import ChatWindow from "@/components/chat/chatWindow";
import ConversationList from "@/components/chat/conversationList";
import MemberSidebar from "@/components/memberSidebar/memberSidebar";
import {
	directMessageStore,
	useDirectMessageStore,
} from "@/stores/directMessageStore";
import { t } from "@gospeak/i18n";

type MobileChatTab = "conversations" | "members";

/**
 * 移动端聊天页单栏视图（≤767px / 原生壳）。
 *
 * 桌面端聊天页是「ChatWindow + MemberSidebar」两栏并排；手机宽度放不下两栏，
 * 改为单栏 + 顶部「会话 / 成员」切换：未选会话显示列表，选中会话后全宽显示
 * ChatWindow（标题栏带返回按钮，返回即清空选中回到列表）。
 */
export default function MobileChat({
	onStartChat,
}: {
	onStartChat: (identity: string, displayName: string, avatar: string) => void;
}) {
	const activeID = useDirectMessageStore((s) => s.activeConversationID);
	const [tab, setTab] = useState<MobileChatTab>("conversations");
	const tabs = [
		{ id: "conversations", label: t("会话"), Icon: MessageSquare },
		{ id: "members", label: t("成员"), Icon: Users },
	] as const;

	if (activeID) {
		return (
			<div className="bg-card flex h-full w-full flex-col overflow-hidden">
				<ChatWindow onBack={() => directMessageStore.closeConversation()} />
			</div>
		);
	}

	return (
		<div className="bg-card flex h-full w-full flex-col overflow-hidden">
			<div
				role="tablist"
				aria-label={t("聊天视图切换")}
				className="bg-muted/50 mx-2 mt-1 mb-1 flex shrink-0 gap-1 rounded-lg p-1"
			>
				{tabs.map(({ id, label, Icon }) => (
					<button
						key={id}
						type="button"
						role="tab"
						aria-selected={tab === id}
						className={`flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
							tab === id
								? "bg-card text-foreground shadow-sm"
								: "text-faint-foreground"
						}`}
						onClick={() => setTab(id)}
					>
						<Icon size={14} />
						{label}
					</button>
				))}
			</div>
			<div className="min-h-0 flex-1 overflow-hidden">
				{tab === "conversations" ? (
					<ConversationList
						showHeader={false}
						onBrowseMembers={() => setTab("members")}
					/>
				) : (
					<MemberSidebar mode="chat" fullWidth onStartChat={onStartChat} />
				)}
			</div>
		</div>
	);
}
