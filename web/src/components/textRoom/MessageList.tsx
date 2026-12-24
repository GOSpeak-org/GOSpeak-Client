import { Button } from "@gospeak/components";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncState from "@/components/common/AsyncState";
import PasswordInput from "@/components/common/passwordInput";
import { useCoarsePointer } from "@/hooks/useCoarsePointer";
import { textRoomStore, useTextRoomStore } from "@/stores/textRoomStore";
import type { MessageDTO } from "@/types/message";
import { dayKey, formatDateLabel } from "@/utils/chatTime";
import MessageItem from "./MessageItem";
import { t } from "@gospeak/i18n";

/** 骨架消息行直接复用真实 MessageItem 的 loading 形态。 */
function MessageSkeletonRows({ rows }: { rows: number }) {
	return (
		<>
			{Array.from({ length: rows }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
				<MessageItem key={`skeleton-${i}`} loading coarsePointer={false} />
			))}
		</>
	);
}

interface MessageListProps {
	messages?: MessageDTO[];
	searchActive?: boolean;
	threadParent?: string | null;
	onReply?: (uuid: string) => void;
	onOpenThread?: (uuid: string) => void;
}

type Row =
	| { kind: "date"; key: string; label: string }
	| { kind: "msg"; key: string; msg: MessageDTO; compact: boolean };

function sameAuthor(a: MessageDTO, b: MessageDTO): boolean {
	return (a.author_uuid || a.author_id) === (b.author_uuid || b.author_id);
}

/** 续行判定：同一作者连续发送即可合并，不限时间间隔（非删除消息）。 */
function canGroup(prev: MessageDTO | null, msg: MessageDTO): boolean {
	if (!prev || prev.deleted || msg.deleted) return false;
	return sameAuthor(prev, msg);
}

/** 在消息序列前按天插入日期分隔条；搜索结果不插。 */
function buildRows(list: MessageDTO[], withDates: boolean): Row[] {
	const rows: Row[] = [];
	let lastKey = "";
	let prev: MessageDTO | null = null;
	for (const msg of list) {
		if (withDates) {
			const key = dayKey(msg.created_at);
			if (key && key !== lastKey) {
				lastKey = key;
				// 日期分隔另起一块：新一天的第一条重新显示头像与名字
				prev = null;
				rows.push({
					kind: "date",
					key: `date-${key}`,
					label: formatDateLabel(msg.created_at),
				});
			}
		}
		rows.push({
			kind: "msg",
			key: msg.uuid,
			msg,
			compact: canGroup(prev, msg),
		});
		prev = msg;
	}
	return rows;
}

