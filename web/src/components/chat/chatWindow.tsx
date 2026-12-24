import { Skeleton } from "@gospeak/components";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowLeft, CornerDownLeft, MessageSquareText } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import ChatEmptyState from "@/components/chat/chatEmptyState";
import Avatar from "@/components/common/avatar";
import AsyncState from "@/components/common/AsyncState";
import {
	directMessageStore,
	type PrivateMessageView,
	useDirectMessageStore,
} from "@/stores/directMessageStore";
import { dayKey, formatDateLabel, formatMessageTime } from "@/utils/chatTime";
import { t } from "@gospeak/i18n";

type Row =
	| { kind: "date"; key: string; label: string }
	| { kind: "msg"; key: string; msg: PrivateMessageView };

const EMPTY_MESSAGES: PrivateMessageView[] = [];

/** 日期行与消息行的真实/加载两态共用同一根节点，仅替换叶子内容。 */
function ChatDateRow({
	label,
	loading,
}: {
	label?: string;
	loading?: boolean;
}) {
	return (
		<div className="text-faint-foreground flex items-center gap-1.5 px-4 pt-4 pb-1 text-xs font-medium select-none">
			{loading ? <Skeleton className="h-4 w-28" /> : <span>{label}</span>}
		</div>
	);
}

function ChatMessageRow({
	msg,
	loading,
	convID,
}: {
	msg?: PrivateMessageView;
	loading?: boolean;
	convID: string;
}) {
	const isFailed = !loading && msg?._status === "failed";
	return (
		<div
			className={
				loading
					? "flex gap-3 px-4 py-1"
					: isFailed
						? "bg-destructive/5 flex gap-3 px-4 py-1"
						: "hover:bg-muted flex gap-3 px-4 py-1"
			}
		>
			{loading ? (
				<Skeleton className="mt-0.5 size-9 shrink-0 rounded-full" />
			) : (
				msg && (
					<Avatar
						src={msg.author_avatar}
						name={msg.author_name || msg.author_id}
						alt={msg.author_name || msg.author_id}
						className="mt-0.5 size-9 shrink-0"
						textClass="text-xs"
					/>
				)
			)}
			<div className="min-w-0 flex-1">
				<div className="flex items-baseline gap-2">
					{loading ? (
						<Skeleton className="h-5 w-24" />
					) : (
						<span className="text-foreground truncate text-sm font-semibold">
							{msg?.author_name || msg?.author_id || "?"}
						</span>
					)}
					{loading ? (
						<Skeleton className="h-4 w-10" />
					) : (
						msg && (
							<span className="text-muted-foreground shrink-0 text-2xs">
								{formatMessageTime(msg.created_at)}
							</span>
						)
					)}
				</div>
				<div className="text-foreground text-sm break-words">
					{loading ? (
						<Skeleton className="h-5 w-3/4" />
					) : msg?.deleted ? (
						t("[消息已删除]")
					) : (
						msg?.content
					)}
				</div>
				{isFailed && msg && (
					<div
						role="alert"
						className="text-destructive mt-1 flex items-center gap-3 text-xs"
					>
						<span>
							{t("发送失败：")}
							{msg._error || t("请稍后重试")}
						</span>
						<button
							type="button"
							className="underline underline-offset-2"
							onClick={() => directMessageStore.retryDirect(convID, msg.uuid)}
						>
							{t("重试")}
						</button>
						<button
							type="button"
							className="text-muted-foreground underline underline-offset-2"
							onClick={() => directMessageStore.dismissFailed(convID, msg.uuid)}
						>
							{t("删除")}
						</button>
					</div>
				)}
			</div>
		</div>
	);
}

function ChatMessagesSkeleton({ rows }: { rows: number }) {
	return (
		<div data-skeleton="chat-messages" className="flex flex-col">
			<ChatDateRow loading />
			{Array.from({ length: rows }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
				<ChatMessageRow key={`skeleton-${i}`} loading convID="" />
			))}
		</div>
	);
}

function buildRows(list: PrivateMessageView[]): Row[] {
	const rows: Row[] = [];
	let lastKey = "";
	for (const msg of list) {
		const key = dayKey(msg.created_at);
		if (key && key !== lastKey) {
			lastKey = key;
			rows.push({
				kind: "date",
				key: `date-${key}`,
				label: formatDateLabel(msg.created_at),
			});
		}
		rows.push({ kind: "msg", key: msg.uuid, msg });
	}
	return rows;
}

