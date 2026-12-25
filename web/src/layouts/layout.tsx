import { Badge } from "@gospeak/components";
import { useLocation, useNavigate } from "@tanstack/react-router";
import {
	ArrowLeft,
	Headphones,
	Home,
	MessageSquare,
	Settings,
	ShieldCheck,
	Users,
} from "lucide-react";
import { DESKTOP_BUILD, inMobile } from "@gospeak/platform";
import { t } from "@gospeak/i18n";
import {
	useEffect,
	useRef,
	useState,
	lazy,
	Suspense,
	type ReactNode,
} from "react";
import { ErrorBoundary } from "@/components/common/errorBoundary";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useMobileBackButton } from "@/hooks/useMobileBackButton";
import { useMobileKeyboard } from "@/hooks/useMobileKeyboard";
import { useMobilePush } from "@/hooks/useMobilePush";
import DomainWorkspace from "@/layouts/common/domainWorkspace";
import Header from "@/layouts/common/header";
import Main from "@/layouts/common/main";
import Sidebar from "@/layouts/common/sidebar";
import RoomDetail from "@/components/room/roomDetail";
import VoiceStatusBar from "@/components/room/VoiceStatusBar";
import { VoiceSessionProvider } from "@/components/room/VoiceSessionProvider";
import MemberSidebar from "@/components/memberSidebar/memberSidebar";
import UserBar from "@/components/userBar";
import DeviceChangeNotice from "@/components/room/deviceChangeNotice";
import { useTextRoomStore } from "@/stores/textRoomStore";
import { useWorkspaceUiStore } from "@/stores/workspaceUiStore";
import { useDomainStore } from "@/stores/domainStore";
import {
	directMessageStore,
	selectTotalUnread,
	useDirectMessageStore,
} from "@/stores/directMessageStore";
import { useSocketStore } from "@/stores/socketStore";
import {
	notificationStore,
	useNotificationStore,
} from "@/stores/notificationStore";
import { useOverlayRelay } from "@/hooks/useOverlayRelay";
import { useTrayPanel } from "@/hooks/useTrayPanel";
import CardDesktopLayout from "@/layouts/common/cardDesktopLayout";
import DynamicRender from "@/layouts/common/dynamicRender";
import ManageNav from "@/components/manage/manageNav";
import { firstAccessibleManagePath } from "@/components/manage/manageNav";
import { hasManageAccess } from "@/access/permissions";
import {
	MAX_SPLIT_WIDTH,
	MIN_SPLIT_WIDTH,
	clampSplitWidth,
} from "@/layouts/common/splitLayout";

// 非首屏组件按需加载：设置/通知弹窗只在用户点开后才拉 chunk（首次打开后保持挂载，
// 保留内部选中态）；移动端文字舞台是 tab 内的二级视图。静态 import 会把这些模块
// 打进 (app) 路由壳 chunk（进入任意登录页首屏时就要下载），而它们多数场景用不到。
const SettingModal = lazy(
	() => import("@/components/modal/settingModal/settingModal"),
);
const NotificationModal = lazy(
	() => import("@/components/modal/notificationModal"),
);
const MobileTextStage = lazy(
	() => import("@/components/textRoom/MobileTextStage"),
);

type MobileStageTab = "voice" | "text" | "members";

// 注意：子组件一律定义在模块层。若定义在 Layout 函数体内，每次渲染都会生成
// 新组件身份导致整棵子树重挂，与 store 更新互激形成无限循环。
interface LayoutState {
	isDomain: boolean;
	isChat: boolean;
	isManage: boolean;
	isHome: boolean;
	isSettings: boolean;
	isMobile: boolean;
	settingsOpen: boolean;
	splitWidth: string;
	onOpenSettings: () => void;
	splitDragRef: React.RefObject<HTMLDivElement | null>;
	children: ReactNode;
}

