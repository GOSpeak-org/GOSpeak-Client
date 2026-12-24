import clsx from "clsx";
import { useEffect } from "react";
import { Badge, Skeleton } from "@gospeak/components";
import AsyncState from "@/components/common/AsyncState";
import Avatar from "@/components/common/avatar";
import {
	directMessageStore,
	useDirectMessageStore,
} from "@/stores/directMessageStore";
import type { ConversationDTO } from "@gospeak/api-client/conversation";
import { t } from "@gospeak/i18n";

/** 会话项：单一根节点，加载态只替换叶子内容，行高与真实态严格一致。 */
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
	return (
		<button
			type="button"
			className={clsx(
				"flex w-full items-center gap-2 rounded-md px-2 py-2 text-left transition-colors",
				active ? "bg-selected" : loading ? "" : "hover:bg-muted",
				loading ? "" : "cursor-pointer",
			)}
			onClick={conv ? () => onSelect?.(conv.conversation_id) : undefined}
		>
			{loading ? (
				<Skeleton className="size-8 shrink-0 rounded-full" />
			) : (
				conv && (
					<Avatar
						className="size-8 shrink-0"
						textClass="text-xs"
						src={conv.other_avatar}
						name={conv.other_identity}
					/>
				)
			)}
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex items-center justify-between">
					{loading ? (
						<Skeleton className="h-5 w-24" />
					) : (
						<span className="truncate text-sm font-medium">
							{conv?.other_display_name || conv?.other_identity}
						</span>
					)}
					{loading ? (
						<Skeleton className="h-4 w-8" />
					) : (
						conv &&
						conv.last_message_at > 0 && (
							<span className="text-muted-foreground ml-1 shrink-0 text-2xs">
								{new Date(conv.last_message_at).toLocaleTimeString([], {
									hour: "2-digit",
									minute: "2-digit",
								})}
							</span>
						)
					)}
				</div>
				<div className="flex items-center justify-between">
					{loading ? (
						<Skeleton className="h-4 w-32" />
					) : (
						<span className="text-muted-foreground truncate text-xs">
							{conv?.last_content || "\u200b"}
						</span>
					)}
					{!loading && conv && conv.unread_count > 0 && (
						<Badge count={conv.unread_count} className="ml-1 shrink-0" />
					)}
				</div>
			</div>
		</button>
	);
}

export default function ConversationList({
	showHeader = true,
	onBrowseMembers,
}: {
	/** 移动端单栏自带「会话/成员」tab，不再重复渲染桌面左栏标题 */
	showHeader?: boolean;
	/** 移动端空会话提示里的跳转入口：切到成员列表发起私聊 */
	onBrowseMembers?: () => void;
} = {}) {
	const conversations = useDirectMessageStore((s) => s.conversations);
	const activeID = useDirectMessageStore((s) => s.activeConversationID);
	const loadingList = useDirectMessageStore((s) => s.loadingList);

	useEffect(() => {
		void directMessageStore.loadConversations();
	}, []);

	return (
		<div className="flex h-full w-full flex-col overflow-hidden select-none">
			{showHeader && (
				<div className="border-border flex h-10 items-center border-b px-3">
					<h3 className="text-sm font-bold">{t("聊天")}</h3>
				</div>
			)}
			<div className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
				<AsyncState
					loading={loadingList && conversations.length === 0}
					loadingText={t("正在加载会话…")}
					skeleton={Array.from({ length: 6 }, (_, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
						<ConversationItem key={`skeleton-${i}`} loading />
					))}
					empty={conversations.length === 0 && !loadingList}
					emptyText={
						onBrowseMembers ? (
							<span className="flex flex-col items-center gap-2">
								<span>{t("暂无会话")}</span>
								<button
									type="button"
									className="text-primary cursor-pointer text-xs underline underline-offset-2"
									onClick={onBrowseMembers}
								>
									{t("去成员列表发起私聊")}
								</button>
							</span>
						) : (
							t("暂无会话")
						)
					}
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
