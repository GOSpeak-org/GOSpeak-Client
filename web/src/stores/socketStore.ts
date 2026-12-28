import type { SFUProvider } from "@gospeak/sfu-client/types";
import { toast } from "@gospeak/components";
import type { RoomListLayoutPayload } from "@gospeak/protocol/generated/payloads";
import { EVENTS, isAckFailure } from "@gospeak/realtime/events";
import { upsertRoomMembersFromAck } from "@gospeak/realtime/roomState";
import type { MemberInfo, RoomInfo } from "@gospeak/realtime/types";
import type { WSConnectionState } from "@gospeak/realtime/wsClient";
import {
	getSocket,
	onConnected,
	signalEmit,
	waitForConnected,
} from "@/socket/transport";
import { currentDomainUUID } from "@/stores/domainStore";
import { useUserStore } from "@/stores/userStore";
import {
	readColdStartSnapshot,
	rememberActiveDomain,
} from "./coldStartSnapshot";
import { create } from "zustand";

export { EVENTS } from "@gospeak/realtime/events";
export type {
	ActivityEvent,
	MemberInfo,
	RoomInfo,
	RoomPresenceEvent,
} from "@gospeak/realtime/types";
export {
	setAnnouncementHandler,
	setMessageCreatedHandler,
	setPrivateNewHandler,
} from "@/socket/eventHandlers";

/** 用户意图：想留在哪个房间。断线重连时由此派生 rejoin，与服务端派生状态分层。 */
export interface RoomRejoinIntent {
	room: string;
	domain_uuid?: string;
	/** 文字房需完整 re-join；语音房只补信令注册，媒体重建走 voice session 状态机 */
	kind: "text" | "voice";
}

export interface SocketState {
	connected: boolean;
	connecting: boolean;
	socketState: WSConnectionState;
	rooms: RoomInfo[];
	roomLayout: RoomListLayoutPayload;
	/** room:list 请求已发出、结果还没回来：列表据此显示骨架而不是「暂无房间」 */
	roomsLoading: boolean;
	currentRoom: string | null;
	selectedRoomInfo: RoomInfo | null;
	activeSFUProvider: SFUProvider | undefined;
	speechRestricted: boolean;
	speechRestrictionInfo: {
		permanent: boolean;
		expires_at: string | null;
		reason: string;
	} | null;
	/** 发言高亮 identities（signal 聚合 + SFU 原生事件双源写入），事实源在本 store */
	speakingIdentities: string[];
	/** 用户意图：想留在的房间；重连时由此派生 rejoin */
	rejoinIntent: RoomRejoinIntent | null;
	/** 意外掉线提示 toast id，重连成功后 dismiss */
	disconnectNoticeId: string | number | null;
	/** server 事件绑定状态：一次连接生命周期内只绑定一次 */
	serverEventsBound: boolean;
	/** 主动断连（登出 / 让出标签页）：true 时不弹掉线提示 */
	intentionalDisconnect: boolean;
}

/** 冷启动首帧：同步回填上次当前域的房间与布局，信令/接口刷新随后覆盖。 */
function initialRoomState(): Pick<SocketState, "rooms" | "roomLayout"> {
	const empty = { groups: [], ungrouped_position: 0 };
	const domainUUID = currentDomainUUID();
	const snapshot = readColdStartSnapshot(useUserStore.getState().user?.uuid);
	const active = snapshot?.activeDomain;
	if (!domainUUID || !active || active.uuid !== domainUUID) {
		return { rooms: [], roomLayout: empty };
	}
	return {
		rooms: (active.rooms ?? []).filter(
			(room) => room.domain_uuid === domainUUID,
		),
		roomLayout: active.roomLayout ?? empty,
	};
}

export const useSocketStore = create<SocketState>(() => ({
	...initialRoomState(),
	connected: false,
	connecting: false,
	socketState: "new",
	roomsLoading: false,
	currentRoom: null,
	selectedRoomInfo: null,
	activeSFUProvider: undefined,
	speechRestricted: false,
	speechRestrictionInfo: null,
	speakingIdentities: [],
	rejoinIntent: null,
	disconnectNoticeId: null,
	serverEventsBound: false,
	intentionalDisconnect: false,
}));

const resolveUpdater = <T>(v: T | ((prev: T) => T), prev: T): T =>
	typeof v === "function" ? (v as (p: T) => T)(prev) : v;

/** 连接态写入器：wire 装配层（socket/lifecycle、socketEvents）与本文命令共用。 */
export const setConnected = (v: boolean | ((prev: boolean) => boolean)) =>
	useSocketStore.setState((prev) => ({
		connected: resolveUpdater(v, prev.connected),
	}));
export const setConnecting = (v: boolean | ((prev: boolean) => boolean)) =>
	useSocketStore.setState((prev) => ({
		connecting: resolveUpdater(v, prev.connecting),
	}));