export default function ChatWindow({ onBack }: { onBack?: () => void } = {}) {
	const active = useDirectMessageStore((s) => s.activeConversationID);
	const conversations = useDirectMessageStore((s) => s.conversations);
	const messages = useDirectMessageStore((s) =>
		active ? (s.pmMessages[active] ?? EMPTY_MESSAGES) : EMPTY_MESSAGES,
	);
	const loadingMessages = useDirectMessageStore((s) => s.loadingMessages);
	const isLoading = active ? !!loadingMessages[active] : false;

	const activeConversation = conversations.find(
		(c) => c.conversation_id === active,
	);
	const peerName =
		activeConversation?.other_display_name ||
		activeConversation?.other_identity ||
		t("选择一个会话");

	const rows = useMemo(() => buildRows(messages), [messages]);

	const scrollRef = useRef<HTMLDivElement>(null);
	const atBottomRef = useRef(true);
	const [content, setContent] = useState("");
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: (index) => (rows[index]?.kind === "date" ? 40 : 72),
		overscan: 10,
	});
	// effect 里只依赖消息数量/会话，避免把 virtualizer 实例放进依赖导致反复滚动
	const virtualizerRef = useRef(virtualizer);
	virtualizerRef.current = virtualizer;

	// 切换会话后一律回到最新消息。用 layout effect 在 paint 前同步滚到底，
	// 避免 rAF 延后一帧导致「消息先出现在顶部再跳到底部」的弹闪。
	// biome-ignore lint/correctness/useExhaustiveDependencies: active 为有意触发器（切会话即重置贴底标记），effect 体内无需引用
	useLayoutEffect(() => {
		atBottomRef.current = true;
	}, [active]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: 仅按行数/会话触发贴底滚动，virtualizer 实例稳定
	useLayoutEffect(() => {
		if (rows.length === 0 || !atBottomRef.current) return;
		virtualizerRef.current.scrollToIndex(rows.length - 1, { align: "end" });
	}, [rows.length, active]);

	function handleScroll() {
		const el = scrollRef.current;
		if (!el) return;
		atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
	}

	function handleSend() {
		const text = content.trim();
		const id = useDirectMessageStore.getState().activeConversationID;
		if (!text || !id) return;
		directMessageStore.sendDirect(id, text);
		setContent("");
		atBottomRef.current = true;
		if (textareaRef.current) textareaRef.current.style.height = "auto";
	}

	function handleKeyDown(e: React.KeyboardEvent) {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
	}

	function handleInput() {
		const el = textareaRef.current;
		if (!el) return;
		setContent(el.value);
		el.style.height = "auto";
		el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
	}

	const items = virtualizer.getVirtualItems();

	// 未选中会话时展示与语音域一致的完整空态，而不是一行漂浮的文字。
	if (!active) {
		return (
			<div className="flex h-full min-w-0 flex-1 flex-col">
				{/* 与域页 ChannelHeader 同构：h-12 + 裸图标，非图标方块 */}
				<header className="border-border relative z-10 flex h-12 shrink-0 items-center gap-2 border-b px-3">
					<MessageSquareText
						size={20}
						className="text-muted-foreground shrink-0"
					/>
					<span className="text-foreground truncate text-sm font-semibold">
						{t("选择一个会话")}
					</span>
				</header>
				<ChatEmptyState />
			</div>
		);
	}

	const iconBtn =
		"ds-icon-btn size-8 text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50";

	return (
		<div className="flex h-full min-w-0 flex-1 flex-col">
			{/* 面板标题栏：图标 + 对方名称（移动端单栏时左侧带返回按钮） */}
			<header className="border-border relative z-10 flex h-12 shrink-0 items-center gap-2 border-b px-3">
				{onBack ? (
					<button
						type="button"
						className="ds-icon-btn text-muted-foreground hover:text-foreground -ml-1 size-9 shrink-0"
						onClick={onBack}
						aria-label={t("返回会话列表")}
					>
						<ArrowLeft size={20} />
					</button>
				) : (
					<MessageSquareText
						size={20}
						className="text-muted-foreground shrink-0"
					/>
				)}
				<span className="text-foreground truncate text-sm font-semibold">
					{peerName}
				</span>
			</header>

			<div
				ref={scrollRef}
				onScroll={handleScroll}
				className="ds-scroll min-h-0 flex-1 overflow-y-auto"
			>
				<AsyncState
					loading={isLoading && messages.length === 0}
					loadingText={t("正在加载消息…")}
					skeleton={<ChatMessagesSkeleton rows={6} />}
					empty={messages.length === 0 && !isLoading}
					emptyText={t("发送一条消息开始对话")}
				>
					{rows.length > 0 && (
						<div
							style={{
								height: `${virtualizer.getTotalSize()}px`,
								position: "relative",
							}}
						>
							{items.map((item) => {
								const row = rows[item.index];
								if (!row) return null;
								return (
									<div
										key={item.key}
										style={{
											position: "absolute",
											top: 0,
											left: 0,
											width: "100%",
											transform: `translateY(${item.start}px)`,
										}}
									>
										<div
											ref={virtualizer.measureElement}
											data-index={item.index}
										>
											{row.kind === "date" ? (
												<ChatDateRow label={row.label} />
											) : (
												<ChatMessageRow msg={row.msg} convID={active} />
											)}
										</div>
									</div>
								);
							})}
						</div>
					)}
				</AsyncState>
			</div>

			{active && (
				<div className="border-border bg-card shrink-0 border-t px-4 pt-2 pb-3">
					<div className="flex items-end gap-2">
						<textarea
							ref={textareaRef}
							value={content}
							onInput={handleInput}
							onKeyDown={handleKeyDown}
							placeholder={t("发送至 {{peerName}}", { peerName: peerName })}
							className="text-foreground placeholder:text-faint-foreground max-h-24 min-h-[36px] w-full flex-1 resize-none bg-transparent py-2 text-sm leading-5 outline-none"
							rows={1}
						/>
						<div className="flex shrink-0 items-center gap-0.5 pb-1">
							<button
								type="button"
								className={iconBtn}
								title={t("发送")}
								disabled={!content.trim()}
								onClick={handleSend}
							>
								<CornerDownLeft size={20} />
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