function MobileBottomNav({
	isDomain,
	isManage,
	isHome,
	isSettings,
	onOpenSettings,
}: LayoutState) {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const chatActive = pathname.startsWith("/chat");
	const chatUnread = useDirectMessageStore(selectTotalUnread);
	const tabClass = (active: boolean) =>
		`flex min-h-11 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 py-1.5 text-2xs transition-colors ${active ? "text-primary" : "text-faint-foreground"}`;
	return (
		<nav className="border-border bg-card relative z-20 flex shrink-0 border-t pb-[env(safe-area-inset-bottom)]">
			<button
				type="button"
				className={tabClass(isHome)}
				aria-current={isHome ? "page" : undefined}
				onClick={() => navigate({ to: "/discover" })}
			>
				<Home size={20} />
				<span>{t("首页")}</span>
			</button>
			<button
				type="button"
				className={tabClass(chatActive)}
				aria-current={chatActive ? "page" : undefined}
				onClick={() => navigate({ to: "/chat" })}
			>
				<span className="relative">
					<MessageSquare size={20} />
					{chatUnread > 0 && (
						<span className="absolute -top-1.5 -right-2.5">
							<Badge count={chatUnread} />
						</span>
					)}
				</span>
				<span>{t("聊天")}</span>
			</button>
			<button
				type="button"
				className={tabClass(isDomain)}
				aria-current={isDomain ? "page" : undefined}
				onClick={() => {
					const uuid = useDomainStore.getState().currentDomainUUID;
					if (uuid)
						navigate({
							to: "/domain/$domainUUID",
							params: { domainUUID: uuid },
						});
					else navigate({ to: "/discover" });
				}}
			>
				<Headphones size={20} />
				<span>{t("域")}</span>
			</button>
			{hasManageAccess() && (
				<button
					type="button"
					className={tabClass(isManage)}
					aria-current={isManage ? "page" : undefined}
					onClick={() =>
						navigate({
							to: `/manage/${firstAccessibleManagePath() ?? "users"}`,
						})
					}
				>
					<ShieldCheck size={20} />
					<span>{t("管理")}</span>
				</button>
			)}
			<button
				type="button"
				className={tabClass(isSettings)}
				aria-current={isSettings ? "page" : undefined}
				onClick={onOpenSettings}
			>
				<Settings size={20} />
				<span>{t("设置")}</span>
			</button>
		</nav>
	);
}

function MobileStageTabs({
	stageTab,
	setStageTab,
}: {
	stageTab: MobileStageTab;
	setStageTab: (t: MobileStageTab) => void;
}) {
	return (
		<div
			role="tablist"
			aria-label="舞台视图切换"
			className="bg-muted/50 mx-2 mt-1 mb-1 flex gap-1 rounded-lg p-1"
		>
			{(
				[
					["voice", "语音", Headphones],
					["text", "文字", MessageSquare],
					["members", "成员", Users],
				] as const
			).map(([tab, label, Icon]) => (
				<button
					key={tab}
					type="button"
					role="tab"
					aria-selected={stageTab === tab}
					className={`flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
						stageTab === tab
							? "bg-card text-foreground shadow-sm"
							: "text-faint-foreground"
					}`}
					onClick={() => setStageTab(tab)}
				>
					<Icon size={14} />
					{label}
				</button>
			))}
		</div>
	);
}