export const setRooms = (
	updater: RoomInfo[] | ((prev: RoomInfo[]) => RoomInfo[]),
) => {
	useSocketStore.setState((prev) => ({
		rooms: resolveUpdater(updater, prev.rooms),
		// 任何一次房间列表结果（含增量事件）都代表请求已落地
		roomsLoading: false,
	}));
	const domainUUID = currentDomainUUID();
	if (!domainUUID) return;
	// 只缓存当前域的房间：切域瞬间旧域数据不得写进新域快照
	rememberActiveDomain(useUserStore.getState().user?.uuid, {
		uuid: domainUUID,
		rooms: useSocketStore
			.getState()
			.rooms.filter((room) => room.domain_uuid === domainUUID),
	});
};
export const setRoomLayout = (layout: RoomListLayoutPayload) => {
	useSocketStore.setState({ roomLayout: layout });
	const domainUUID = currentDomainUUID();
	if (!domainUUID) return;
	rememberActiveDomain(useUserStore.getState().user?.uuid, {
		uuid: domainUUID,
		roomLayout: layout,
	});
};
export const setCurrentRoom = (
	room: string | null | ((prev: string | null) => string | null),
) =>
	useSocketStore.setState((prev) => {
		const next = resolveUpdater(room, prev.currentRoom);
		return {
			currentRoom: next,
			// currentRoom 清空 = 用户不再想留在任何房间，rejoin 意图一并撤销
			...(next === null ? { rejoinIntent: null } : {}),
		};
	});
export const setSelectedRoomInfo = (
	info: RoomInfo | null | ((prev: RoomInfo | null) => RoomInfo | null),
) =>
	useSocketStore.setState((prev) => ({
		selectedRoomInfo: resolveUpdater(info, prev.selectedRoomInfo),
	}));
export const setActiveSFUProvider = (
	p:
		| SFUProvider
		| undefined
		| ((prev: SFUProvider | undefined) => SFUProvider | undefined),
) =>
	useSocketStore.setState((prev) => ({
		activeSFUProvider: resolveUpdater(p, prev.activeSFUProvider),
	}));
export const setSpeechRestricted = (
	v: boolean | ((prev: boolean) => boolean),
) =>
	useSocketStore.setState((prev) => ({
		speechRestricted: resolveUpdater(v, prev.speechRestricted),
	}));
export const setSpeechRestrictionInfo = (
	info:
		| SocketState["speechRestrictionInfo"]
		| ((
				prev: SocketState["speechRestrictionInfo"],
		  ) => SocketState["speechRestrictionInfo"]),
) =>
	useSocketStore.setState((prev) => ({
		speechRestrictionInfo: resolveUpdater(info, prev.speechRestrictionInfo),
	}));
export const setSpeakingIdentities = (
	v: string[] | ((prev: string[]) => string[]),
) =>
	useSocketStore.setState((prev) => ({
		speakingIdentities: resolveUpdater(v, prev.speakingIdentities),
	}));
export const setRejoinIntent = (intent: RoomRejoinIntent | null) =>
	useSocketStore.setState({ rejoinIntent: intent });
export const setSocketState = (s: WSConnectionState) =>
	useSocketStore.setState({ socketState: s });

export function currentRoom(): string | null {
	return useSocketStore.getState().currentRoom;
}
/** members 派生自 rooms[] 中当前房，消除 members/rooms 双源时序竞态 */
export function selectMembers(state: SocketState): MemberInfo[] {
	const domainUUID = currentDomainUUID();
	return (
		state.rooms.find(
			(r) =>
				r.name === state.currentRoom &&
				(r.domain_uuid || "") === (domainUUID || ""),
		)?.members ?? []
	);
}

export function clearCurrentRoom() {
	// 离开/被踢/切房退出当前会话：currentRoom 置空同时撤销 rejoin 意图，
	// 并清空发言态，防止陈旧 identity 残留高亮。
	setCurrentRoom(null);
	setSpeakingIdentities([]);
}

export function joinRoom(
	room: string,
	password?: string,
	domain_uuid?: string,
) {
	return waitForConnected()
		.then(() =>
			signalEmit(EVENTS.ROOM_JOIN, {
				room,
				password,
				domain_uuid: domain_uuid ?? currentDomainUUID() ?? undefined,
			}),
		)
		.then((data) => {
			// room 族 ACK 的失败走 data 通道（RoomAckError）：判别函数由协议生成物驱动
			if (isAckFailure(EVENTS.ROOM_JOIN, data)) {
				throw new Error(data.error);
			}
			const resolvedDomain = domain_uuid ?? currentDomainUUID() ?? undefined;
			setCurrentRoom(data.room);
			// 记录用户意图：想留在这个房间（断线重连时由此派生 rejoin）。
			// kind 以本地 rooms 元数据判别，掉线时会再按最新元数据修正。
			const roomMeta = useSocketStore
				.getState()
				.rooms.find(
					(r) =>
						r.name === data.room &&
						(r.domain_uuid || "") === (resolvedDomain || ""),
				);
			setRejoinIntent({
				room: data.room,
				domain_uuid: resolvedDomain,
				kind: roomMeta?.type === "text" ? "text" : "voice",
			});
			// 切房时旧房发言态已失效；新房发言列表由 join 回放 / SFU 原生事件随后送达。
			setSpeakingIdentities([]);
			return data;
		});
}

