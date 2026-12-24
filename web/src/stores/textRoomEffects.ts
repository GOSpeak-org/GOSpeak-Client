import { toast } from "@gospeak/components";
import { EVENTS } from "@gospeak/realtime/events";
import { socketStore } from "@/stores/socketStore";
import { useDomainStore } from "@/stores/domainStore";
import { useUserStore } from "@/stores/userStore";
import { unreadStore } from "@/stores/unreadStore";
import { roomTypingKey, useTypingStore } from "@/stores/typingStore";
import type { MessageDTO } from "@/types/message";
import { isRoomPasswordError, localizedApiMessage } from "@gospeak/api-client";
import { loadInitial, replaySinceLastMessage } from "./textRoomHistory";
import { applyCreated, applyDeleted, sendMachine } from "./textRoomSend";
import { getState, isStale, useTextRoomStore } from "./textRoomState";

// ------------------------------------------------------------------
// socket 监听注册：当前房间强相关的事件，随 join/leave 绑定与解绑
// ------------------------------------------------------------------

// 当前房间绑定的 socket 监听解绑句柄。
let socketCleanups: Array<() => void> = [];

function removeListeners() {
	for (const fn of socketCleanups) fn();
	socketCleanups = [];
}

function addListeners() {
	removeListeners();
	const socket = socketStore.getSocket();
	if (!socket) return;

	socketCleanups = [
		// MESSAGE_CREATED 由 socketEvents 全局注册（离开房间后也要累计未读），
		// 这里只绑定与「当前房间」强相关的事件。
		socket.onServerEvent(EVENTS.MESSAGE_UPDATED, handleUpdated),
		socket.onServerEvent(EVENTS.MESSAGE_DELETED, handleDeleted),
		socket.onServerEvent(EVENTS.MESSAGE_REACTION, handleReaction),
	];
}

// ------------------------------------------------------------------
// 未读：判重口径统一到 author_uuid（user_uuid）
// ------------------------------------------------------------------

/**
 * 收到一条不属于当前房间（或当前没有房间）的消息：只累计未读，不写消息列表。
 *
 * 判重口径用 `author_uuid`（稳定的用户唯一标识），不再用 `author_id` 与昵称：
 * 用户改昵称后 `author_id` 仍是旧值，按旧口径会把自己的消息误计成未读。
 * `author_uuid` 为空（老数据 / 极少数缺字段的推送）时**保守计未读**——
 * 宁可多提示一次，也不要漏掉真正的未读。
 */
function incrementUnread(dto: MessageDTO) {
	const roomUUID = dto.room_uuid;
	if (!roomUUID) return;
	const me = useUserStore.getState().user;
	if (me && dto.author_uuid && dto.author_uuid === me.uuid) {
		return;
	}
	unreadStore.increment(roomUUID);
}

/**
 * socketEvents 全局 message:created 的入口：按「是否属于当前房间」分流。
 *
 * 不在任何文字房，或消息属于其它频道：只累计未读，绝不塞进当前消息列表。
 */
export function applyIncoming(dto: MessageDTO) {
	const current = getState().textRoom;
	if (!current || (dto.room_uuid && dto.room_uuid !== current)) {
		incrementUnread(dto);
		return;
	}
	applyCreated(dto);
	// 正停在这个文字房里看消息：除了进房/拉历史时上报游标，新消息到达也要推进服务端已读游标
	// （按时间窗合并，避免每条消息一个 POST）。否则重连后 syncUnreadCursors 会按旧游标
	// 把已经看过的消息重新算成未读。
	if (dto.room_uuid === current && dto.uuid && !dto._status) {
		scheduleReadReport(current, dto.uuid);
	}
}

/** 当前打开的文字房的已读游标上报合并窗口。 */
const READ_REPORT_DELAY_MS = 500;
let readReportTimer: ReturnType<typeof setTimeout> | null = null;
let pendingReadReport: { roomUUID: string; messageUUID: string } | null = null;

function flushReadReport() {
	if (readReportTimer !== null) {
		clearTimeout(readReportTimer);
		readReportTimer = null;
	}
	const pending = pendingReadReport;
	pendingReadReport = null;
	if (pending) unreadStore.markRead(pending.roomUUID, pending.messageUUID);
}

function scheduleReadReport(roomUUID: string, messageUUID: string) {
	// 固定窗口（不重置计时器）：持续刷屏时也保证每 500ms 至多上报一次，且总是最新那条。
	pendingReadReport = { roomUUID, messageUUID };
	if (readReportTimer !== null) return;
	readReportTimer = setTimeout(() => {
		readReportTimer = null;
		const pending = pendingReadReport;
		pendingReadReport = null;
		if (pending) unreadStore.markRead(pending.roomUUID, pending.messageUUID);
	}, READ_REPORT_DELAY_MS);
}

