import { toast } from "@gospeak/components";
import { create } from "zustand";
import { listMessages, listMessagesSince } from "@/api/message";
import { EVENTS } from "@/socket/events";
import { setMessageCreatedHandler, socketStore } from "@/stores/socketStore";
import { useDomainStore } from "@/stores/domainStore";
import { useUserStore } from "@/stores/userStore";
import { unreadStore } from "@/stores/unreadStore";
import {
	type SendMachine,
	createSendMachine,
} from "@/stores/messageSendMachine";
import type { MessageDTO } from "@/types/message";
import { mergeMessages } from "@/utils/chat-merge";
import {
	isRoomPasswordError,
	localizedApiMessage,
} from "@/utils/errorMessages";

interface TextRoomState {
	textRoom: string | null;
	textRoomName: string | null;
	textRoomDomainUUID: string | null;
	/** 进入私密文字房时用户输入的密码：历史消息接口也要用它，否则会被服务端 403 */
	textRoomPassword: string | null;
	/** 文字房加载失败的原因（空串表示正常）；密码错时 UI 需要给"重新输入密码"入口 */
	textRoomError: string;
	textRoomNeedsPassword: boolean;
	messages: MessageDTO[];
	hasMore: boolean;
	nextBefore: string | null;
	isAtBottom: boolean;
	loading: boolean;
	reactions: Record<string, Record<string, string[]>>;
	setIsAtBottom: (v: boolean) => void;
	joinTextRoom: (room: {
		uuid: string;
		name: string;
		password?: string;
		domain_uuid?: string;
	}) => Promise<void>;
	leaveTextRoom: () => void;
	retryTextRoomWithPassword: (password: string) => Promise<void>;
	loadInitial: () => Promise<void>;
	loadMore: () => Promise<void>;
	/**
	 * 断线重连补齐缺口：以本地最后一条「服务端已确认」消息的 created_at 作为
	 * 排他游标拉增量，结果按 uuid 合并进当前列表（重复消息不会重复出现）。
	 */
	replaySinceLastMessage: () => Promise<void>;
	send: (
		content: string,
		opts?: { reply_to?: string; mentions?: string[] },
	) => void;
	retryMessage: (uuid: string) => void;
	applyCreated: (dto: MessageDTO) => void;
	applyUpdated: (dto: MessageDTO) => void;
	applyDeleted: (dto: Pick<MessageDTO, "uuid">) => void;
	applyReaction: (dto: {
		action: "added" | "removed";
		message_uuid: string;
		user_id: string;
		emoji: string;
	}) => void;
	deleteMessage: (messageUUID: string) => void;
	/** 未读推送入口：来自 socketEvents 的全局 message:created。 */
	applyIncoming: (dto: MessageDTO) => void;
	/** 读取某房间的未读数（透传 unreadStore，方便测试与调用点）。 */
	unreadFor: (roomUUID: string) => number | undefined;
}

export const useTextRoomStore = create<TextRoomState>(() => ({
	textRoom: null,
	textRoomName: null,
	textRoomDomainUUID: null,
	textRoomPassword: null,
	textRoomError: "",
	textRoomNeedsPassword: false,
	messages: [],
	hasMore: false,
	nextBefore: null,
	isAtBottom: true,
	loading: false,
	reactions: {},
	setIsAtBottom,
	joinTextRoom,
	leaveTextRoom,
	retryTextRoomWithPassword,
	loadInitial,
	loadMore,
	replaySinceLastMessage,
	send,
	retryMessage,
	applyCreated,
	applyUpdated,
	applyDeleted,
	applyReaction,
	deleteMessage,
	applyIncoming,
	unreadFor,
}));

// 显式标注返回类型：store 的 actions 与 getState 互相引用，
// 不标注会让 TS 在循环推导中退化成 any。
const getState = (): TextRoomState => useTextRoomStore.getState();

// ------------------------------------------------------------------
// 模块内部状态：发送状态机 + socket 监听句柄
// ------------------------------------------------------------------

/**
 * 消息发送状态机（P1-1 抽出）。
 *
 * 替代原先模块级的 `pendingNonces` Map：状态机自带 generation，
 * 切房时 bumpGeneration 一次性作废旧 nonce，迟到的 ACK / created 不会串进新房间。
 */
const sendMachine: SendMachine = createSendMachine();

