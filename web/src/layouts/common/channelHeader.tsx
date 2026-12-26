import {
	Hash,
	Headphones,
	MessageSquare,
	Settings,
	Volume2,
	X,
} from "lucide-react";
import type { ReactNode } from "react";
import NotificationButton from "@/components/common/notificationButton";
import MembersToggleButton from "@/components/memberSidebar/membersToggleButton";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
import ChannelSearch from "@/components/textRoom/channelSearch";
import { useMembersPanel } from "@/hooks/useMembersPanel";
import { iconButtonClass } from "@/layouts/common/iconButtonClass";
import { useTextRoomStore } from "@/stores/textRoomStore";
import { t } from "@gospeak/i18n";
import { useTextRoomUiStore } from "@/stores/textRoomUiStore";
import { useWorkspaceUiStore } from "@/stores/workspaceUiStore";

interface ChannelHeaderProps {
	kind: "voice" | "text" | "empty";
	name: string;
	description?: string;
	/** 打开全局设置；不传则不渲染设置入口（如测试或非桌面宿主） */
	onOpenSettings?: () => void;
	/** 右侧操作区末尾追加的节点（工作区分栏的收起/展开按钮） */
	collapseAction?: ReactNode;
}

/**
 * 44px 频道标题栏（语音卡的 header，与其他卡片标题栏共用规格）。
 *
 * 语音卡与文字聊天卡各自有自己的标题栏：这里是语音频道那条；
 * 聊天卡另有一条同规格的聊天标题栏，收起时各自只留下自己的 header。
 */
export default function ChannelHeader({
	kind,
	name,
	description,
	onOpenSettings,
	collapseAction,
}: ChannelHeaderProps) {
	const chatOpen = useWorkspaceUiStore((s) => s.chatOpen);
	const { open: membersOpen, toggle: toggleMembers } = useMembersPanel();
	const toggleChat = useWorkspaceUiStore((s) => s.toggleChat);
	const textRoom = useTextRoomStore((s) => s.textRoom);
	const textRoomName = useTextRoomStore((s) => s.textRoomName);
	const threadParent = useTextRoomUiStore((s) => s.threadParent);
	const exitThread = useTextRoomUiStore((s) => s.exitThread);

	const Icon = kind === "voice" ? Volume2 : kind === "text" ? Hash : Headphones;

	return (
		<header className={`${cardHeaderClass} relative z-10 gap-2.5 px-4`}>
			<Icon size={20} className="text-muted-foreground shrink-0" />
			<span className="text-foreground truncate">{name}</span>
			{description && (
				<>
					<span className="bg-border mx-1 hidden h-5 w-px shrink-0 sm:block" />
					<span className="text-muted-foreground hidden truncate text-xs sm:block">
						{description}
					</span>
				</>
			)}

			<div className="ml-auto flex shrink-0 items-center gap-1">
				{textRoom && <ChannelSearch />}
				{threadParent && (
					<button
						type="button"
						className="bg-selected text-foreground mr-1 inline-flex h-7 cursor-pointer items-center gap-1 rounded-sm px-2 text-xs"
						onClick={exitThread}
						title={t("退出线程视图")}
					>
						{t("线程视图")} <X size={12} />
					</button>
				)}

				{textRoom && (
					<button
						type="button"
						className={iconButtonClass}
						data-active={chatOpen}
						onClick={toggleChat}
						title={t("显示/隐藏文字聊天")}
						aria-label={t("显示/隐藏文字聊天")}
						aria-pressed={chatOpen}
					>
						<MessageSquare size={16} />
					</button>
				)}
				<MembersToggleButton open={membersOpen} onToggle={toggleMembers} />
				<NotificationButton />
				{onOpenSettings && (
					<button
						type="button"
						className={iconButtonClass}
						onClick={onOpenSettings}
						title={t("设置")}
						aria-label={t("设置")}
					>
						<Settings size={16} />
					</button>
				)}
				{collapseAction}
			</div>
			{/* 供无障碍与后续扩展：标题栏当前频道标识 */}
			<span className="sr-only">{textRoomName ?? name}</span>
		</header>
	);
}