function MobileLayout(
	state: LayoutState & {
		mobileStage: boolean;
		stageTab: MobileStageTab;
		setStageTab: (t: MobileStageTab) => void;
		leaveMobileStage: () => void;
	},
) {
	const {
		isDomain,
		isManage,
		onOpenSettings,
		children,
		mobileStage,
		stageTab,
		setStageTab,
		leaveMobileStage,
	} = state;

	const currentRoom = useSocketStore((s) => s.currentRoom);
	const selectedRoomInfo = useSocketStore((s) => s.selectedRoomInfo);
	const textRoomName = useTextRoomStore((s) => s.textRoomName);
	// 只取标量：房间/成员事件会换掉整个 rooms 数组，订阅整表会把移动端整棵舞台带着重渲染。
	const membersCount = useSocketStore((s) => {
		const domainUUID = useDomainStore.getState().currentDomainUUID;
		return (
			s.rooms.find(
				(r) =>
					r.name === s.currentRoom &&
					(r.domain_uuid || "") === (domainUUID || ""),
			)?.members?.length ?? 0
		);
	});

	const stageTitle = () => {
		if (stageTab === "text") return textRoomName || "文字房";
		return selectedRoomInfo?.name || currentRoom || "语音房";
	};

	return (
		<div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
			{/* 内容区：移动端只保留底部 Tab 导航，主内容占满整宽 */}
			<div className="flex min-h-0 flex-1 overflow-hidden">
				<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
					{/* 域舞台：选中房间后全屏 */}
					{isDomain && mobileStage ? (
						<div className="bg-muted flex min-h-0 flex-1 flex-col overflow-hidden">
							<div className="border-border bg-card flex h-11 shrink-0 items-center gap-1 border-b px-1">
								<button
									type="button"
									className="hover:bg-muted flex size-11 cursor-pointer items-center justify-center rounded-sm transition-colors"
									onClick={leaveMobileStage}
									aria-label="返回列表"
								>
									<ArrowLeft size={20} />
								</button>
								<div className="min-w-0 flex-1 truncate text-sm font-semibold">
									{stageTitle()}
								</div>
								<span className="text-faint-foreground shrink-0 pr-2 text-xs">
									{membersCount} 人
								</span>
							</div>
							<MobileStageTabs stageTab={stageTab} setStageTab={setStageTab} />
							<div className="min-h-0 flex-1 overflow-hidden">
								{stageTab === "voice" && (
									<div className="h-full">
										<ErrorBoundary
											name="mobile-voice-stage"
											resetKeys={[currentRoom, stageTab]}
											title="语音舞台加载失败"
										>
											<RoomDetail />
										</ErrorBoundary>
									</div>
								)}
								{stageTab === "text" && (
									<div className="bg-card h-full">
										<ErrorBoundary
											name="mobile-text-room"
											resetKeys={[textRoomName, stageTab]}
											title="文字频道加载失败"
										>
											<Suspense fallback={null}>
												<MobileTextStage />
											</Suspense>
										</ErrorBoundary>
									</div>
								)}
								{stageTab === "members" && (
									<div className="bg-muted h-full">
										<ErrorBoundary
											name="mobile-member-sidebar"
											resetKeys={[stageTab]}
											title="成员列表加载失败"
										>
											<MemberSidebar mode="room" fullWidth />
										</ErrorBoundary>
									</div>
								)}
							</div>
						</div>
					) : (
						<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
							<div className="border-border min-h-0 flex-1 overflow-hidden border-t">
								{isDomain && (
									<div className="bg-muted flex h-full flex-col">
										<div className="min-h-0 flex-1 overflow-hidden">
											<DynamicRender />
										</div>
									</div>
								)}
								{isManage && (
									<div className="bg-muted flex h-full min-h-0 flex-col">
										<div className="border-border bg-card max-h-40 shrink-0 overflow-y-auto border-b">
											<ManageNavMobile />
										</div>
										<div className="min-h-0 flex-1 overflow-hidden">
											{children}
										</div>
									</div>
								)}
								{!isDomain && !isManage && (
									<div className="bg-muted h-full overflow-y-auto">
										{children}
									</div>
								)}
							</div>
						</div>
					)}
				</div>
			</div>
			{/* 底部 hub：横跨整宽 */}
			<VoiceStatusBar />
			<div
				className={
					isDomain && mobileStage
						? "pb-[env(safe-area-inset-bottom)]"
						: undefined
				}
			>
				<UserBar
					className="border-border border-t"
					onOpenSettings={onOpenSettings}
				/>
			</div>
			{!(isDomain && mobileStage) && <MobileBottomNav {...state} />}
		</div>
	);
}

function ManageNavMobile() {
	// 移动端管理导航复用桌面组件（始终纵向排列，滚动由外层容器处理）
	return <ManageNav />;
}

