import { ChevronDown, ChevronUp, Hash, Headphones } from "lucide-react";
import { lazy, Suspense, useEffect, useRef } from "react";
import { ErrorBoundary } from "@/components/common/errorBoundary";
import MembersDrawer from "@/components/memberSidebar/membersDrawer";
import MemberSidebar from "@/components/memberSidebar/memberSidebar";
import { visibleRoomsForDomain } from "@/components/room/roomListUtils";
import {
	COLLAPSED_CARD_HEIGHT,
	cardHeaderClass,
} from "@/layouts/common/cardHeaderClass";
import ChannelHeader from "@/layouts/common/channelHeader";
import { iconButtonClass } from "@/layouts/common/iconButtonClass";
import { useTextRoomStore } from "@/stores/textRoomStore";
import { useMembersPanel } from "@/hooks/useMembersPanel";
import { t } from "@gospeak/i18n";
import { socketStore, useSocketStore } from "@/stores/socketStore";
import { useTextRoomUiStore } from "@/stores/textRoomUiStore";
import {
	clampChatHeight,
	MIN_CHAT_HEIGHT,
	useWorkspaceUiStore,
} from "@/stores/workspaceUiStore";

// 语音舞台与文字聊天面板都只在进入对应房间后才渲染：单独成 chunk，
// 冷启动首屏（尚未选房）不下载语音/消息渲染代码。
const RoomDetail = lazy(() => import("@/components/room/roomDetail"));
const TextRoomPanel = lazy(() => import("@/components/textRoom/TextRoomPanel"));

interface DomainWorkspaceProps {
	isDomain: boolean;
	mobileHideMembers?: boolean;
	/** 打开全局设置（标题栏设置入口）；由布局注入 */
	onOpenSettings?: () => void;
}

/** 卡片展开/收起时的高度过渡：flex-grow 与 flex-basis 同时插值 */
const CARD_TRANSITION = "flex-grow 220ms ease-out, flex-basis 220ms ease-out";

/**
 * 域工作区（Oopz 式上下分栏）。
 *
 * - 主区上下分：上方语音舞台、下方文字聊天；中间可拖拽分隔条，
 *   高度持久化到 localStorage。
 * - 聊天区是主区的独立兄弟区块，不嵌进任何语音房间视图：切换语音频道
 *   只换上方内容，聊天区与其高度保持不动。
 * - 成员列表是工作区的独立兄弟节点，从页面顶部开始，保持原有组件、
 *   原有宽度与原有浅色（由根容器底色提供，不额外包裹）。
 * - 主工作区使用 card/foreground 语义 token 着色，全局主题 token 不变。
 */