// 当前房间绑定的 socket 监听解绑句柄：随 joinTextRoom / leaveTextRoom 绑定与解绑。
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
 * 进入频道 / 手动查看时清零该频道未读。
 *
 * 传入 `lastReadMessageUUID` 时顺带把「已读到哪条」推给服务端（跨端未读同步）；
 * 本地清零是乐观的，推送失败由 unreadStore 记日志、不回滚。
 */
function markRoomRead(roomUUID: string, lastReadMessageUUID?: string) {
	if (!roomUUID) return;
	unreadStore.markRead(roomUUID, lastReadMessageUUID);
}

/**
 * socketEvents 全局 message:created 的入口：按「是否属于当前房间」分流。
 *
 * 不在任何文字房，或消息属于其它频道：只累计未读，绝不塞进当前消息列表。
 */
function applyIncoming(dto: MessageDTO) {
	const current = getState().textRoom;
	if (!current || (dto.room_uuid && dto.room_uuid !== current)) {
		incrementUnread(dto);
		return;
	}
	applyCreated(dto);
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

function setIsAtBottom(v: boolean) {
	useTextRoomStore.setState({ isAtBottom: v });
}

async function joinTextRoom(room: {
	uuid: string;
	name: string;
	password?: string;
	domain_uuid?: string;
}) {
	// 切房（不经过 leaveTextRoom）也必须一次性作废旧 nonce：迟到 ACK / created
	// 不得再按旧 generation 的 nonce 替换成新房间的一条消息。
	sendMachine.bumpGeneration();
	// 进 await 前记下房间与 generation：外层 join 的失败态 / loading 复位同样
	// 只能由当前房间的最新一次调用写入。
	const generation = sendMachine.generation();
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
		loading: true,
	});
	markRoomRead(room.uuid);
	addListeners();
	try {
		// room:join 走 ack（不能 fire-and-forget）：服务端只在带 id 的请求上回包，
		// 密码错 / 房间满 / 被踢冷却这些拒绝在 fire-and-forget 下会被彻底吞掉。
		// 注意：socket 还没连上时不进入 ack 等待（会白等 8s 握手超时），
		// 直接给出"未连接"的明确失败态。
		const socket = socketStore.getSocket();
		if (!socket?.isConnected()) {
			if (
				getState().textRoom === room.uuid &&
				sendMachine.generation() === generation
			) {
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
				if (
					getState().textRoom === room.uuid &&
					sendMachine.generation() === generation
				) {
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
		if (
			getState().textRoom === room.uuid &&
			sendMachine.generation() === generation
		) {
			useTextRoomStore.setState({
				textRoomError: localizedApiMessage(error, "进入文字频道失败"),
				textRoomNeedsPassword: false,
			});
		}
	} finally {
		// loading 只在仍是同一房间、同一 generation 时复位。
		if (
			getState().textRoom === room.uuid &&
			sendMachine.generation() === generation
		) {
			useTextRoomStore.setState({ loading: false });
		}
	}
}

function leaveTextRoom() {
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
	});
	// 离开房间即作废所有在途 nonce：迟到的 ACK / created 不得再写进列表。
	sendMachine.bumpGeneration();
}

/**
 * 私密文字房密码错 / 缺失时，允许用户重新输入密码后重试。
 * 只更新密码并重新拉历史，不改房间本身。
 */