function DesktopLayout(state: LayoutState) {
	const {
		isDomain,
		isChat,
		onOpenSettings,
		settingsOpen,
		splitDragRef,
		splitWidth,
		children,
	} = state;

	// 聊天页 / 域工作区用卡片壳层；其他页面继续走原来的左栏 + 主区布局。
	if (isChat || isDomain) {
		return (
			<CardDesktopLayout
				onOpenSettings={onOpenSettings}
				settingsOpen={settingsOpen}
				splitDragRef={splitDragRef}
				splitWidth={splitWidth}
			>
				{/* children（keep-alive 页面）与域工作区都保持挂载，用 display 切换：
				    切走 /chat 后会话草稿与滚动不丢；回到域时语音舞台状态也保留。 */}
				<div
					className="h-full w-full"
					style={{ display: isDomain ? "none" : undefined }}
				>
					{children}
				</div>
				<div
					className="h-full w-full"
					style={{ display: isDomain ? undefined : "none" }}
				>
					<DomainWorkspace
						isDomain={isDomain}
						onOpenSettings={onOpenSettings}
					/>
				</div>
			</CardDesktopLayout>
		);
	}

	return (
		<div className="flex h-full flex-1 overflow-hidden">
			<div className="flex h-full flex-1">
				{/* prev：Sidebar + 房间列表（可拖拽调宽，替代 cui-solid Split） */}
				<div
					className="bg-muted surface-glass flex h-full shrink-0 flex-col justify-between"
					style={{ width: splitWidth }}
				>
					<div className="flex min-h-0 flex-1">
						<Sidebar
							onOpenSettings={onOpenSettings}
							settingsOpen={settingsOpen}
						/>
						<div className="border-border box-border min-w-0 min-h-0 flex-1 border-t border-l border-solid">
							<DynamicRender />
						</div>
					</div>
					<VoiceStatusBar />
					<UserBar onOpenSettings={onOpenSettings} />
				</div>
				<div
					ref={splitDragRef}
					role="separator"
					aria-orientation="vertical"
					aria-valuenow={Number.parseInt(splitWidth, 10) || MIN_SPLIT_WIDTH}
					aria-valuemin={MIN_SPLIT_WIDTH}
					aria-valuemax={MAX_SPLIT_WIDTH}
					aria-label="拖动调整列表宽度"
					tabIndex={0}
					className="bg-border hover:bg-primary focus-visible:bg-primary w-1 shrink-0 cursor-col-resize touch-none transition-colors focus-visible:outline-none"
					title="拖动调整列表宽度（←/→ 微调，Shift 加速）"
				/>
				{/* next：其余页面（聊天 / 域工作区已走上面的卡片壳层） */}
				<Main>
					<div className="border-border bg-muted surface-glass h-full w-full flex-1 border-t">
						{children}
					</div>
				</Main>
			</div>
		</div>
	);
}

