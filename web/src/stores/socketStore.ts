import type { SFUProvider } from "@gospeak/sfu-client/types";
import { toast } from "@gospeak/components";
import type { RoomListLayoutPayload } from "@gospeak/protocol/generated/payloads";
import { EVENTS, isAckFailure } from "@gospeak/realtime/events";
import { upsertRoomMembersFromAck } from "@gospeak/realtime/roomState";
import type { MemberInfo, RoomInfo } from "@gospeak/realtime/types";
import type { WSConnectionState } from "@gospeak/realtime/wsClient";
import {
	currentDomainUUID,
	getSocket,
	setActiveSFUProvider,
	setCurrentRoom,
	setRejoinIntent,
	setRooms,
	setSelectedRoomInfo,
	setSpeakingIdentities,
	signalEmit,
	waitForConnected,
} from "@/socket/lifecycle";
import { create } from "zustand";

export { EVENTS } from "@gospeak/realtime/events";
export type {
	ActivityEvent,
	MemberInfo,
	RoomInfo,
	RoomPresenceEvent,
} from "@gospeak/realtime/types";
export {
	setPrivateNewHandler,
	setMessageCreatedHandler,
	setAnnouncementHandler,
	onVoiceSessionRebuild,
} from "@/socket/lifecycle";
export { socketStore, socketStore as default } from "./socketFacade";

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

export const useSocketStore = create<SocketState>(() => ({
	connected: false,
	connecting: false,
	socketState: "new",
	rooms: [],
	roomLayout: { groups: [], ungrouped_position: 0 },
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