async function retryTextRoomWithPassword(password: string) {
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
// 历史加载
// ------------------------------------------------------------------

async function loadInitial() {
	const room = getState().textRoom;
	if (!room) return;
	// 进 await 前记下房间与 generation：切房会同时改 textRoom 并 bumpGeneration，
	// 两者任一变化都说明这次响应已经过期，不能写进新房间。
	const generation = sendMachine.generation();
	useTextRoomStore.setState({ loading: true });
	try {
		const result = await listMessages(
			room,
			undefined,
			100,
			getState().textRoomPassword ?? undefined,
		);
		if (
			getState().textRoom !== room ||
			sendMachine.generation() !== generation
		) {
			return;
		}
		useTextRoomStore.setState({
			messages: mergeMessages([], result.items),
			hasMore: result.has_more,
			nextBefore: result.has_more ? result.next_before : null,
			textRoomError: "",
			textRoomNeedsPassword: false,
		});
		// 历史加载出来才知道「已读到哪条」：进房那一刻 markRoomRead 只有 roomUUID，
		// 推不动服务端游标，必须在这里补推一次（跨端未读同步）。
		const newest = lastConfirmedMessage(result.items);
		if (newest) markRoomRead(room, newest.uuid);
	} catch (error) {
		// catch 分支同样要判：旧房间的失败不能写进新房间的 textRoomError，
		// 否则用户切到一个正常房间却看到上一间的报错。
		if (
			getState().textRoom !== room ||
			sendMachine.generation() !== generation
		) {
			return;
		}
		// 失败必须让用户看见：原先只有 finally，密码错/网络错都退化成"空房间"
		useTextRoomStore.setState({
			messages: [],
			hasMore: false,
			nextBefore: null,
			textRoomError: localizedApiMessage(error, "消息加载失败，请稍后重试"),
			textRoomNeedsPassword: isRoomPasswordError(error),
		});
	} finally {
		// loading 只在仍是同一房间时复位，避免旧请求提前收掉新房间的 loading。
		if (
			getState().textRoom === room &&
			sendMachine.generation() === generation
		) {
			useTextRoomStore.setState({ loading: false });
		}
	}
}

async function loadMore() {
	const state = getState();
	const room = state.textRoom;
	if (!room || !state.hasMore || state.loading) return;
	// 同 loadInitial：翻页期间切房，迟到的更早消息不能拼进新房间的列表。
	const generation = sendMachine.generation();
	useTextRoomStore.setState({ loading: true });
	try {
		const result = await listMessages(
			room,
			state.nextBefore ?? undefined,
			100,
			state.textRoomPassword ?? undefined,
		);
		if (
			getState().textRoom !== room ||
			sendMachine.generation() !== generation
		) {
			return;
		}
		useTextRoomStore.setState((prev) => {
			const merged = mergeMessages(prev.messages, result.items);
			// Buffer cap: if length > 1000 and hasMore, drop oldest 200 to stay at ~800
			const capped =
				merged.length > 1000 && result.has_more ? merged.slice(200) : merged;
			return {
				messages: capped,
				hasMore: result.has_more,
				nextBefore: result.has_more ? result.next_before : null,
				textRoomError: "",
			};
		});
	} catch (error) {
		if (
			getState().textRoom !== room ||
			sendMachine.generation() !== generation
		) {
			return;
		}
		useTextRoomStore.setState({
			textRoomError: localizedApiMessage(error, "加载更早的消息失败"),
			textRoomNeedsPassword: isRoomPasswordError(error),
		});
	} finally {
		if (
			getState().textRoom === room &&
			sendMachine.generation() === generation
		) {
			useTextRoomStore.setState({ loading: false });
		}
	}
}

// ------------------------------------------------------------------
// 断线补拉（时间游标增量）
// ------------------------------------------------------------------

/**
 * 本地消息里「服务端已确认」的最后一条的时间戳。
 *
 * 乐观消息（pending / failed）的 uuid 是客户端 nonce、created_at 是本地时钟，
 * 拿它当游标会漏掉断线期间服务端真实落库的消息，所以必须跳过。
 */
function lastConfirmedMessage(messages: MessageDTO[]): MessageDTO | null {
	let last: MessageDTO | null = null;
	for (const m of messages) {
		if (m._status) continue;
		if (!m.created_at) continue;
		if (last === null || m.created_at > last.created_at) last = m;
	}
	return last;
}

/** 服务端「参数非法」业务码（internal/pkg/errors.go 的 INVALID_PARAMS = 2001）。 */
const INVALID_PARAMS_CODE = 2001;

/**
 * 判断错误是否为服务端 INVALID_PARAMS。
 *
 * 补拉路径上它几乎只有一个来源：服务端拒绝了**未来的 since**（本地时钟快于
 * 服务端时，`created_at > since` 永远拉不到东西，服务端会直接判参数错误）。
 */
function isInvalidParamsError(error: unknown): boolean {
	const code = (error as { response?: { data?: { code?: unknown } } })?.response
		?.data?.code;
	return code === INVALID_PARAMS_CODE;
}

/** 时钟漂移时把 since 退化到「本地时间 - 5 分钟」，避开服务端的未来时间判定。 */
const REPLAY_CLOCK_SKEW_FALLBACK_MS = 5 * 60 * 1000;

/**
 * 断线重连后补齐消息缺口。
 *
 * `since` 用本地最后一条已确认消息的 `created_at`（服务端是**排他**语义，
 * 不会把这条本身重复返回）；结果走 `mergeMessages` 按 **uuid 或 client_nonce**
 * 双键去重合并——断线前已收到、只是 ACK 丢了的消息不会出现两份；本地因发送
 * 失败留下的乐观项（uuid = 本地 nonce）也会被同 client_nonce 的服务端消息替换，
 * 不会出现「乐观项 + 服务端项」并存的重复气泡（R3-3）。
 *
 * 无消息（空房间 / 历史还没加载出来）时直接返回：没有游标就没有增量，
 * 首次加载由 `loadInitial` 负责，不能在这里用空 since 去拉全量。
 *
 * **已知上限（时钟漂移）**：若本地时钟明显快于服务端，`since` 会落在未来，
 * 服务端判 INVALID_PARAMS 导致补拉持续失败。这里做**一次**退化重试：把 since
 * 改成「本地时间 - 5 分钟」，避开未来判定；仍失败则保持现状并 warn。仅重试一次
 * 是刻意的——无限重试会在时钟持续错误时形成请求风暴。若时钟长期不准，补拉会
 * 一直失败直到用户修正系统时间，这是本实现接受的边界。
 */
async function replaySinceLastMessage() {
	const state = getState();
	const room = state.textRoom;
	if (!room) return;
	const since = lastConfirmedMessage(state.messages)?.created_at;
	if (!since) return;

	// 房间切换 / 重连抖动期间旧响应可能迟到：用房间号 + 状态机代次双重校验，
	// 迟到的增量绝不能串进当前房间列表（Review Focus 1）。
	const generation = sendMachine.generation();
	try {
		const result = await listMessagesSince(
			room,
			since,
			200,
			state.textRoomPassword ?? undefined,
		);
		const latest = getState();
		if (latest.textRoom !== room) return;
		if (sendMachine.generation() !== generation) return;
		if (!result?.items?.length) return;
		useTextRoomStore.setState((prev) => ({
			messages: mergeMessages(prev.messages, result.items),
		}));
	} catch (error) {
		if (!isInvalidParamsError(error)) {
			// 补拉是自愈路径：网络类失败保留现有列表，等下一次重连再试，不打扰用户
			console.warn("[TextRoom] 增量补拉失败，等下次重连重试:", error);
			return;
		}
		// 疑似本地时钟快于服务端（since 落在未来）：退化为「本地时间 - 5 分钟」重试一次。
		const fallbackSince = new Date(
			Date.now() - REPLAY_CLOCK_SKEW_FALLBACK_MS,
		).toISOString();
		console.warn(
			"[TextRoom] 增量补拉被服务端判为非法 since（疑似本地时钟漂移），退化为",
			fallbackSince,
			"重试一次:",
			error,
		);
		try {
			const result = await listMessagesSince(
				room,
				fallbackSince,
				200,
				state.textRoomPassword ?? undefined,
			);
			const latest = getState();
			if (latest.textRoom !== room) return;
			if (sendMachine.generation() !== generation) return;
			if (!result?.items?.length) return;
			useTextRoomStore.setState((prev) => ({
				messages: mergeMessages(prev.messages, result.items),
			}));
		} catch (retryError) {
			console.warn(
				"[TextRoom] 退化 since 重试仍失败，补拉将持续失败直到本地时钟修正:",
				retryError,
			);
		}
	}
}

// ------------------------------------------------------------------
// 发送
// ------------------------------------------------------------------

function send(
	content: string,
	opts?: { reply_to?: string; mentions?: string[] },
) {
	const state = getState();
	const room = state.textRoom;
	const roomName = state.textRoomName;
	if (!room || !roomName) return;

	const client_nonce = crypto.randomUUID();
	const me = useUserStore.getState().user;

	// Optimistic insert：带上自己的作者信息，否则 pending 期间会渲染成 "?" 头像/名字
	const pending: MessageDTO = {
		uuid: client_nonce,
		room_uuid: room,
		author_id: me?.name ?? "",
		author_uuid: me?.uuid ?? "",
		author_name: me?.display_name || me?.name || "",
		author_avatar: me?.avatar || "",
		content,
		reply_to: opts?.reply_to,
		mentions: opts?.mentions,
		deleted: false,
		created_at: new Date().toISOString(),
		client_nonce,
		_status: "pending",
	};

	sendMachine.track(client_nonce);
	useTextRoomStore.setState((prev) => ({
		messages: mergeMessages(prev.messages, [pending]),
	}));

	// 发不出去要当场说清楚，不能让占位消息永远停在"发送中"
	const socket = socketStore.getSocket();
	if (!socket?.isConnected()) {
		markMessageFailed(client_nonce, "未连接到服务器");
		return;
	}

	void socket
		.emitAck(EVENTS.MESSAGE_SEND, {
			room: roomName,
			domain_uuid: getState().textRoomDomainUUID ?? undefined,
			content,
			reply_to: opts?.reply_to ?? "",
			mentions: opts?.mentions ?? [],
			client_nonce,
		})
		.then(() => {
			// ACK 成功不代表落库广播已完成；保持 pending/sent 直到 message:created 按 nonce 幂等替换。
			// 服务端错误走 reject（ACK error 通道），由 catch 统一标记失败。
			sendMachine.settle(client_nonce);
		})
		.catch((err: unknown) => {
			markMessageFailed(
				client_nonce,
				localizedApiMessage(err, "消息发送失败，请检查网络"),
			);
		});
}

/**
 * 标记发送失败并**保留**该条消息。
 * 旧行为是 15s 后静默删掉，用户以为发出去了——现在改成失败态留存，由用户决定重试或删除。
 */
function markMessageFailed(client_nonce: string, error: string) {
	sendMachine.fail(client_nonce);
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) =>
			m.client_nonce === client_nonce
				? { ...m, _status: "failed", _error: error }
				: m,
		),
	}));
}