function handleUpdated(dto: MessageDTO) {
	applyUpdated(dto);
}

function handleDeleted(dto: Pick<MessageDTO, "uuid">) {
	applyDeleted(dto);
}

function handleReaction(dto: {
	action: "added" | "removed";
	message_uuid: string;
	user_id: string;
	emoji: string;
}) {
	applyReaction(dto);
}

// ------------------------------------------------------------------
// 房间生命周期
// ------------------------------------------------------------------

export function setIsAtBottom(v: boolean) {
	useTextRoomStore.setState({ isAtBottom: v });
}

export async function joinTextRoom(room: {
	uuid: string;
	name: string;
	password?: string;
	domain_uuid?: string;
}) {
	// 切房前先把上一个房间合并窗口里的已读游标落地，避免切走后丢失。
	flushReadReport();
	// 切房（不经过 leaveTextRoom）也必须一次性作废旧 nonce：迟到 ACK / created
	// 不得再按旧 generation 的 nonce 替换成新房间的一条消息。
	sendMachine.bumpGeneration();
	// 进 await 前记下房间与 generation：外层 join 的失败态 / loading 复位同样
	// 只能由当前房间的最新一次调用写入。
	const generation = sendMachine.generation();
	const previousRoomName = useTextRoomStore.getState().textRoomName;
	const previousRoomDomainUUID = useTextRoomStore.getState().textRoomDomainUUID;
	useTextRoomStore.setState({
		textRoom: room.uuid,
		textRoomName: room.name,
		textRoomDomainUUID:
			room.domain_uuid ?? socketStore.currentDomainUUID() ?? null,
		textRoomPassword: room.password ?? null,
		textRoomError: "",
		textRoomNeedsPassword: false,
		messages: [],
		hasMore: false,
		nextBefore: null,
		reactions: {},
		loading: true,
	});
	// 切房（不经过 leaveTextRoom）也要清掉上一房间的 typing 键，避免旧 key 残留。
	if (previousRoomName) {
		useTypingStore
			.getState()
			.clearKey(roomTypingKey(previousRoomName, previousRoomDomainUUID));
	}
	unreadStore.markRead(room.uuid);
	addListeners();
	try {
		// room:join 走 ack（不能 fire-and-forget）：服务端只在带 id 的请求上回包，
		// 密码错 / 房间满 / 被踢冷却这些拒绝在 fire-and-forget 下会被彻底吞掉。
		// 注意：socket 还没连上时不进入 ack 等待（会白等 8s 握手超时），
		// 直接给出"未连接"的明确失败态。
		const socket = socketStore.getSocket();
		if (!socket?.isConnected()) {
			if (!isStale(room.uuid, generation)) {
				useTextRoomStore.setState({
					textRoomError: "尚未连接服务器，请稍后重试",
					textRoomNeedsPassword: false,
					loading: false,
				});
			}
			return;
		}
		try {
			await socketStore.joinRoom(
				room.name,
				room.password,
				room.domain_uuid ?? socketStore.currentDomainUUID() ?? undefined,
			);
		} catch (error) {
			if (!isRoomPasswordError(error)) {
				// 非密码类失败（房间满 / 被踢）：直接呈现失败态，不再去拉历史
				if (!isStale(room.uuid, generation)) {
					const message = localizedApiMessage(error, "进入文字频道失败");
					useTextRoomStore.setState({
						textRoomError: message,
						textRoomNeedsPassword: false,
						loading: false,
					});
					toast.error(message);
				}
				return;
			}
			// 密码问题：继续走 loadInitial，由它把"需要密码"的状态和数据一起给出
		}
		await loadInitial();
	} catch (error) {
		// joinRoom / loadInitial 的意外异常也不能让旧房间写进新房间。
		if (!isStale(room.uuid, generation)) {
			useTextRoomStore.setState({
				textRoomError: localizedApiMessage(error, "进入文字频道失败"),
				textRoomNeedsPassword: false,
			});
		}
	} finally {
		// loading 只在仍是同一房间、同一 generation 时复位。
		if (!isStale(room.uuid, generation)) {
			useTextRoomStore.setState({ loading: false });
		}
	}
}

