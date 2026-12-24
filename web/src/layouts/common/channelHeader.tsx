import {
	Hash,
	Headphones,
	MessageSquare,
	Settings,
	Users,
	Volume2,
	X,
} from "lucide-react";
import NotificationButton from "@/components/common/notificationButton";
import ChannelSearch from "@/components/textRoom/channelSearch";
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
}

/**
 * Discord 的 56px 频道标题栏：横跨主舞台与右侧侧栏（与聊天页顶栏同高）。
 *
 * 主工作区只有这一条标题栏——聊天区不再自带标题，收起/展开与成员开关都收在这里，
 * 避免同一屏出现两条内容相同的标题栏。
 */
export default function ChannelHeader({
	kind,
	name,
	description,
	onOpenSettings,
}: ChannelHeaderProps) {
	const chatOpen = useWorkspaceUiStore((s) => s.chatOpen);
	const membersOpen = useWorkspaceUiStore((s) => s.membersOpen);
	const toggleChat = useWorkspaceUiStore((s) => s.toggleChat);
	const toggleMembers = useWorkspaceUiStore((s) => s.toggleMembers);
	const textRoom = useTextRoomStore((s) => s.textRoom);
	const textRoomName = useTextRoomStore((s) => s.textRoomName);
	const threadParent = useTextRoomUiStore((s) => s.threadParent);
	const exitThread = useTextRoomUiStore((s) => s.exitThread);

	const Icon = kind === "voice" ? Volume2 : kind === "text" ? Hash : Headphones;

	return (
		<header className="border-border relative z-10 flex h-14 shrink-0 items-center gap-2.5 border-b px-4">
			<Icon size={20} className="text-muted-foreground shrink-0" />
			<span className="text-foreground truncate text-sm font-semibold">
				{name}
			</span>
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
				<button
					type="button"
					className={iconButtonClass}
					data-active={membersOpen}
					onClick={toggleMembers}
					title={t("显示成员列表")}
					aria-label={t("显示成员列表")}
					aria-pressed={membersOpen}
				>
					<Users size={16} />
				</button>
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
			</div>
			{/* 供无障碍与后续扩展：标题栏当前频道标识 */}
			<span className="sr-only">{textRoomName ?? name}</span>
		</header>
	);
}