export default function Layout({ children }: { children: ReactNode }) {
	const location = useLocation();
	const navigate = useNavigate();
	// 全局快捷键（M 静音等）：挂在布局层，登录后的所有页面都生效
	useGlobalShortcuts();
	// 把主窗口的房间/成员/发言状态接力推给原生覆盖层 HUD（仅桌面端生效）。
	useOverlayRelay();
	// 托盘面板的双向桥：语音状态推给宿主绘制，面板操作回放到同一批 action，
	// 主题 token 同步给原生界面（仅桌面端生效）。
	useTrayPanel();
	// Android 硬件返回键：有历史回退、无历史退到后台（仅移动端生效）。
	useMobileBackButton();
	useMobilePush();
	// 键盘弹出时把聚焦输入框拉进可视区（iOS 原生内缩之外的安全网）。
	useMobileKeyboard();

	// 私聊未读角标要在任意页面都准确：进入应用外壳就预拉一次会话列表（失败静默）。
	useEffect(() => {
		void directMessageStore.loadConversations();
	}, []);

	const isDomain = location.pathname.startsWith("/domain");
	const isChat = location.pathname.startsWith("/chat");
	const isManage = location.pathname.startsWith("/manage");
	const isHome =
		location.pathname === "/" ||
		location.pathname.startsWith("/index") ||
		location.pathname.startsWith("/discover");
	const isSettings = location.pathname === "/settings";

	const [splitWidth, setSplitWidth] = useState(() => {
		const saved = Number.parseInt(localStorage.getItem("splitWidth") ?? "", 10);
		return `${clampSplitWidth(Number.isFinite(saved) ? saved : MIN_SPLIT_WIDTH)}px`;
	});
	const splitDragRef = useRef<HTMLDivElement>(null);
	// 拖拽回调只注册一次，用 ref 读取当前宽度，避免每次宽度变化都重绑监听器
	const splitWidthRef = useRef(splitWidth);
	splitWidthRef.current = splitWidth;

	// 移动端：列表 vs 舞台；域内 tab
	const [mobileStage, setMobileStage] = useState(false);
	const [stageTab, setStageTab] = useState<MobileStageTab>("voice");
	const [isMobile, setIsMobile] = useState(
		typeof window !== "undefined" &&
			(inMobile() || window.matchMedia("(max-width: 767px)").matches),
	);
	const [settingsOpen, setSettingsOpen] = useState(false);
	// 弹窗首次打开后才挂载（触发 lazy chunk 加载）；之后保持挂载，保留内部选中态，
	// 关闭时靠 open=false 返回 null，与原先的挂载语义一致。
	const [settingsMounted, setSettingsMounted] = useState(false);
	const notificationsOpen = useNotificationStore((s) => s.modalOpen);
	const [notificationsMounted, setNotificationsMounted] = useState(false);

	useEffect(() => {
		if (settingsOpen) setSettingsMounted(true);
	}, [settingsOpen]);
	useEffect(() => {
		if (notificationsOpen) setNotificationsMounted(true);
	}, [notificationsOpen]);

	const selectedRoomInfo = useSocketStore((s) => s.selectedRoomInfo);
	const currentRoom = useSocketStore((s) => s.currentRoom);
	const textRoom = useTextRoomStore((s) => s.textRoom);
	const workspaceStage = useWorkspaceUiStore((s) => s.stage);
	const hasVoiceFocus = !!selectedRoomInfo || !!currentRoom;
	const hasTextFocus = !!textRoom;
	const hasRoomFocus = hasVoiceFocus || hasTextFocus;
	const focusKey = `${selectedRoomInfo?.name ?? currentRoom ?? ""}|${textRoom ?? ""}`;

	useEffect(() => {
		const mq = window.matchMedia("(max-width: 767px)");
		const onChange = (e: MediaQueryListEvent) =>
			setIsMobile(inMobile() || e.matches);
		mq.addEventListener("change", onChange);
		return () => mq.removeEventListener("change", onChange);
	}, []);

	// 移动端 tab 跟随主舞台：点文字频道就切文字，点语音频道就回语音
	useEffect(() => {
		if (!isMobile || !isDomain) return;
		setStageTab(workspaceStage === "text" ? "text" : "voice");
	}, [workspaceStage, isMobile, isDomain]);

	// 进房自动切舞台；主动收起只收视图，不断开语音连接
	const [mobileStageDismissed, setMobileStageDismissed] = useState(false);
	const prevFocusKey = useRef(focusKey);

	// 从其它页面点左下语音状态条时，重新展开移动端舞台
	const voiceFocusNonce = useWorkspaceUiStore((s) => s.voiceFocusNonce);
	const lastVoiceFocusNonce = useRef(voiceFocusNonce);
	useEffect(() => {
		if (voiceFocusNonce === lastVoiceFocusNonce.current) return;
		lastVoiceFocusNonce.current = voiceFocusNonce;
		setMobileStageDismissed(false);
	}, [voiceFocusNonce]);
	useEffect(() => {
		if (!isMobile || !isDomain) {
			setMobileStage(false);
			return;
		}
		const focusChanged = focusKey !== prevFocusKey.current;
		prevFocusKey.current = focusKey;
		if (focusChanged) setMobileStageDismissed(false);
		const dismissed = mobileStageDismissed && !focusChanged;
		if (hasRoomFocus && !dismissed) {
			setMobileStage(true);
		} else if (!hasRoomFocus) {
			setMobileStage(false);
		}
	}, [isMobile, isDomain, hasRoomFocus, focusKey, mobileStageDismissed]);

	// 中栏可拖拽调宽（替代 cui-solid Split）
	// 依赖 isMobile：桌面/移动切换会挂载/卸载分隔条，需要重新绑定
	// biome-ignore lint/correctness/useExhaustiveDependencies: isChat 为有意触发器——聊天页与其他页的分隔条是不同 DOM 节点，路由切换后需重新绑定拖拽
	useEffect(() => {
		if (isMobile) return;
		const handle = splitDragRef.current;
		if (!handle) return;

		let dragging = false;
		let pointerId: number | null = null;
		let startX = 0;
		let startWidth = MIN_SPLIT_WIDTH;
		let cleanupDrag: (() => void) | null = null;

		const stopDrag = () => {
			if (!dragging) return;
			dragging = false;
			if (pointerId !== null && handle.hasPointerCapture(pointerId)) {
				handle.releasePointerCapture(pointerId);
			}
			pointerId = null;
			cleanupDrag?.();
			cleanupDrag = null;
		};

		const onPointerDown = (e: PointerEvent) => {
			if (e.button !== 0) return;
			e.preventDefault();
			stopDrag();
			dragging = true;
			pointerId = e.pointerId;
			handle.setPointerCapture(e.pointerId);
			startX = e.clientX;
			startWidth =
				Number.parseInt(splitWidthRef.current, 10) || MIN_SPLIT_WIDTH;

			// 拖动时禁止选中文本，并统一鼠标样式
			const prevUserSelect = document.body.style.userSelect;
			const prevCursor = document.body.style.cursor;
			document.body.style.userSelect = "none";
			document.body.style.cursor = "col-resize";
			cleanupDrag = () => {
				document.body.style.userSelect = prevUserSelect;
				document.body.style.cursor = prevCursor;
			};
		};

		const applyWidth = (w: number) => {
			const width = `${clampSplitWidth(w)}px`;
			splitWidthRef.current = width;
			setSplitWidth(width);
		};

		const persistWidth = () => {
			try {
				localStorage.setItem("splitWidth", splitWidthRef.current);
			} catch {
				// 隐私模式下 localStorage 不可用，仅保留内存态
			}
		};

		const onPointerMove = (ev: PointerEvent) => {
			if (!dragging) return;
			applyWidth(startWidth + (ev.clientX - startX));
		};

		const onKeyDown = (e: KeyboardEvent) => {
			const step = e.shiftKey ? 60 : 20;
			const delta =
				e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
			if (!delta) return;
			e.preventDefault();
			const current =
				Number.parseInt(splitWidthRef.current, 10) || MIN_SPLIT_WIDTH;
			applyWidth(current + delta);
			persistWidth();
		};

		const onPointerUp = () => {
			persistWidth();
			stopDrag();
		};

		handle.addEventListener("pointerdown", onPointerDown);
		handle.addEventListener("pointermove", onPointerMove);
		handle.addEventListener("pointerup", onPointerUp);
		handle.addEventListener("pointercancel", onPointerUp);
		handle.addEventListener("keydown", onKeyDown);
		return () => {
			handle.removeEventListener("pointerdown", onPointerDown);
			handle.removeEventListener("pointermove", onPointerMove);
			handle.removeEventListener("pointerup", onPointerUp);
			handle.removeEventListener("pointercancel", onPointerUp);
			handle.removeEventListener("keydown", onKeyDown);
			stopDrag();
		};
		// isChat 让聊天页 / 其他页切换时在新挂载的分隔条上重新绑定拖拽
	}, [isMobile, isChat]);

	const leaveMobileStage = () => {
		// 只收起舞台，不清房间状态：语音连接保持，左下状态条仍可回到通话
		setMobileStageDismissed(true);
		setMobileStage(false);
	};

	const state: LayoutState = {
		isDomain,
		isChat,
		isManage,
		isHome,
		isSettings,
		isMobile,
		settingsOpen,
		splitWidth,
		// 移动端导航到独立设置页；桌面端维持原有弹窗行为。
		onOpenSettings: () => {
			if (isMobile) navigate({ to: "/settings" });
			else setSettingsOpen(true);
		},
		splitDragRef,
		children,
	};

	return (
		<VoiceSessionProvider>
			<div className="flex h-full min-h-0 flex-1 flex-col">
				{/* 桌面构建的顶栏由根路由的 DesktopTitleBar 提供，这里只服务 Web 构建；
				    移动端舞台自带标题栏，列表页用精简顶栏 */}
				{!DESKTOP_BUILD && !isMobile && <Header />}
				{!DESKTOP_BUILD && isMobile && !(isDomain && mobileStage) && <Header />}

				{isMobile ? (
					<MobileLayout
						{...state}
						mobileStage={mobileStage}
						stageTab={stageTab}
						setStageTab={setStageTab}
						leaveMobileStage={leaveMobileStage}
					/>
				) : (
					<DesktopLayout {...state} />
				)}

				{settingsOpen || settingsMounted ? (
					<Suspense fallback={null}>
						<SettingModal
							open={settingsOpen}
							onClose={() => setSettingsOpen(false)}
						/>
					</Suspense>
				) : null}
				{notificationsOpen || notificationsMounted ? (
					<Suspense fallback={null}>
						<NotificationModal
							open={notificationsOpen}
							onClose={() => notificationStore.closeModal()}
						/>
					</Suspense>
				) : null}
				{/* 设备增删时全局询问是否切换（单例，与设置弹窗互不干扰） */}
				<DeviceChangeNotice />
			</div>
		</VoiceSessionProvider>
	);
}