/**
 * 重试一条失败的乐观消息：复用原 nonce。
 *
 * 幂等由**两端共同**保证，缺一不可：
 *   - 服务端：Send 按 (room_uuid, client_nonce) 查重，命中则返回已落库的那条
 *     而不新插（Review Focus 2），所以重试不会真的产生第二条。
 *   - 前端：mergeMessages 按 uuid + client_nonce 双键去重，把本地乐观项替换成
 *     服务端返回的那条，列表不会出现「乐观项 + 服务端项」两份。
 *
 * 注意空 nonce 不被服务端查重（存量数据 client_nonce 默认空串，查重会误命中），
 * 所以这条路径**必须**带上 nonce 才能真正幂等——这里复用原消息的 client_nonce。
 */
function retryMessage(uuid: string) {
	const state = getState();
	const msg = state.messages.find((m) => m.uuid === uuid);
	if (msg?._status !== "failed") return;
	const socket = socketStore.getSocket();
	const nonce = msg.client_nonce ?? uuid;
	if (!socket?.isConnected()) {
		markMessageFailed(nonce, "未连接到服务器");
		return;
	}
	sendMachine.track(nonce);
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) =>
			m.uuid === uuid ? { ...m, _status: "pending", _error: undefined } : m,
		),
	}));
	void socket
		.emitAck(EVENTS.MESSAGE_SEND, {
			room: state.textRoomName,
			domain_uuid: state.textRoomDomainUUID ?? undefined,
			content: msg.content,
			reply_to: msg.reply_to ?? "",
			mentions: msg.mentions ?? [],
			client_nonce: nonce,
		})
		.then(() => {
			// 服务端错误走 reject（ACK error 通道），由 catch 统一标记失败。
			sendMachine.settle(nonce);
		})
		.catch((err: unknown) =>
			markMessageFailed(
				nonce,
				localizedApiMessage(err, "消息发送失败，请检查网络"),
			),
		);
}

