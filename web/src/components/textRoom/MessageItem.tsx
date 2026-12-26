import { Skeleton } from "@gospeak/components";
import {
	CornerDownRight,
	MessageSquarePlus,
	MoreHorizontal,
	Trash2,
} from "lucide-react";
import { memo, useState } from "react";
import Avatar from "@/components/common/avatar";
import ConfirmModal from "@/components/common/ConfirmModal";
import { textRoomStore, useTextRoomStore } from "@/stores/textRoomStore";
import { useUserStore } from "@/stores/userStore";
import type { MessageDTO } from "@/types/message";
import { formatClock } from "@/utils/chatTime";
import MarkdownText from "./MarkdownText";
import ReactionBar from "./ReactionBar";
import { t } from "@gospeak/i18n";

interface MessageItemProps {
	msg?: MessageDTO;
	loading?: boolean;
	coarsePointer: boolean;
	/** 连续同作者消息的续行：不重复头像与名字，hover 时在左侧露出时间 */
	compact?: boolean;
	/** 由 MessageList 按 visibleMessages 一次性预建；回复引用 O(1) 命中。 */
	messageByUuid?: Map<string, MessageDTO>;
	onReply?: (uuid: string) => void;
	onOpenThread?: (uuid: string) => void;
}

/** Discord 风格消息行：左侧 40px 头像、用户名+时间戳、hover 浮出操作条 */
function MessageItem({
	msg,
	loading,
	coarsePointer,
	compact = false,
	messageByUuid,
	onReply,
	onOpenThread,
}: MessageItemProps) {
	const user = useUserStore((s) => s.user);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [actionsOpen, setActionsOpen] = useState(false);
	const removeMessage = useTextRoomStore((s) => s.removeMessage);

	if (loading) {
		return (
			<div className="group relative py-1 pr-4 pl-[72px] leading-[1.375rem]">
				<Skeleton className="absolute top-1 left-4 size-10 rounded-full" />
				<div className="flex items-baseline gap-2">
					<Skeleton className="h-[22px] w-24" />
					<Skeleton className="h-[22px] w-10" />
				</div>
				<div className="mt-1">
					<Skeleton className="h-[22px] w-3/4" />
				</div>
			</div>
		);
	}
	if (!msg) return null;

	// 身份口径统一到 user_uuid（与未读判重、发送乐观消息一致）：
	// author_id 是昵称派生的，用户改昵称后自己的历史消息会被误判成他人。
	// author_uuid 为空（老数据 / 极少数缺字段的推送）时回退到原 identity 判断，
	// 宁可少标一条「自己的」也不要把别人的消息当成自己的（后者会露出删除入口）。
	const isOwn =
		!!user &&
		(msg.author_uuid
			? msg.author_uuid === user.uuid
			: msg.author_id === user.name || msg.author_id === user.display_name);
	const displayName = msg.author_name || msg.author_id || "?";
	const avatarUrl = msg.author_avatar || "";

	const replyMessage = msg.reply_to
		? messageByUuid?.get(msg.reply_to)
		: undefined;

	const clock = formatClock(msg.created_at);

	if (msg.deleted) {
		return (
			<div className="text-muted-foreground px-4 py-1 text-sm italic select-none">
				{t("[消息已删除]")}
			</div>
		);
	}

	const isPending = msg._status === "pending";
	const isFailed = msg._status === "failed";

	return (
		<div
			className={`group relative rounded-md py-1 pr-4 pl-[72px] leading-[1.375rem] hover:bg-muted/60 ${
				compact ? "pt-0.5" : ""
			} ${isFailed ? "bg-destructive/5" : ""}`}
		>
			{replyMessage && (
				<button
					type="button"
					className="text-muted-foreground hover:text-foreground mb-0.5 flex h-5 w-full cursor-pointer items-center gap-1.5 truncate text-left text-xs"
					onClick={() => onOpenThread?.(replyMessage.uuid)}
				>
					<CornerDownRight className="size-3 shrink-0" />
					<span className="text-foreground shrink-0 font-semibold">
						{replyMessage.author_name || replyMessage.author_id}
					</span>
					<span className="truncate">
						{replyMessage.deleted ? t("[消息已删除]") : replyMessage.content}
					</span>
				</button>
			)}

			{!compact && (
				<>
					<Avatar
						src={avatarUrl || undefined}
						name={displayName}
						alt={displayName}
						className="absolute top-1 left-4 size-10"
						textClass="text-sm"
					/>

					<div className="flex items-baseline gap-2">
						<span className="text-foreground hover:underline cursor-pointer text-sm font-semibold">
							{displayName}
						</span>
						{isPending && (
							<span className="text-muted-foreground text-2xs">
								{t("发送中…")}
							</span>
						)}
						{msg.edited_at && (
							<span className="text-muted-foreground text-2xs italic">
								{t("(已编辑)")}
							</span>
						)}
					</div>
				</>
			)}

			{/* 正文右侧留出时间位，避免长行文字压到右下角的小字 */}
			<div className="pr-12">
				<MarkdownText
					text={msg.content}
					className={`ds-markdown ${isPending ? "ds-markdown-pending" : ""}`}
					selfName={user?.name}
				/>
			</div>

			{/* Telegram 式：每条消息右下角附时分小字（跨天的日期由上方日期分隔条给出） */}
			<span className="text-faint-foreground pointer-events-none absolute right-2 bottom-1 text-2xs tabular-nums select-none">
				{clock}
			</span>

			{isFailed && (
				<div className="text-destructive flex items-center gap-2 pt-0.5 text-xs">
					<span>{msg._error || t("发送失败")}</span>
					<button
						type="button"
						className="text-primary cursor-pointer underline underline-offset-2"
						onClick={() => textRoomStore.retryMessage(msg.uuid)}
					>
						{t("重试")}
					</button>
					<button
						type="button"
						className="text-muted-foreground hover:text-foreground cursor-pointer underline underline-offset-2"
						onClick={() => removeMessage(msg.uuid)}
					>
						{t("删除")}
					</button>
				</div>
			)}

			{/* 触屏没有 hover，给一个常驻入口；桌面操作条仍由 group-hover 浮出 */}
			{coarsePointer && (
				<button
					type="button"
					aria-label={t("消息操作")}
					className="text-muted-foreground active:bg-muted absolute top-1 right-1 z-10 flex size-8 max-md:size-11 cursor-pointer items-center justify-center rounded-sm"
					onClick={() => setActionsOpen((v) => !v)}
				>
					<MoreHorizontal size={16} />
				</button>
			)}

			<div
				className={`bg-popover border-border absolute top-1 right-4 z-10 flex items-center gap-0.5 rounded-md border p-0.5 transition-opacity ${
					coarsePointer
						? actionsOpen
							? "pointer-events-auto opacity-100"
							: "pointer-events-none opacity-0"
						: "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
				}`}
			>
				<ReactionBar roomUuid={msg.room_uuid} messageUuid={msg.uuid} />
				<button
					type="button"
					className="ds-icon-btn text-muted-foreground size-7 max-md:size-11"
					onClick={() => onReply?.(msg.uuid)}
					title={t("回复")}
					aria-label={t("回复")}
				>
					<MessageSquarePlus size={16} />
				</button>
				<button
					type="button"
					className="ds-icon-btn text-muted-foreground size-7 max-md:size-11"
					onClick={() => onOpenThread?.(msg.uuid)}
					title={t("打开线程")}
					aria-label={t("打开线程")}
				>
					<CornerDownRight size={16} />
				</button>
				{isOwn && (
					<button
						type="button"
						className="ds-icon-btn text-muted-foreground hover:text-destructive size-7 max-md:size-11"
						onClick={() => setConfirmDelete(true)}
						title={t("删除消息")}
						aria-label={t("删除消息")}
					>
						<Trash2 size={14} />
					</button>
				)}
			</div>

			<ConfirmModal
				open={confirmDelete}
				title={t("删除消息")}
				message={t(
					"确认删除这条消息？删除后其他成员也将无法看到，且不能撤销。",
				)}
				confirmText={t("删除")}
				onClose={() => setConfirmDelete(false)}
				onConfirm={() => {
					setConfirmDelete(false);
					textRoomStore.deleteMessage(msg.uuid);
				}}
			/>
		</div>
	);
}

export default memo(MessageItem);