export function leaveTextRoom() {
	// 离开前落地待上报的已读游标（HTTP 上报不依赖房间连接）。
	flushReadReport();
	const { textRoomName: roomName, textRoomDomainUUID: roomDomainUUID } =
		getState();
	const socket = socketStore.getSocket();
	if (roomName && socket?.isConnected()) {
		socket.emitFireAndForget(EVENTS.ROOM_LEAVE, {
			room: roomName,
			domain_uuid: roomDomainUUID ?? undefined,
		});
	}
	removeListeners();
	if (roomName) {
		useTypingStore.getState().clearKey(roomTypingKey(roomName, roomDomainUUID));
	}
	useTextRoomStore.setState({
		textRoom: null,
		textRoomName: null,
		textRoomDomainUUID: null,
		textRoomPassword: null,
		textRoomError: "",
		textRoomNeedsPassword: false,
		messages: [],
		hasMore: false,
		nextBefore: null,
		reactions: {},
	});
	// 离开房间即作废所有在途 nonce：迟到的 ACK / created 不得再写进列表。
	sendMachine.bumpGeneration();
}

/**
 * 私密文字房密码错 / 缺失时，允许用户重新输入密码后重试。
 * 只更新密码并重新拉历史，不改房间本身。
 */
export async function retryTextRoomWithPassword(password: string) {
	const { textRoomName, textRoom, textRoomDomainUUID } = getState();
	if (!textRoom || !textRoomName) return;
	useTextRoomStore.setState({ textRoomPassword: password, textRoomError: "" });
	// 重新注册房间（服务端按新密码校验）；socket 没连上时不进入 ack 等待
	if (socketStore.getSocket()?.isConnected()) {
		try {
			await socketStore.joinRoom(
				textRoomName,
				password,
				textRoomDomainUUID ?? undefined,
			);
		} catch {
			// 密码仍然错时下面 loadInitial 会再次报错，此处不重复提示
		}
	}
	await loadInitial();
}

// ------------------------------------------------------------------
// 服务端推送写入
// ------------------------------------------------------------------

export function applyUpdated(dto: MessageDTO) {
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) => (m.uuid === dto.uuid ? dto : m)),
	}));
}

export function applyReaction(dto: {
	action: "added" | "removed";
	message_uuid: string;
	user_id: string;
	emoji: string;
}) {
	useTextRoomStore.setState((prev) => {
		const next = { ...prev.reactions };
		if (!next[dto.message_uuid]) {
			next[dto.message_uuid] = {};
		}
		const msgReactions = { ...next[dto.message_uuid] };
		const users = [...(msgReactions[dto.emoji] || [])];
		if (dto.action === "added") {
			if (!users.includes(dto.user_id)) {
				users.push(dto.user_id);
			}
		} else {
			const idx = users.indexOf(dto.user_id);
			if (idx !== -1) users.splice(idx, 1);
		}
		if (users.length > 0) {
			msgReactions[dto.emoji] = users;
		} else {
			delete msgReactions[dto.emoji];
		}
		next[dto.message_uuid] = msgReactions;
		return { reactions: next };
	});
}

/**
 * 移除本地失败消息：乐观项从未发到服务端，直接过滤掉即可。
 * 与 deleteMessage 的区别：后者软删除已落库消息并等 ACK，失败要回滚。
 */
export function removeMessage(uuid: string) {
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.filter((m) => m.uuid !== uuid),
	}));
}

// ------------------------------------------------------------------
// 模块级副作用注册（随 textRoomStore 一起加载）
// ------------------------------------------------------------------

/**
 * 文字房归属域变化时自动离开。
 *
 * 原来这段订阅挂在 chatStore 里，删门面时一并丢了——文字房会留在已经切走的
 * 域上继续收消息。现在由本模块持有，随模块加载生效。
 *
 * 循环依赖守卫：socketStore 与各 store 存在环引用，加载期 domainStore 可能
 * 尚未就绪；`currentDomainUUID` 缺失时跳过，不在这里崩。domainStore 自身只
 * 依赖 zustand + api、不反向 import stores，因此这条订阅不构成新环。
 */
useDomainStore.subscribe(() => {
	const s = useTextRoomStore.getState();
	const d = useDomainStore.getState().currentDomainUUID ?? null;
	if (s.textRoomDomainUUID && s.textRoomDomainUUID !== (d ?? undefined)) {
		leaveTextRoom();
	}
});

/**
 * 断线重连后补齐消息缺口。
 *
 * WS 不重放断线期间的事件，`message:created` 丢掉的帧只能靠时间游标补回来。
 * 挂在 `onConnected`（与 notificationStore 补拉未读同一时机）而不是进房流程里：
 * 重连时 socketStore 自己 re-join，不会再走一次 `textRoomStore.joinTextRoom`。
 *
 * 用 typeof 守卫：socketStore 的测试替身只实现被测分支，缺 onConnected 时
 * 不应让 textRoomStore 在模块加载阶段直接崩掉。
 */
if (typeof socketStore.onConnected === "function") {
	socketStore.onConnected(() => {
		void replaySinceLastMessage();
	});
}