// ------------------------------------------------------------------
// 服务端推送写入
// ------------------------------------------------------------------

function applyCreated(dto: MessageDTO) {
	useTextRoomStore.setState((prev) => {
		// 切频道过程中的迟到广播不能串进新频道的消息列表
		if (dto.room_uuid && prev.textRoom && dto.room_uuid !== prev.textRoom) {
			return prev;
		}
		// If this message matches a pending nonce, replace the pending entry
		if (dto.client_nonce && sendMachine.has(dto.client_nonce)) {
			// 只处理这一条 nonce，不能顺手作废其它仍在途的消息（clearAll 会）。
			// 先 settle 标记已确认，再 forget 回收记录：消息已经幂等落进列表，
			// 该 nonce 不会再用到，及时释放可避免长会话下 Map 无界增长。
			//
			// forget 不破坏幂等的理由：forget 后重复的 created 事件不再进本分支，
			// 而是落到下面的 mergeMessages(prev.messages, [dto])——它按 uuid 做
			// Map 覆盖去重，同一条消息（同 uuid）只会保留一份，不会重复插入。
			sendMachine.settle(dto.client_nonce);
			sendMachine.forget(dto.client_nonce);
			return {
				messages: prev.messages
					.filter((m) => m.client_nonce !== dto.client_nonce)
					.concat(dto)
					.sort((a, b) => a.created_at.localeCompare(b.created_at)),
			};
		}
		// Otherwise it's a brand-new message from someone else
		return { messages: mergeMessages(prev.messages, [dto]) };
	});
}

