// 连接生命周期：单标签页所有权 / 连接事件回调 / 状态驱动 / rejoin 与断连编排。
// 传输单例在 @/socket/transport，store 状态与业务命令在 @/stores/socketStore，
// wire 事件消费者注册在 @/socket/eventHandlers；本模块只做装配，不定义状态。
import { toast } from "@gospeak/components";
import { getWSEndpoint } from "@gospeak/api-client/ws";
import type { RoomListLayoutPayload } from "@gospeak/protocol/generated/payloads";
import { createProviderReloadHandler } from "@gospeak/realtime/providerReload";
import { createTabLock } from "@gospeak/realtime/tabLock";
import type { RoomPresenceEvent } from "@gospeak/realtime/types";
import { preloadSfuClient } from "@/utils/sfuClient";
import {
	dispatchAnnouncementNew,
	dispatchMessageCreated,
	dispatchPrivateNew,
} from "@/socket/eventHandlers";
import { bindServerEvents } from "@/socket/socketEvents";
import { getSocket, setEndpointResolver } from "@/socket/transport";
import { currentDomainUUID, useDomainStore } from "@/stores/domainStore";
import { useUserStore } from "@/stores/userStore";
import {
	clearSelectedRoom,
	currentRoom,
	joinRoom,
	listRooms,
	setActiveSFUProvider,
	setConnected,
	setConnecting,
	setCurrentRoom,
	setRejoinIntent,
	setRooms,
	setSelectedRoomInfo,
	setSocketState,
	setSpeakingIdentities,
	setSpeechRestrictionInfo,
	setSpeechRestricted,
	useSocketStore,
} from "@/stores/socketStore";
import { setTransportProbe } from "@/utils/connectivity";
import { t } from "@gospeak/i18n";

const tabLock = createTabLock({
	channelName: "gospeak_socket_tab",
	tabId:
		typeof crypto !== "undefined" && "randomUUID" in crypto
			? crypto.randomUUID()
			: `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`,
	probeTimeoutMs: 150,
});

const handleProviderChanged = createProviderReloadHandler({
	showToast: toast as (msg: string) => void,
	preloadSfuClient,
	canRejoin: () =>
		!!useUserStore.getState().user && !!useSocketStore.getState().rejoinIntent,
	attemptRejoin: () => {
		// 语音会话的完整重建交给挂载中的 voice session（拆旧媒体 + refetch token），
		// 清掉语音意图避免重连后 connected 钩子再做一次重复的信令注册。
		const intent = useSocketStore.getState().rejoinIntent;
		if (intent?.kind === "voice") setRejoinIntent(null);
		for (const listener of voiceRebuildListeners) listener();
		connect();
	},
	isConnected: () => adapter.isConnected(),
});

const adapter = getSocket();
setEndpointResolver(() => getWSEndpoint(currentDomainUUID() ?? undefined));

// 媒体重连策略的连通性探测：网卡在线不代表真的通（WiFi 无外网 / 蜂窝弱网），
// 叠加信令连接态才是真实可用性。见 utils/connectivity.ts。
setTransportProbe(() => adapter.getState() === "open");

const presenceListeners = new Set<(event: RoomPresenceEvent) => void>();
const kickedListeners = new Set<() => void>();
/** SFU provider 切换时的 voice session 原地重建回调（useVoiceSession 注册） */
const voiceRebuildListeners = new Set<() => void>();

export function onVoiceSessionRebuild(cb: () => void): () => void {
	voiceRebuildListeners.add(cb);
	return () => {
		voiceRebuildListeners.delete(cb);
	};
}

function emitPresence(event: RoomPresenceEvent) {
	for (const listener of presenceListeners) listener(event);
}

adapter.onStateChange((_prev, next) => {
	setSocketState(next);
	if (next === "open") {
		setConnecting(false);
		setConnected(true);
	} else if (next === "connecting") {
		setConnecting(true);
		setConnected(false);
	} else {
		setConnecting(false);
		setConnected(false);
	}
});

// 断线提示只在「意外掉线」时弹一次，重连成功后清掉，避免抖动刷屏

