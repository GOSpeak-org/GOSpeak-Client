import { CornerDownRight, Hash } from "lucide-react";
import { useCallback } from "react";
import { useTextRoomStore } from "@/stores/textRoomStore";
import { useTextRoomUiStore } from "@/stores/textRoomUiStore";
import MessageInput from "./MessageInput";
import MessageList from "./MessageList";
import TypingIndicator from "./TypingIndicator";
import { t } from "@gospeak/i18n";

/**
 * 文字频道面板（Discord 版）：标题栏由 ChannelHeader 统一托管，
 * 这里只负责频道欢迎区、消息列表与输入框，因此主舞台和聊天侧栏都能复用。
 */
export default function TextRoomPanel() {
	const textRoom = useTextRoomStore((s) => s.textRoom);
	const textRoomName = useTextRoomStore((s) => s.textRoomName);
	const hasMore = useTextRoomStore((s) => s.hasMore);
	const messageCount = useTextRoomStore((s) => s.messages.length);

	const searchActive = useTextRoomUiStore((s) => s.searchActive);
	const searchResults = useTextRoomUiStore((s) => s.searchResults);
	const threadParent = useTextRoomUiStore((s) => s.threadParent);
	const setReplyTo = useTextRoomUiStore((s) => s.setReplyTo);
	const openThread = useTextRoomUiStore((s) => s.openThread);
	const exitThread = useTextRoomUiStore((s) => s.exitThread);

	// 新消息只改 messageCount；onReply 若每次 render 新建，会让 MessageItem 的
	// memo 全部失效（overscan 内的可见行跟着重渲染）。
	const handleReply = useCallback(
		(uuid: string) => setReplyTo(threadParent ?? uuid),
		[threadParent, setReplyTo],
	);

	if (!textRoom) {
		return (
			<div className="text-faint-foreground flex h-full flex-col items-center justify-center gap-2 text-sm select-none">
				<Hash size={32} strokeWidth={1.5} />
				<span>{t("从左侧选择一个文字频道开始聊天")}</span>
			</div>
		);
	}

	const showIntro =
		!hasMore && !searchActive && !threadParent && messageCount === 0;

	return (
		<div className="flex h-full min-h-0 flex-col">
			{searchActive && (
				<div className="border-border text-muted-foreground border-b px-4 py-1.5 text-xs">
					{t("找到")}
					{searchResults.length} {t("条匹配消息")}
				</div>
			)}
			{threadParent && (
				<div className="border-border text-muted-foreground flex shrink-0 items-center gap-2 border-b px-4 py-1.5 text-xs">
					<CornerDownRight size={14} />
					<span>{t("线程视图")}</span>
					<button
						type="button"
						className="text-foreground hover:underline ml-auto cursor-pointer"
						onClick={exitThread}
					>
						{t("退出线程")}
					</button>
				</div>
			)}

			{showIntro && (
				<div className="shrink-0 px-4 pt-4 pb-2">
					<div className="bg-muted mb-2 flex size-11 items-center justify-center rounded-full">
						<Hash size={24} strokeWidth={2} className="text-foreground" />
					</div>
					<h1 className="text-foreground text-xl leading-tight font-bold">
						{t("欢迎来到 #")}
						{textRoomName}！
					</h1>
					<p className="text-muted-foreground mt-0.5 text-sm">
						{t("这是")}{" "}
						<strong className="text-foreground font-semibold">
							#{textRoomName}
						</strong>{" "}
						{t("频道的开始。")}
					</p>
				</div>
			)}

			<MessageList
				messages={searchActive ? searchResults : undefined}
				searchActive={searchActive}
				threadParent={threadParent}
				onReply={handleReply}
				onOpenThread={openThread}
			/>

			<TypingIndicator />

			<MessageInput />
		</div>
	);
}
