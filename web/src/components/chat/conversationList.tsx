// biome-ignore-all lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
import clsx from "clsx";
import { useEffect } from "react";
import { Badge, Skeleton } from "@gospeak/components";
import AsyncState from "@/components/common/AsyncState";
import Avatar from "@/components/common/avatar";
import {
	directMessageStore,
	useDirectMessageStore,
} from "@/stores/directMessageStore";
import type { ConversationDTO } from "@/api/conversation";

/** 会话项：加载态与真实态共用同一层 button / 头像 / 两行文字结构。 */
function ConversationItem({
	conv,
	active,
	onSelect,
	loading,
}: {
	conv?: ConversationDTO;
	active?: boolean;
	onSelect?: (id: string) => void;
	loading?: boolean;
}) {
	if (loading) {
		return (
			<div className="flex w-full items-center gap-2 rounded-md px-2 py-2">
				<Skeleton className="size-8 shrink-0 rounded-full" />
				<div className="flex min-w-0 flex-1 flex-col gap-1.5">
					<div className="flex items-center justify-between">
						<Skeleton className="h-3.5 w-24" />
						<Skeleton className="h-3 w-8" />
					</div>
					<div className="flex items-center justify-between">
						<Skeleton className="h-3 w-32" />
					</div>
				</div>
			</div>
		);
	}
	if (!conv) return null;
	return (
		<button
			type="button"
			className={clsx(
				"flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-left transition-colors",
				active ? "bg-selected" : "hover:bg-muted",
			)}
			onClick={() => onSelect?.(conv.conversation_id)}
		>
			<Avatar
				className="size-8 shrink-0"
				textClass="text-xs"
				src={conv.other_avatar}
				name={conv.other_identity}
			/>
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex items-center justify-between">
					<span className="truncate text-sm font-medium">
						{conv.other_display_name || conv.other_identity}
					</span>
					{conv.last_message_at > 0 && (
						<span className="text-muted-foreground ml-1 shrink-0 text-2xs">
							{new Date(conv.last_message_at).toLocaleTimeString([], {
								hour: "2-digit",
								minute: "2-digit",
							})}
						</span>
					)}
				</div>
				<div className="flex items-center justify-between">
					<span className="text-muted-foreground truncate text-xs">
						{conv.last_content || "\u200b"}
					</span>
					{conv.unread_count > 0 && (
						<Badge count={conv.unread_count} className="ml-1 shrink-0" />
					)}
				</div>
			</div>
		</button>
	);
}

export default function ConversationList() {
	const conversations = useDirectMessageStore((s) => s.conversations);
	const activeID = useDirectMessageStore((s) => s.activeConversationID);
	const loadingList = useDirectMessageStore((s) => s.loadingList);

	useEffect(() => {
		void directMessageStore.loadConversations();
	}, []);

	return (
		<div className="flex h-full w-full flex-col overflow-hidden select-none">
			<div className="border-border flex h-10 items-center border-b px-3">
				<h3 className="text-sm font-bold">聊天</h3>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
				<AsyncState
					loading={loadingList && conversations.length === 0}
					loadingText="正在加载会话…"
					skeleton={Array.from({ length: 6 }, (_, i) => (
						<ConversationItem key={i} loading />
					))}
					empty={conversations.length === 0 && !loadingList}
					emptyText="暂无会话"
					compact
				>
					{conversations.map((conv) => (
						<ConversationItem
							key={conv.conversation_id}
							conv={conv}
							active={activeID === conv.conversation_id}
							onSelect={(id) => directMessageStore.selectConversation(id)}
						/>
					))}
				</AsyncState>
			</div>
		</div>
	);
}