adapter.onConnected(() => {
	setConnecting(false);
	setConnected(true);
	console.log("[Socket] connected");
	const noticeId = useSocketStore.getState().disconnectNoticeId;
	if (noticeId !== null) {
		toast.dismiss(noticeId);
		useSocketStore.setState({ disconnectNoticeId: null });
		toast.success(t("已重新连接"));
	}
	// 重连时的 rejoin 由用户意图（rejoinIntent）派生，而非手工维护的 pending 标志
	const intent = useSocketStore.getState().rejoinIntent;
	if (intent?.kind === "text") {
		void joinRoom(intent.room, undefined, intent.domain_uuid)
			.then(() => {
				console.log("[Socket] text room re-joined after reconnect");
			})
			.catch((err: unknown) => {
				// 本轮 rejoin 放弃：清意图，等用户手动进房
				setRejoinIntent(null);
				console.warn("[Socket] text room re-join failed:", err);
			});
	}
	// 语音房：只补信令面的注册（媒体链路独立，通常仍连着，不重建会话）。
	if (intent?.kind === "voice") {
		const password = (
			useSocketStore.getState().selectedRoomInfo as {
				_password?: string;
			} | null
		)?._password;
		void joinRoom(intent.room, password, intent.domain_uuid)
			.then(() => {
				console.log("[Socket] voice room signal re-registered");
			})
			.catch((err: unknown) => {
				// 语音会话 UI 已随失败关闭：清意图，避免下次重连幽灵重注册
				setRejoinIntent(null);
				console.warn("[Socket] voice room re-register failed:", err);
				toast.error(t("语音房间连接已断开，请重新进入房间"));
				clearSelectedRoom();
			});
	}
	// 原 solid effect：连接成功即拉取当前域房间列表
	listRooms();
});

adapter.onConnectError((err: Error) => {
	setConnecting(false);
	console.error("[Socket] connect_error:", err.message);
	toast.error(t("连接服务器失败: {{p0}}", { p0: err.message }));
});

adapter.onDisconnected((reason: string) => {
	setConnecting(false);
	setConnected(false);
	const state = useSocketStore.getState();
	const prevRoom = state.currentRoom;
	const prevDomain = currentDomainUUID();
	const prevRoomMeta = prevRoom
		? state.rooms.find((r) => r.name === prevRoom)
		: undefined;
	const wasText = prevRoomMeta?.type === "text";
	// 临时断线：保留 currentRoom / selectedRoomInfo / rejoinIntent，
	// 让语音会话继续存活。真要离开房间时由 useVoiceSession 的 teardown 走 resetRoomState()。
	resetTransientState();
	// 掉线时以服务端派生的房间元数据修正意图的 kind（join 时房间可能尚未入列表）
	if (prevRoom) {
		setRejoinIntent({
			room: prevRoom,
			domain_uuid: prevDomain ?? undefined,
			kind: wasText ? "text" : "voice",
		});
	}
	// 主动断连（登出 / 让出标签页）不打扰用户，只有意外掉线才提示
	if (!state.intentionalDisconnect && useUserStore.getState().user) {
		const noticeId = toast.warning(t("连接已断开，正在尝试重连…"), {
			duration: Number.POSITIVE_INFINITY,
		});
		useSocketStore.setState({ disconnectNoticeId: noticeId });
	}
	console.log("[Socket] disconnected:", reason);
});

export async function connectWithLock(url: string): Promise<string> {
	if (adapter.isConnected()) {
		const current = adapter.getCurrentUrl?.();
		if (current === url) return current;
		adapter.disconnect();
	}
	const state = useSocketStore.getState();
	if (state.connecting) {
		throw new Error("socket connection already in progress");
	}
	// 源头禁止多标签页连接：Web Locks（降级 BroadcastChannel probe），同一浏览器仅一个活动标签页持有 socket
	setConnecting(true);
	const ok = await tabLock.claim();
	if (!ok) {
		setConnecting(false);
		toast.error(t("已在其他标签页连接，请关闭其他标签页后重试"));
		throw new Error(t("已在其他标签页连接，请关闭其他标签页后重试"));
	}
	if (adapter.isConnected()) {
		const current = adapter.getCurrentUrl?.();
		if (current === url) {
			setConnecting(false);
			return current;
		}
		adapter.disconnect();
	}
	try {
		adapter.connect(url);
		if (!useSocketStore.getState().serverEventsBound) {
			useSocketStore.setState({ serverEventsBound: true });
			bindServerEvents(adapter, {
				setRooms,
				setRoomLayout: (value: RoomListLayoutPayload) =>
					useSocketStore.setState({ roomLayout: value }),
				setCurrentRoom,
				setSelectedRoomInfo,
				setActiveSFUProvider,
				setConnecting,
				setConnected,
				setSpeechRestricted,
				setSpeechRestrictionInfo,
				setSpeakingIdentities,
				currentRoom,
				selectedRoomInfo: () => useSocketStore.getState().selectedRoomInfo,
				currentDomainUUID,
				emitPresence,
				emitKicked: () => {
					for (const listener of kickedListeners) listener();
				},
				handleProviderChanged,
				handlePrivateNew: dispatchPrivateNew,
				handleMessageCreated: dispatchMessageCreated,
				handleAnnouncementNew: dispatchAnnouncementNew,
				currentUserName: () => useUserStore.getState().user?.name ?? "",
				currentUserUUID: () => useUserStore.getState().user?.uuid,
			});
		}
		return url;
	} catch (err) {
		setConnecting(false);
		toast.error(
			t("获取连接地址失败: {{p0}}", {
				p0: err instanceof Error ? err.message : String(err),
			}),
		);
		throw err;
	}
}