export default function MessageList({
	messages,
	searchActive = false,
	threadParent,
	onReply,
	onOpenThread,
}: MessageListProps) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const prevScrollHeightRef = useRef(0);
	const coarsePointer = useCoarsePointer();
	const allMessages = useTextRoomStore((s) => s.messages);

	const visibleMessages: MessageDTO[] = useMemo(() => {
		if (searchActive && messages) return messages;
		if (threadParent) {
			const byUuid = new Map<string, MessageDTO>();
			const byParent = new Map<string, MessageDTO[]>();
			for (const m of allMessages) {
				byUuid.set(m.uuid, m);
				if (!m.reply_to) continue;
				const children = byParent.get(m.reply_to) || [];
				children.push(m);
				byParent.set(m.reply_to, children);
			}
			const out: MessageDTO[] = [];
			const seen = new Set<string>();
			const append = (uuid: string) => {
				if (seen.has(uuid)) return;
				const message = byUuid.get(uuid);
				if (!message) return;
				seen.add(uuid);
				out.push(message);
				for (const child of byParent.get(uuid) || []) append(child.uuid);
			};
			append(threadParent);
			return out.sort((a, b) => a.created_at.localeCompare(b.created_at));
		}
		return allMessages;
	}, [allMessages, messages, searchActive, threadParent]);

	// 回复引用按 uuid 一次建索引，避免每行 render 都全量扫一遍 messages。
	const messageByUuid = useMemo(
		() => new Map(visibleMessages.map((m) => [m.uuid, m])),
		[visibleMessages],
	);

	const rows = useMemo(
		() => buildRows(visibleMessages, !searchActive),
		[visibleMessages, searchActive],
	);

	const getItemKey = useCallback(
		(index: number) => rows[index]?.key ?? index,
		[rows],
	);

	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => scrollRef.current,
		// 用 buildRows 生成的稳定 key（消息 uuid / 日期分隔符）当 item key，
		// 否则加载更早消息或删消息后索引整体位移，虚拟列表会按旧索引复用错误节点，
		// 导致 MessageItem 内部状态（展开、编辑、焦点）串到别的消息上。
		getItemKey,
		estimateSize: (index) => (rows[index]?.kind === "date" ? 40 : 76),
		overscan: 12,
	});

	const isAtBottom = useTextRoomStore((s) => s.isAtBottom);
	const setIsAtBottom = useTextRoomStore((s) => s.setIsAtBottom);
	const hasMore = useTextRoomStore((s) => s.hasMore);
	const loading = useTextRoomStore((s) => s.loading);
	const textRoomError = useTextRoomStore((s) => s.textRoomError);
	const needsPassword = useTextRoomStore((s) => s.textRoomNeedsPassword);
	const [password, setPassword] = useState("");
	const [retrying, setRetrying] = useState(false);

	// biome-ignore lint/correctness/useExhaustiveDependencies: 仅按行数与是否贴底触发滚动；virtualizer/ref 稳定，加入依赖会造成滚动抖动
	useEffect(() => {
		const len = rows.length;
		if (len > 0 && isAtBottom) {
			requestAnimationFrame(() => {
				virtualizer.scrollToIndex(len - 1, { align: "end" });
			});
		}
	}, [rows.length, isAtBottom]);

	function handleScroll() {
		const el = scrollRef.current;
		if (!el) return;

		const scrollBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
		setIsAtBottom(scrollBottom < 50);

		if (
			el.scrollTop < 50 &&
			hasMore &&
			!loading &&
			!searchActive &&
			!threadParent
		) {
			prevScrollHeightRef.current = el.scrollHeight;
			void textRoomStore.loadMore().then(() => {
				if (prevScrollHeightRef.current > 0) {
					requestAnimationFrame(() => {
						el.scrollTop = el.scrollHeight - prevScrollHeightRef.current;
						prevScrollHeightRef.current = 0;
					});
				}
			});
		}
	}

	const items = virtualizer.getVirtualItems();

	// 密码错误 / 缺失：给一个能重新输入的入口，而不是把用户晾在空房间里
	if (needsPassword && visibleMessages.length === 0) {
		return (
			<div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6">
				<p className="text-sm font-medium">{t("这个文字房需要密码")}</p>
				<p className="text-muted-foreground text-xs">{textRoomError}</p>
				<form
					className="flex w-full max-w-xs gap-2"
					onSubmit={async (e) => {
						e.preventDefault();
						if (!password || retrying) return;
						setRetrying(true);
						try {
							await textRoomStore.retryTextRoomWithPassword(password);
							setPassword("");
						} finally {
							setRetrying(false);
						}
					}}
				>
					<PasswordInput
						value={password}
						placeholder={t("房间密码")}
						autoComplete="off"
						onChange={(e) => setPassword(e.target.value)}
					/>
					<Button type="submit" disabled={!password || retrying}>
						{retrying ? <Loader2 className="size-4 animate-spin" /> : t("进入")}
					</Button>
				</form>
			</div>
		);
	}

	return (
		<div
			ref={scrollRef}
			onScroll={handleScroll}
			className="ds-scroll min-h-0 flex-1 overflow-y-auto"
		>
			<AsyncState
				loading={loading && visibleMessages.length === 0}
				skeleton={<MessageSkeletonRows rows={6} />}
				error={visibleMessages.length === 0 ? textRoomError : null}
				empty={visibleMessages.length === 0 && !searchActive}
				emptyText={searchActive ? t("没有匹配消息") : t("暂无消息")}
				onRetry={() => void textRoomStore.loadInitial()}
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
									key={row.key}
									style={{
										position: "absolute",
										top: 0,
										left: 0,
										width: "100%",
										transform: `translateY(${item.start}px)`,
									}}
								>
									<div ref={virtualizer.measureElement} data-index={item.index}>
										{row.kind === "date" ? (
											<div className="flex items-center gap-3 px-4 pt-4 pb-1 select-none">
												<span className="bg-border h-px flex-1" />
												<span className="text-faint-foreground text-xs font-semibold">
													{row.label}
												</span>
												<span className="bg-border h-px flex-1" />
											</div>
										) : (
											<MessageItem
												msg={row.msg}
												compact={row.compact}
												coarsePointer={coarsePointer}
												messageByUuid={messageByUuid}
												onReply={onReply}
												onOpenThread={onOpenThread}
											/>
										)}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</AsyncState>
		</div>
	);
}