export function leaveRoom(room: string, domain_uuid?: string) {
	// 仅发信令，不清 currentRoom。状态清理由 session 生命周期统一管理
	// （teardownSession / handleManualLeave / room:kicked），避免切房 fire-and-forget 时
	// .then 清状态与新房 joinRoom 设状态竞态。
	// 离开者已不在 WS room，收不到 member:left；namespace 广播
	// room:updated / room:list:result 负责刷新列表。ack 后再拉一次列表兜底。
	return signalEmit(EVENTS.ROOM_LEAVE, {
		room,
		domain_uuid: domain_uuid ?? currentDomainUUID() ?? undefined,
	}).then((data) => {
		listRooms();
		return data;
	});
}

export function joinRoomSFU(
	room: string,
	stream?: string,
	domain_uuid?: string,
) {
	return waitForConnected()
		.then(() =>
			signalEmit(EVENTS.ROOM_JOIN_SFU, {
				room,
				stream,
				domain_uuid: domain_uuid ?? currentDomainUUID() ?? undefined,
			}),
		)
		.then((data) => {
			// 失败载荷（RoomAckError）保持改造前语义：不上抛，交给上层会话状态机处理。
			// 区别只是不再拿 undefined 字段发一条假的 room_joined 活动。
			if (isAckFailure(EVENTS.ROOM_JOIN_SFU, data)) {
				return data;
			}
			// ack 返回完整成员列表，即时 upsert rooms[]（不等 room:updated）
			if (data.members) {
				const ackMembers: MemberInfo[] = data.members;
				setRooms((prev) =>
					upsertRoomMembersFromAck(
						prev,
						data.room,
						domain_uuid ?? currentDomainUUID() ?? undefined,
						ackMembers,
					),
				);
			}
			return data;
		});
}

export function listRooms() {
	const domainUUID = currentDomainUUID();
	if (!domainUUID) {
		useSocketStore.setState({ rooms: [], roomsLoading: false });
		return;
	}
	useSocketStore.setState({ roomsLoading: true });
	getSocket().emitFireAndForget(EVENTS.ROOM_LIST, { domain_uuid: domainUUID });
}

export function kickMember(room: string, targetIdentity: string) {
	const sent = getSocket().emitFireAndForget(EVENTS.ROOM_KICK, {
		room,
		target_identity: targetIdentity,
		domain_uuid: currentDomainUUID() ?? undefined,
	});
	if (!sent) {
		toast.error("连接未就绪，踢出请求未发送");
	}
}

export function emitMicState(room: string, isMicMuted: boolean) {
	const sent = getSocket().emitFireAndForget(EVENTS.MEMBER_MIC_STATE, {
		room,
		is_mic_muted: isMicMuted,
		domain_uuid: currentDomainUUID() ?? undefined,
	});
	if (!sent) {
		toast.error("连接未就绪，麦克风状态未同步");
	}
}

/**
 * 文字房「正在输入」上报。
 * 纯 UI 提示：发不出去就算了，不要弹 toast 打扰用户；服务端会按 2s 节流广播。
 */
export function emitTyping(
	room: string,
	domainUUID: string | null,
	typing: boolean,
) {
	if (!room) return;
	getSocket().emitFireAndForget(EVENTS.TYPING, {
		room,
		domain_uuid: domainUUID ?? undefined,
		typing,
	});
}

export function selectRoom(room: RoomInfo) {
	setSelectedRoomInfo(room);
}

export function clearSelectedRoom() {
	setSelectedRoomInfo(null);
}

export function setCurrentSFUProvider(provider?: SFUProvider) {
	setActiveSFUProvider(provider);
}

/**
 * 命令式门面：既有 import 路径 @/stores/socketStore 保持不变。
 * 只聚合 store 命令与传输只读口；连接编排（connect / disconnect / 监听）在 @/socket/lifecycle。
 */
export const socketStore = {
	connected: () => useSocketStore.getState().connected,
	currentRoom: () => useSocketStore.getState().currentRoom,
	rooms: () => useSocketStore.getState().rooms,
	currentDomainUUID,
	selectedRoomInfo: () => useSocketStore.getState().selectedRoomInfo,
	joinRoom,
	leaveRoom,
	joinRoomSFU,
	clearCurrentRoom,
	getSocket,
	onConnected,
	listRooms,
	kickMember,
	emitMicState,
	emitTyping,
	selectRoom,
	clearSelectedRoom,
	setCurrentSFUProvider,
};

export default socketStore;