export function connect() {
	if (adapter.isConnected() || useSocketStore.getState().connecting) return;
	if (!useUserStore.getState().user) {
		toast.warning(t("请先登录"));
		return;
	}
	const socketUrl = import.meta.env.VITE_SOCKET_URL || "";
	void connectWithLock(socketUrl).catch(() => {});
}

/** 网络抖动 / 临时断线：只清「服务端派生」状态，保留用户想待的房间意图。
 *  selectedRoomInfo / currentRoom / rejoinIntent 必须保留 —— 它们是"我要在这个房间"的
 *  本地意图，而 SFU 媒体连接与信令是两条独立的链路，信令抖动不该把语音踢掉。 */
function resetTransientState() {
	useSocketStore.setState({ rooms: [], roomsLoading: false });
	setSpeechRestricted(false);
	setSpeechRestrictionInfo(null);
	setSpeakingIdentities([]);
}

function resetRoomState() {
	setCurrentRoom(null);
	useSocketStore.setState({ rooms: [], roomsLoading: false });
	setSelectedRoomInfo(null);
	setSpeechRestricted(false);
	setSpeechRestrictionInfo(null);
	setActiveSFUProvider(undefined);
	// 断连后旧房间的发言高亮不再有效，清空避免重连/换房时残留误亮。
	setSpeakingIdentities([]);
}

export function disconnect() {
	useSocketStore.setState({ intentionalDisconnect: true });
	presenceListeners.clear();
	kickedListeners.clear();
	adapter.offAllServerEvents();
	useSocketStore.setState({ serverEventsBound: false });
	adapter.disconnect();
	tabLock.release();
	setConnecting(false);
	setConnected(false);
	const noticeId = useSocketStore.getState().disconnectNoticeId;
	if (noticeId !== null) {
		toast.dismiss(noticeId);
		useSocketStore.setState({ disconnectNoticeId: null });
	}
	resetRoomState();
	useSocketStore.setState({ intentionalDisconnect: false });
}

export function onPresence(cb: (event: RoomPresenceEvent) => void): () => void {
	presenceListeners.add(cb);
	return () => {
		presenceListeners.delete(cb);
	};
}

export function onRoomKicked(cb: () => void): () => void {
	kickedListeners.add(cb);
	return () => {
		kickedListeners.delete(cb);
	};
}
// 标签页关闭时释放 owner，允许其他标签页接管
if (typeof window !== "undefined") {
	window.addEventListener("beforeunload", () => {
		tabLock.release();
	});
	// 若异常出现他页 claimed，本页主动让出
	tabLock.setOnForeignClaim(() => {
		if (!adapter.isConnected() && !useSocketStore.getState().connecting) return;
		toast.warning(t("连接已切换到其他标签页"));
		disconnect();
	});
	// 确保监听已建立，能响应他页 probe（Web Locks 模式下为 no-op）
	tabLock.ensureListening();
}

// 原 solid effect：当前域变化时刷新房间列表（已连接状态下）
useDomainStore.subscribe((state, prev) => {
	if (state.currentDomainUUID === prev.currentDomainUUID) return;
	if (useSocketStore.getState().connected) {
		listRooms();
	}
});

// 原 solid effect：登出即断连
useUserStore.subscribe((state) => {
	if (!state.user) disconnect();
});