function applyUpdated(dto: MessageDTO) {
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) => (m.uuid === dto.uuid ? dto : m)),
	}));
}

function applyDeleted(dto: Pick<MessageDTO, "uuid">) {
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) =>
			m.uuid === dto.uuid ? { ...m, deleted: true } : m,
		),
	}));
}

function applyReaction(dto: {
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

function restoreDeleted(messageUUID: string) {
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) =>
			m.uuid === messageUUID ? { ...m, deleted: false } : m,
		),
	}));
}

function deleteMessage(messageUUID: string) {
	const roomName = getState().textRoomName;
	if (!roomName) return;
	const socket = socketStore.getSocket();
	if (!socket?.isConnected()) return;
	// 乐观置删后必须等 ACK：服务端拒绝时回滚，否则服务端仍有该消息而本地永久显示已删除
	const wasDeleted = getState().messages.some(
		(m) => m.uuid === messageUUID && m.deleted,
	);
	applyDeleted({ uuid: messageUUID });
	void socket
		.emitAck(EVENTS.MESSAGE_DELETE, {
			room: roomName,
			domain_uuid: getState().textRoomDomainUUID ?? undefined,
			message_uuid: messageUUID,
		})
		.catch((err: unknown) => {
			if (!wasDeleted) restoreDeleted(messageUUID);
			toast.error(localizedApiMessage(err));
		});
}

function unreadFor(roomUUID: string): number | undefined {
	return unreadStore.unreadByRoom()[roomUUID];
}

// 模块级副作用：文字房 message:created 推送入口注册在这里（随 textRoomStore 一起加载），
// 不留在 chatStore，避免删门面时把副作用一起删掉。
setMessageCreatedHandler(applyIncoming);

/**
 * 模块级副作用：文字房归属域变化时自动离开。
 *
 * 原来这段订阅挂在 chatStore 里，删门面时一并丢了——文字房会留在已经切走的
 * 域上继续收消息。现在由 textRoomStore 自己持有，随模块加载生效。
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
 * 模块级副作用：断线重连后补齐消息缺口。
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

/**
 * 文字房模块门面。
 *
 * 与 `useTextRoomStore` 双形态并存：组件内用 hook + selector 订阅，
 * 非组件代码用门面调用，签名与迁移前 chatStore 保持一致。
 * `sendMachine` 只作为只读诊断出口暴露（不导出内部 Map），供测试断言其存在。
 */
export const textRoomStore = {
	textRoom: () => getState().textRoom,
	textRoomName: () => getState().textRoomName,
	textRoomDomainUUID: () => getState().textRoomDomainUUID,
	messages: () => getState().messages,
	hasMore: () => getState().hasMore,
	nextBefore: () => getState().nextBefore,
	isAtBottom: () => getState().isAtBottom,
	setIsAtBottom,
	loading: () => getState().loading,
	reactions: () => getState().reactions,
	joinTextRoom,
	leaveTextRoom,
	retryTextRoomWithPassword,
	loadInitial,
	loadMore,
	replaySinceLastMessage,
	send,
	retryMessage,
	applyCreated,
	applyUpdated,
	applyDeleted,
	applyReaction,
	deleteMessage,
	/** 未读相关：转发 unreadStore（单一事实源）。 */
	markRoomRead,
	unreadByRoom: () => unreadStore.unreadByRoom(),
	/**
	 * 发送状态机的**只读**诊断出口。
	 *
	 * 不整体暴露 sendMachine：外部若能直接调 clearAll()/bumpGeneration()，
	 * 就能绕过「切房由 leaveTextRoom 统一作废」的纪律，造成 nonce 生命周期错乱。
	 * 需要观测时只读 generation / has，写操作一律走本模块内部。
	 */
	sendGeneration: () => sendMachine.generation(),
	sendHasNonce: (nonce: string) => sendMachine.has(nonce),
};
