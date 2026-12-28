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
import { MIN_SPLIT_WIDTH, clampSplitWidth } from "@/layouts/common/splitLayout";

// 语音舞台只在选中语音房后才渲染，单独成 chunk，不跟着应用外壳一起加载。
const RoomDetail = lazy(() => import("@/components/room/roomDetail"));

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
interface DesktopLayoutProps {
	onOpenSettings: () => void;
	settingsOpen: boolean;
	splitDragRef: React.RefObject<HTMLDivElement | null>;
	splitWidth: string;
	children: ReactNode;
}

type MobileTab = "home" | "chat" | "domain" | "manage" | "settings" | null;

function activeMobileTab(pathname: string): MobileTab {
	if (
		pathname === "/" ||
		pathname.startsWith("/index") ||
		pathname.startsWith("/discover")
	)
		return "home";
	if (pathname.startsWith("/chat")) return "chat";
	if (pathname.startsWith("/domain")) return "domain";
	if (pathname.startsWith("/manage")) return "manage";
	if (pathname === "/settings") return "settings";
	return null;
}

/** 底部导航只订阅「当前激活项」，切路由不会带着整壳一起重渲染。 */
function MobileBottomNav({ onOpenSettings }: { onOpenSettings: () => void }) {
	const navigate = useNavigate();
	const activeTab = useLocation({
		select: (l) => activeMobileTab(l.pathname),
	});
	const isHome = activeTab === "home";
	const chatActive = activeTab === "chat";
	const isDomain = activeTab === "domain";
	const isManage = activeTab === "manage";
	const isSettings = activeTab === "settings";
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

function MobileLayout({
	onOpenSettings,
	children,
}: {
	onOpenSettings: () => void;
	children: ReactNode;
}) {
	// 移动端只在「域 / 管理」结构变化时才需要重绘整壳；普通切页交给下方最小订阅节点。
	const isDomain = useLocation({
		select: (l) => l.pathname.startsWith("/domain"),
	});
	const isManage = useLocation({
		select: (l) => l.pathname.startsWith("/manage"),
	});

	const [mobileStage, setMobileStage] = useState(false);
	const [stageTab, setStageTab] = useState<MobileStageTab>("voice");
	const [mobileStageDismissed, setMobileStageDismissed] = useState(false);
	const currentRoom = useSocketStore((s) => s.currentRoom);
	const selectedRoomInfo = useSocketStore((s) => s.selectedRoomInfo);
	const textRoomName = useTextRoomStore((s) => s.textRoomName);
	const textRoom = useTextRoomStore((s) => s.textRoom);
	const workspaceStage = useWorkspaceUiStore((s) => s.stage);
	const hasRoomFocus = !!selectedRoomInfo || !!currentRoom || !!textRoom;
	const focusKey = `${selectedRoomInfo?.name ?? currentRoom ?? ""}|${textRoom ?? ""}`;
	const prevFocusKey = useRef(focusKey);
	const voiceFocusNonce = useWorkspaceUiStore((s) => s.voiceFocusNonce);
	const lastVoiceFocusNonce = useRef(voiceFocusNonce);

	// 移动端 tab 跟随主舞台：点文字频道就切文字，点语音频道就回语音
	useEffect(() => {
		if (!isDomain) return;
		setStageTab(workspaceStage === "text" ? "text" : "voice");
	}, [workspaceStage, isDomain]);

	// 从其它页面点左下语音状态条时，重新展开移动端舞台
	useEffect(() => {
		if (voiceFocusNonce === lastVoiceFocusNonce.current) return;
		lastVoiceFocusNonce.current = voiceFocusNonce;
		setMobileStageDismissed(false);
	}, [voiceFocusNonce]);

	// 进房自动切舞台；主动收起只收视图，不断开语音连接
	useEffect(() => {
		if (!isDomain) {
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
	}, [isDomain, hasRoomFocus, focusKey, mobileStageDismissed]);

	const leaveMobileStage = () => {
		// 只收起舞台，不清房间状态：语音连接保持，左下状态条仍可回到通话
		setMobileStageDismissed(true);
		setMobileStage(false);
	};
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
		<>
			{!DESKTOP_BUILD && !(isDomain && mobileStage) && <Header />}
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
								<MobileStageTabs
									stageTab={stageTab}
									setStageTab={setStageTab}
								/>
								<div className="min-h-0 flex-1 overflow-hidden">
									{stageTab === "voice" && (
										<div className="h-full">
											<ErrorBoundary
												name="mobile-voice-stage"
												resetKeys={[currentRoom, stageTab]}
												title="语音舞台加载失败"
											>
												<Suspense fallback={null}>
													<RoomDetail />
												</Suspense>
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
				{!(isDomain && mobileStage) && (
					<MobileBottomNav onOpenSettings={onOpenSettings} />
				)}
			</div>
		</>
	);
}

function ManageNavMobile() {
	// 移动端管理导航复用桌面组件（始终纵向排列，滚动由外层容器处理）
	return <ManageNav />;
}

function DesktopLayout({
	onOpenSettings,
	settingsOpen,
	splitDragRef,
	splitWidth,
	children,
}: DesktopLayoutProps) {
	return (
		<CardDesktopLayout
			onOpenSettings={onOpenSettings}
			settingsOpen={settingsOpen}
			splitDragRef={splitDragRef}
			splitWidth={splitWidth}
		>
			<DesktopMainPanels onOpenSettings={onOpenSettings}>
				{children}
			</DesktopMainPanels>
		</CardDesktopLayout>
	);
}

/**
 * 桌面端所有页面统一走卡片壳层（图标轨 / 列表 / 主区 / 成员栏），仅主区内容按路由切换；
 * children 与域工作区都保持挂载，用 display 切换：切走 /chat 后会话草稿与滚动不丢，
 * 回到域时语音舞台状态也保留。这里只订阅「是否在域路由」，壳层与其它页面不随切页重渲染。
 */
function DesktopMainPanels({
	onOpenSettings,
	children,
}: {
	onOpenSettings: () => void;
	children: ReactNode;
}) {
	const isDomain = useLocation({
		select: (l) => l.pathname.startsWith("/domain"),
	});
	return (
		<>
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
				<DomainWorkspace isDomain={isDomain} onOpenSettings={onOpenSettings} />
			</div>
		</>
	);
}

export default function Layout({ children }: { children: ReactNode }) {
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

	const [splitWidth, setSplitWidth] = useState(() => {
		const saved = Number.parseInt(localStorage.getItem("splitWidth") ?? "", 10);
		return `${clampSplitWidth(Number.isFinite(saved) ? saved : MIN_SPLIT_WIDTH)}px`;
	});
	const splitDragRef = useRef<HTMLDivElement>(null);
	// 拖拽回调只注册一次，用 ref 读取当前宽度，避免每次宽度变化都重绑监听器
	const splitWidthRef = useRef(splitWidth);
	splitWidthRef.current = splitWidth;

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

	useEffect(() => {
		const mq = window.matchMedia("(max-width: 767px)");
		const onChange = (e: MediaQueryListEvent) =>
			setIsMobile(inMobile() || e.matches);
		mq.addEventListener("change", onChange);
		return () => mq.removeEventListener("change", onChange);
	}, []);

	// 中栏可拖拽调宽（替代 cui-solid Split）；依赖 isMobile：桌面/移动切换会挂载/卸载分隔条，需要重新绑定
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
	}, [isMobile]);

	// 移动端导航到独立设置页；桌面端维持原有弹窗行为。
	const onOpenSettings = () => {
		if (isMobile) navigate({ to: "/settings" });
		else setSettingsOpen(true);
	};

	return (
		<VoiceSessionProvider>
			<div className="flex h-full min-h-0 flex-1 flex-col">
				{isMobile ? (
					<MobileLayout onOpenSettings={onOpenSettings}>
						{children}
					</MobileLayout>
				) : (
					<DesktopLayout
						onOpenSettings={onOpenSettings}
						settingsOpen={settingsOpen}
						splitDragRef={splitDragRef}
						splitWidth={splitWidth}
					>
						{children}
					</DesktopLayout>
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
