import clsx from "clsx";
import { Users } from "lucide-react";
import { useEffect } from "react";
import { Badge, Skeleton } from "@gospeak/components";
import AsyncState from "@/components/common/AsyncState";
import Avatar from "@/components/common/avatar";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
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
				"flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors",
				active ? "bg-selected" : loading ? "" : "hover:bg-muted",
				loading ? "" : "cursor-pointer",
			)}
			onClick={conv ? () => onSelect?.(conv.conversation_id) : undefined}
		>
			{loading ? (
				<Skeleton className="size-9 shrink-0 rounded-full" />
			) : (
				conv && (
					<Avatar
						className="size-9 shrink-0"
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

	/*
	 * 会话搜索暂时停用（2026-12-26）。恢复时取消本段与下方搜索框 JSX 的注释，
	 * 并恢复 Search / X / useState / useMemo import。
	 * const [query, setQuery] = useState("");
	 * // 会话搜索：按对方名字 / 身份 / 最近一条消息过滤，纯本地过滤，不发请求。
	 * const keyword = query.trim().toLowerCase();
	 * const visible = useMemo(
	 * 	() =>
	 * 		keyword
	 * 			? conversations.filter((conv) =>
	 * 					`${conv.other_display_name} ${conv.other_identity} ${conv.last_content}`
	 * 						.toLowerCase()
	 * 						.includes(keyword),
	 * 				)
	 * 			: conversations,
	 * 	[conversations, keyword],
	 * );
	 */

	return (
		<div className="flex h-full w-full flex-col overflow-hidden select-none">
			{showHeader && (
				<div className={`${cardHeaderClass} justify-between px-3`}>
					<h3>{t("聊天")}</h3>
					{!loadingList && (
						<span className="text-faint-foreground text-xs">
							{conversations.length === 1
								? t("1 个会话")
								: t("{{p0}} 个会话", { p0: conversations.length })}
						</span>
					)}
				</div>
			)}
			{/* 搜索框暂时停用（2026-12-26），恢复时取消本块注释 */}
			{/*
			{showHeader && (
				<label className="bg-muted text-faint-foreground focus-within:ring-ring mx-2 my-2 flex h-8 max-md:min-h-11 items-center gap-1.5 rounded-field px-2.5 text-xs ring-1 ring-transparent">
					<Search size={14} className="shrink-0" />
					<input
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder={t("搜索会话…")}
						aria-label={t("搜索会话")}
						className="text-foreground placeholder:text-faint-foreground min-w-0 flex-1 bg-transparent text-xs outline-none"
					/>
					{query && (
						<button
							type="button"
							aria-label={t("清除搜索")}
							onClick={() => setQuery("")}
							className="hover:text-foreground flex size-5 max-md:size-11 shrink-0 cursor-pointer items-center justify-center rounded-sm transition-colors"
						>
							<X size={14} />
						</button>
					)}
				</label>
			)}
			*/}
			<div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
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
									className="border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary flex max-md:min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-sm border px-3.5 text-xs font-medium transition-colors"
									onClick={onBrowseMembers}
								>
									<Users size={14} className="shrink-0" />
									{t("去成员列表发起私聊")}
								</button>
							</span>
						) : (
							t("暂无会话")
						)
					}
					compact
				>
					<div className="text-faint-foreground px-1.5 pt-1 pb-1 text-2xs font-bold">
						{t("私信")}
					</div>
					{/* 搜索停用后不再有「没有匹配的会话」；恢复搜索时一并恢复此分支 */}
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