export default function DomainWorkspace({
	isDomain,
	mobileHideMembers = false,
	onOpenSettings,
}: DomainWorkspaceProps) {
	const chatOpen = useWorkspaceUiStore((s) => s.chatOpen);
	const chatHeight = useWorkspaceUiStore((s) => s.chatHeight);
	const setChatHeight = useWorkspaceUiStore((s) => s.setChatHeight);
	const setChatOpen = useWorkspaceUiStore((s) => s.setChatOpen);
	const toggleChatFullscreen = useWorkspaceUiStore(
		(s) => s.toggleChatFullscreen,
	);
	const {
		isOverlay: membersOverlay,
		open: membersOpen,
		setOpen: setMembersOpen,
	} = useMembersPanel();
	const chatFullscreen = useWorkspaceUiStore((s) => s.chatFullscreen);

	const selectedRoom = useSocketStore((s) => s.selectedRoomInfo);
	const currentRoom = useSocketStore((s) => s.currentRoom);
	const textRoom = useTextRoomStore((s) => s.textRoom);
	const textRoomName = useTextRoomStore((s) => s.textRoomName);
	// 顶栏副信息：语音频道显示「当前 / 上限 人」。只取字符串，成员事件换掉 rooms 数组时
	// 引用变了但值不变，不会把整块工作区带着重渲染。
	const roomMembersLabel = useSocketStore((s) => {
		const name = selectedRoom?.name ?? currentRoom;
		if (!name) return "";
		const domainUUID = socketStore.currentDomainUUID();
		const room = s.rooms.find(
			(r) => r.name === name && (r.domain_uuid || "") === (domainUUID || ""),
		);
		return room ? `${room.count} / ${room.limit}` : "";
	});

	// 文字频道搜索：入口已停用，保留选择器便于后续恢复
	// const query = useTextRoomUiStore((s) => s.query);
	// const setQuery = useTextRoomUiStore((s) => s.setQuery);
	// const searchActive = useTextRoomUiStore((s) => s.searchActive);
	// const searching = useTextRoomUiStore((s) => s.searching);

	// 切换文字频道时清掉上一个房间的搜索 / 线程 / 回复状态
	// biome-ignore lint/correctness/useExhaustiveDependencies: textRoom 为有意触发器（切频道即重置）
	useEffect(() => {
		useTextRoomUiStore.getState().resetForRoom();
	}, [textRoom]);

	// 语音舞台只在语音房点亮：进文字频道同样走 room:join，currentRoom 会被设成该频道名，
	// 只按名字判断会把文字频道误认成语音房——顶栏冒出「0 / 0 人」、舞台弹出语音空态。
	const activeRoomType = useSocketStore((s) => {
		const name = selectedRoom?.name ?? s.currentRoom;
		if (!name) return null;
		if (selectedRoom?.type) return selectedRoom.type;
		const domainUUID = socketStore.currentDomainUUID();
		return (
			s.rooms.find(
				(r) => r.name === name && (r.domain_uuid || "") === (domainUUID || ""),
			)?.type ?? null
		);
	});
	const voiceActive =
		activeRoomType !== "text" && (!!selectedRoom || !!currentRoom);
	// 聊天卡只在有文字频道时存在（mobileHideMembers 时整块聊天不展示）
	const hasTextPane = !!textRoom && !mobileHideMembers;
	// 聊天区非常驻：必须已进入文字频道，且用户没有手动收起
	const showChatPanel = chatOpen && hasTextPane;
	// 上方语音卡收起（chatFullscreen）时只留标题栏，聊天卡占满剩余高度
	const voiceCollapsed = showChatPanel && voiceActive && chatFullscreen;
	// 下方聊天卡收起（chatOpen=false）时只留标题栏，语音卡占满剩余高度
	const chatCollapsed = voiceActive && hasTextPane && !chatOpen;
	// 聊天卡占满主区：语音卡收起，或纯文字频道（没有语音舞台）
	const chatFills = voiceCollapsed || (!voiceActive && showChatPanel);
	// 只有上下都展开时才允许拖拽调高
	const canResize = showChatPanel && !chatFills;

	const stackRef = useRef<HTMLDivElement>(null);
	const splitRef = useRef<HTMLDivElement>(null);
	// 拖拽回调只注册一次，用 ref 读取当前高度，避免每次高度变化都重绑监听器
	const chatHeightRef = useRef(chatHeight);
	chatHeightRef.current = chatHeight;

	// 挂载 / 容器尺寸变化时，把保存的高度收敛到「聊天够用、语音不被压死」的区间
	useEffect(() => {
		if (!showChatPanel) return;
		const el = stackRef.current;
		if (!el) return;
		const sync = () => {
			const next = clampChatHeight(chatHeightRef.current, el.clientHeight);
			if (Math.round(next) !== Math.round(chatHeightRef.current)) {
				chatHeightRef.current = next;
				setChatHeight(next);
			}
		};
		sync();
		if (typeof ResizeObserver === "undefined") return;
		const ro = new ResizeObserver(sync);
		ro.observe(el);
		return () => ro.disconnect();
	}, [showChatPanel, setChatHeight]);

	// 拖动分隔条调整上下比例：向上拖 = 聊天变高
	useEffect(() => {
		if (!showChatPanel) return;
		const handle = splitRef.current;
		if (!handle) return;

		let onMove: ((e: MouseEvent) => void) | null = null;
		let onUp: (() => void) | null = null;
		let restoreBody: (() => void) | null = null;

		const stop = () => {
			if (onMove) document.removeEventListener("mousemove", onMove);
			if (onUp) document.removeEventListener("mouseup", onUp);
			onMove = null;
			onUp = null;
			restoreBody?.();
			restoreBody = null;
		};

		const onDown = (e: MouseEvent) => {
			if (e.button !== 0) return;
			// 中间控制条里的收起/展开按钮不触发拖拽
			if ((e.target as HTMLElement).closest("button")) return;
			if (!canResize) return;
			e.preventDefault();
			stop();

			const startY = e.clientY;
			const startHeight = chatHeightRef.current;
			const prevSelect = document.body.style.userSelect;
			const prevCursor = document.body.style.cursor;
			document.body.style.userSelect = "none";
			document.body.style.cursor = "row-resize";
			restoreBody = () => {
				document.body.style.userSelect = prevSelect;
				document.body.style.cursor = prevCursor;
			};

			onMove = (ev: MouseEvent) => {
				const next = clampChatHeight(
					startHeight + (startY - ev.clientY),
					stackRef.current?.clientHeight ?? 0,
				);
				chatHeightRef.current = next;
				setChatHeight(next);
			};
			onUp = () => stop();
			document.addEventListener("mousemove", onMove);
			document.addEventListener("mouseup", onUp);
		};

		handle.addEventListener("mousedown", onDown);
		return () => {
			handle.removeEventListener("mousedown", onDown);
			stop();
		};
	}, [showChatPanel, canResize, setChatHeight]);

	const headerKind = voiceActive
		? ("voice" as const)
		: textRoom
			? ("text" as const)
			: ("empty" as const);
	const headerName = voiceActive
		? (selectedRoom?.name ?? currentRoom ?? t("房间"))
		: textRoom
			? (textRoomName ?? t("文字频道"))
			: t("选择一个房间");
	// 文字频道的顶栏已由 Hash 图标 + 频道名表达，不再重复拼一段 "# 频道名"（R4-2）。
	// 语音房保留人数元数据；空态不显示副标题。
	const headerMeta =
		voiceActive && roomMembersLabel
			? t("{{p0}} 人", { p0: roomMembersLabel })
			: undefined;

	// 语音卡标题栏右侧的收起/展开：有文字频道可让位时才出现
	const voiceCollapseAction =
		voiceActive && showChatPanel ? (
			<button
				type="button"
				className={iconButtonClass}
				title={voiceCollapsed ? t("展开上方") : t("收起上方")}
				aria-label={voiceCollapsed ? t("展开上方") : t("收起上方")}
				onClick={() => toggleChatFullscreen()}
			>
				{voiceCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
			</button>
		) : undefined;

	const channelHeader = (
		<ChannelHeader
			kind={headerKind}
			name={headerName}
			description={headerMeta}
			onOpenSettings={onOpenSettings}
			collapseAction={voiceCollapseAction}
		/>
	);

	return (
		<div
			className="flex h-full min-h-0 w-full min-w-0 flex-1 gap-[var(--card-gap)]"
			style={{ display: isDomain ? undefined : "none" }}
		>
			{/* 主工作区上下两张独立卡片：语音舞台卡 + 文字聊天卡，中间露出画布 */}
			<div ref={stackRef} className="flex min-h-0 min-w-0 flex-1 flex-col">
				<div
					className={`border-border bg-card text-foreground flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border shadow-sm ${
						voiceActive ? "" : chatFills ? "hidden" : "flex-1"
					}`}
					style={
						voiceActive
							? {
									flexGrow: voiceCollapsed ? 0 : 1,
									flexBasis: voiceCollapsed ? COLLAPSED_CARD_HEIGHT : 0,
									transition: CARD_TRANSITION,
								}
							: undefined
					}
				>
					{voiceActive ? (
						<>
							{channelHeader}
							{/* 收起时只保留标题栏 */}
							{!voiceCollapsed && (
								<div className="relative flex min-h-0 flex-1 flex-col">
									<ErrorBoundary
										name="voice-stage"
										resetKeys={[selectedRoom?.name ?? currentRoom]}
										title={t("语音舞台加载失败")}
									>
										<Suspense fallback={null}>
											<RoomDetail />
										</Suspense>
									</ErrorBoundary>
								</div>
							)}
						</>
					) : (
						<>
							{!chatFills && channelHeader}
							<div className="relative flex min-h-0 flex-1 flex-col">
								<VoiceEmptyState />
							</div>
						</>
					)}
				</div>

				{/* 上下卡片间距跟随 --card-gap，与左右卡片间距一致：整条可拖拽，悬停显细线 */}
				{voiceActive && !!textRoom && (
					<div
						ref={splitRef}
						role="separator"
						aria-orientation="horizontal"
						aria-valuenow={Math.round(chatHeight)}
						aria-valuemin={MIN_CHAT_HEIGHT}
						aria-label={t("拖动调整文字聊天高度")}
						title={
							canResize
								? t("拖动调整文字聊天高度（↑/↓ 微调，Shift 加速）")
								: undefined
						}
						tabIndex={canResize ? 0 : -1}
						onKeyDown={(e) => {
							if (!canResize) return;
							const step = e.shiftKey ? 60 : 20;
							const delta =
								e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0;
							if (!delta) return;
							e.preventDefault();
							const next = clampChatHeight(
								chatHeightRef.current + delta,
								stackRef.current?.clientHeight ?? 0,
							);
							chatHeightRef.current = next;
							setChatHeight(next);
						}}
						className={`group relative flex h-[var(--card-gap)] shrink-0 items-center justify-center select-none focus-visible:outline-none ${canResize ? "cursor-row-resize" : "cursor-default"}`}
					>
						<span
							className={`pointer-events-none h-0.5 w-10 rounded-full transition-colors ${canResize ? "group-hover:bg-primary group-focus-visible:bg-primary" : ""}`}
						/>
					</div>
				)}

				{/* 文字聊天：独立卡片；收起后只留这条聊天标题栏 */}
				{(showChatPanel || chatCollapsed) && (
					<section
						className="border-border bg-card text-foreground flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border shadow-sm"
						style={{
							flexGrow: chatFills ? 1 : 0,
							flexBasis: chatCollapsed
								? COLLAPSED_CARD_HEIGHT
								: chatFills
									? 0
									: chatHeight,
							transition: CARD_TRANSITION,
						}}
						aria-label={t("文字聊天")}
					>
						{voiceActive && (
							<header className={`${cardHeaderClass} gap-2.5 px-4`}>
								<Hash size={20} className="text-muted-foreground shrink-0" />
								<span className="text-foreground truncate">
									{textRoomName ?? t("文字聊天")}
								</span>
								<div className="ml-auto flex shrink-0 items-center gap-1">
									<button
										type="button"
										className={iconButtonClass}
										title={chatCollapsed ? t("展开下方") : t("收起下方")}
										aria-label={chatCollapsed ? t("展开下方") : t("收起下方")}
										onClick={() => setChatOpen(!chatOpen)}
									>
										{chatCollapsed ? (
											<ChevronUp size={16} />
										) : (
											<ChevronDown size={16} />
										)}
									</button>
								</div>
							</header>
						)}
						{chatFills && !voiceActive && channelHeader}
						{!chatCollapsed && (
							<div className="min-h-0 flex-1 overflow-hidden">
								<ErrorBoundary
									name="chat-panel"
									resetKeys={[textRoom]}
									title={t("聊天加载失败")}
								>
									<Suspense fallback={null}>
										<TextRoomPanel />
									</Suspense>
								</ErrorBoundary>
							</div>
						)}
					</section>
				)}
			</div>

			{/* 成员列表：宽屏（≥1024px）常驻侧栏；768–1023px 紧凑模式改右侧抽屉（R4-1 / R3-5） */}
			{!membersOverlay && membersOpen && !mobileHideMembers && (
				<ErrorBoundary name="member-sidebar" title={t("成员列表加载失败")}>
					<MemberSidebar mode="room" />
				</ErrorBoundary>
			)}
			{membersOverlay && !mobileHideMembers && (
				<ErrorBoundary name="member-drawer" title={t("成员列表加载失败")}>
					<MembersDrawer
						open={membersOpen}
						onOpenChange={setMembersOpen}
						mode="room"
					/>
				</ErrorBoundary>
			)}
		</div>
	);
}

function VoiceEmptyState() {
	const rooms = useSocketStore((s) => s.rooms);
	const noRooms = visibleRoomsForDomain(
		rooms,
		socketStore.currentDomainUUID(),
	).every((room) => room.type === "text");

	return (
		<div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center select-none">
			<div className="bg-muted border-border flex size-16 items-center justify-center rounded-full border">
				<Headphones size={32} strokeWidth={1.5} className="text-foreground" />
			</div>
			<h2 className="text-foreground text-lg font-bold">
				{noRooms ? t("创建第一个房间") : t("选择一个房间")}
			</h2>
		</div>
	);
}
