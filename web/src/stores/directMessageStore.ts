import { toast } from "@gospeak/components";
import { create } from "zustand";
import {
	type ConversationDTO,
	getConversationMessages,
	listConversations,
	markConversationRead,
	type PrivateMessageDTO,
	sendDirectMessage,
} from "@gospeak/api-client/conversation";
import { EVENTS } from "@gospeak/realtime/events";
import { setPrivateNewHandler, socketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import {
	type SendMachine,
	createSendMachine,
} from "@/stores/messageSendMachine";
import {
	mergePrivateMessages,
	remapConversationList,
	remapPrivateMessages,
	remapRecordKey,
} from "@/utils/chat-merge";
import { localizedApiMessage } from "@gospeak/api-client";
import {
	chatCache,
	type CachedConversation,
	type CachedMessage,
} from "@/utils/idb-cache";

/** 私聊消息视图 DTO：服务端字段 + 本地发送状态。 */
export type PrivateMessageView = PrivateMessageDTO & {
	_status?: "pending" | "failed";
	_error?: string;
};

interface DirectMessageState {
	conversations: ConversationDTO[];
	activeConversationID: string | null;
	pmMessages: Record<string, PrivateMessageView[]>;
	pmHasMore: Record<string, boolean>;
	pmNextCursor: Record<string, string | null>;
	loadingList: boolean;
	loadingMessages: Record<string, boolean>;
	loadConversations: () => Promise<void>;
	selectConversation: (convID: string) => Promise<void>;
	/** 取消当前会话选中（移动端从会话返回列表）；会话列表与消息缓存保留。 */
	closeConversation: () => void;
	loadMoreMessages: (convID: string) => Promise<void>;
	sendDirect: (convID: string, content: string) => void;
	retryDirect: (convID: string, uuid: string) => void;
	dismissFailed: (convID: string, uuid: string) => void;
	startConversation: (
		identity: string,
		displayName?: string,
		avatar?: string,
	) => Promise<string>;
	markRead: (convID: string) => Promise<void>;
	handlePrivateNew: (dto: PrivateMessageDTO) => void;
}

// actions 都是模块级函数（内部走 useDirectMessageStore.setState），
// 这里只做挂载，不需要 zustand 的 set 参数。
export const useDirectMessageStore = create<DirectMessageState>(() => ({
	conversations: [],
	activeConversationID: null,
	pmMessages: {},
	pmHasMore: {},
	pmNextCursor: {},
	loadingList: false,
	loadingMessages: {},
	loadConversations,
	selectConversation,
	closeConversation,
	loadMoreMessages,
	sendDirect,
	retryDirect,
	dismissFailed,
	startConversation,
	markRead,
	handlePrivateNew,
}));

/** 全部私聊会话的未读合计（导航角标用）。 */
export function selectTotalUnread(state: DirectMessageState): number {
	return state.conversations.reduce(
		(sum, conv) => sum + (conv.unread_count || 0),
		0,
	);
}

// 显式标注返回类型：store 的 actions 与 getState 互相引用，
// 不标注会让 TS 在循环推导中退化成 any。
const getState = (): DirectMessageState => useDirectMessageStore.getState();

/**
 * 私聊乐观消息的发送状态机（替代原先模块级 `pmPendingNonces` Map）。
 *
 * 用 messageSendMachine 而不是裸 Map，理由与 textRoomStore 一致：
 *  - 状态机自带 generation，切会话时可 bumpGeneration 一次性作废在途 nonce，
 *    迟到的 ACK / created 不会串进新会话；
 *  - nonce 在幂等替换后可以 forget 回收，避免长会话下 Map 无界增长
 *    （裸 Map 只能靠 15s 定时器兜底，且 sent 记录永不释放）。
 */
const sendMachine: SendMachine = createSendMachine();

// ------------------------------------------------------------------
// 私有辅助
// ------------------------------------------------------------------

function tempConversationID(identity: string) {
	return `pm_${identity}`;
}

function isLocalConversationID(id: string): boolean {
	return id.startsWith("pm_");
}

function replaceConversationID(from: string, to: string) {
	if (!from || !to || from === to) return;
	useDirectMessageStore.setState((prev) => ({
		conversations: remapConversationList(prev.conversations, from, to),
		pmMessages: remapPrivateMessages(prev.pmMessages, from, to),
		pmHasMore: remapRecordKey(prev.pmHasMore, from, to),
		pmNextCursor: remapRecordKey(prev.pmNextCursor, from, to),
		loadingMessages: remapRecordKey(prev.loadingMessages, from, to),
		activeConversationID:
			prev.activeConversationID === from ? to : prev.activeConversationID,
	}));
	void chatCache.renameConversation(from, to).catch((error: unknown) => {
		// 内存已切到真实会话 ID，回滚才会让 UI 指回临时 ID；缓存只是预热层，
		// 下次 loadConversations 的网络结果会整体覆盖。这里只记录失败，避免静默。
		console.warn("[directMessage] rename cached conversation failed", {
			from,
			to,
			error,
		});
	});
}

function resolvePrivateConversationID(dto: PrivateMessageDTO) {
	const realID = dto.conversation_id;
	if (!realID) return null;
	const me = useUserStore.getState().user?.name ?? "";
	const other = me === dto.author_id ? dto.target_identity : dto.author_id;
	if (other) {
		const tempID = tempConversationID(other);
		if (
			tempID !== realID &&
			getState().conversations.some((c) => c.conversation_id === tempID)
		) {
			replaceConversationID(tempID, realID);
		}
	}
	return realID;
}

function upsertPrivateConversation(dto: PrivateMessageDTO) {
	const convID = dto.conversation_id;
	if (!convID) return;
	useDirectMessageStore.setState((prev) => {
		const me = useUserStore.getState().user?.name ?? "";
		const other = me === dto.author_id ? dto.target_identity : dto.author_id;
		const existing = prev.conversations.find(
			(c) => c.conversation_id === convID,
		);
		const base = existing || {
			conversation_id: convID,
			other_identity: other || "",
			other_display_name: other || "",
			other_avatar: "",
			last_content: "",
			last_sender_identity: "",
			last_message_at: 0,
			unread_count: 0,
		};
		const next = {
			...base,
			other_identity: other || base.other_identity,
			other_display_name: other || base.other_display_name,
			last_content: dto.content,
			last_sender_identity: dto.author_id,
			last_message_at: new Date(dto.created_at).getTime(),
			unread_count:
				prev.activeConversationID === convID || me === dto.author_id
					? 0
					: (existing?.unread_count || 0) + 1,
		};
		return {
			conversations: existing
				? prev.conversations.map((c) =>
						c.conversation_id === convID ? next : c,
					)
				: [next, ...prev.conversations],
		};
	});
}

function appendPrivateMessage(convID: string, dto: PrivateMessageDTO) {
	useDirectMessageStore.setState((prev) => {
		const existing = prev.pmMessages[convID] || [];
		if (dto.client_nonce && sendMachine.has(dto.client_nonce)) {
			// 与 textRoomStore.applyCreated 同构：先 settle 标记已确认，再 forget 回收。
			// forget 不破坏幂等——重复的 created 不再进本分支，落到下面的
			// mergePrivateMessages，它按 uuid + client_nonce 双键去重，不会重复插入。
			sendMachine.settle(dto.client_nonce);
			sendMachine.forget(dto.client_nonce);
			const filtered = existing.filter(
				(m) => m.client_nonce !== dto.client_nonce,
			);
			return {
				pmMessages: {
					...prev.pmMessages,
					[convID]: mergePrivateMessages(filtered, [dto]),
				},
			};
		}
		if (existing.some((m) => m.uuid === dto.uuid)) return prev;
		return {
			pmMessages: {
				...prev.pmMessages,
				[convID]: mergePrivateMessages(existing, [dto]),
			},
		};
	});
}

function acceptPrivateMessage(dto: PrivateMessageDTO) {
	const convID = resolvePrivateConversationID(dto);
	if (!convID) {
		scheduleConversationsRefresh();
		return;
	}
	appendPrivateMessage(convID, dto);
	upsertPrivateConversation(dto);
	queuePrivateMessageCache(convID, dto);
	const me = useUserStore.getState().user?.name ?? "";
	// 自己发出的消息：乐观会话已由 upsertPrivateConversation 落地，未读数本来就是 0。
	// 服务端异步落库此时可能还没写入 conversation_participants，刷新列表会把刚建的
	// 会话从列表冲掉，mark-read 也会 404 并弹出误导性的「资源不存在」。
	if (dto.author_id && dto.author_id === me) return;
	// 本地 upsert 已经把最后一条消息与未读 +1 写进内存；列表/已读仍向服务端对齐，
	// 但按时间窗合并，避免活跃会话里每条消息都打一次列表刷新 + 一次已读上报。
	scheduleConversationsRefresh();
	if (getState().activeConversationID === convID) {
		scheduleMarkRead(convID);
	}
}

function handlePrivateNew(dto: PrivateMessageDTO) {
	acceptPrivateMessage(dto);
}

/**
 * 实时私聊消息的 IndexedDB 缓存写入（与列表刷新同理按时间窗合并）：
 * 原先只有 selectConversation 拉历史时才写消息缓存，实时收到的消息只进内存，
 * 冷启动首屏会缺最近几条。按 500ms 窗口批量 append，窗口内同一会话只开一次事务。
 */
const PRIVATE_CACHE_FLUSH_DELAY_MS = 500;
let privateCacheFlushTimer: ReturnType<typeof setTimeout> | null = null;
let privateCacheWriteQueue: Record<string, CachedMessage[]> = {};

function toCachedPrivateMessage(
	convID: string,
	dto: PrivateMessageDTO,
): CachedMessage | null {
	if (!dto.uuid || !dto.created_at) return null;
	const ts = new Date(dto.created_at).getTime();
	return {
		id: dto.uuid,
		conversation_id: convID,
		content: dto.content ?? "",
		sender_identity: dto.author_id ?? "",
		sender_display: dto.author_name ?? "",
		sender_role: "",
		timestamp: Number.isFinite(ts) ? ts : Date.now(),
		reply_to: dto.reply_to || "",
		target_identity: dto.target_identity || "",
	};
}

function flushPrivateMessageCache() {
	if (privateCacheFlushTimer !== null) {
		clearTimeout(privateCacheFlushTimer);
		privateCacheFlushTimer = null;
	}
	for (const [convID, msgs] of Object.entries(privateCacheWriteQueue)) {
		if (msgs.length === 0) continue;
		void chatCache.appendMessages(convID, msgs).catch((error: unknown) => {
			console.warn("[directMessage] append cached private messages failed", {
				convID,
				error,
			});
		});
	}
	privateCacheWriteQueue = {};
}

function queuePrivateMessageCache(convID: string, dto: PrivateMessageDTO) {
	const cached = toCachedPrivateMessage(convID, dto);
	if (!cached) return;
	const list = privateCacheWriteQueue[convID] ?? [];
	list.push(cached);
	privateCacheWriteQueue[convID] = list;
	if (privateCacheFlushTimer !== null) return;
	privateCacheFlushTimer = setTimeout(
		flushPrivateMessageCache,
		PRIVATE_CACHE_FLUSH_DELAY_MS,
	);
}

// 会话列表的请求序号：私聊消息到达会触发多次 loadConversations，
// 只有最后一次发出的请求才能写列表、复位 loadingList，否则先返回的旧响应
// 会覆盖新列表并提前收掉 loading。
let conversationsRequestSeq = 0;

/** 私聊到达后的列表刷新合并窗口：窗口内的多条消息只触发一次网络刷新 + 一次缓存写入。 */
const CONVERSATIONS_REFRESH_DELAY_MS = 400;
let conversationsRefreshTimer: ReturnType<typeof setTimeout> | null = null;

function cancelScheduledConversationsRefresh() {
	if (conversationsRefreshTimer !== null) {
		clearTimeout(conversationsRefreshTimer);
		conversationsRefreshTimer = null;
	}
}

function scheduleConversationsRefresh() {
	if (conversationsRefreshTimer !== null) return;
	conversationsRefreshTimer = setTimeout(() => {
		conversationsRefreshTimer = null;
		void loadConversations();
	}, CONVERSATIONS_REFRESH_DELAY_MS);
}

/**
 * 活跃会话收到消息后的已读上报合并：窗口内只报一次；切会话/关闭会话时立刻 flush，
 * 避免用户刚看完就离开导致已读丢失。本地未读已由 upsertPrivateConversation 归零，
 * 这里只负责把已读进度同步给服务端。
 */
const MARK_READ_DELAY_MS = 400;
let pendingMarkReadConvID: string | null = null;
let markReadTimer: ReturnType<typeof setTimeout> | null = null;

function flushPendingMarkRead() {
	if (markReadTimer !== null) {
		clearTimeout(markReadTimer);
		markReadTimer = null;
	}
	const convID = pendingMarkReadConvID;
	pendingMarkReadConvID = null;
	if (convID) void markRead(convID);
}

function scheduleMarkRead(convID: string) {
	pendingMarkReadConvID = convID;
	if (markReadTimer !== null) clearTimeout(markReadTimer);
	markReadTimer = setTimeout(() => {
		markReadTimer = null;
		const id = pendingMarkReadConvID;
		pendingMarkReadConvID = null;
		if (id) void markRead(id);
	}, MARK_READ_DELAY_MS);
}

async function loadConversations() {
	cancelScheduledConversationsRefresh();
	const seq = ++conversationsRequestSeq;
	useDirectMessageStore.setState({ loadingList: true });
	try {
		let cached: CachedConversation[] = [];
		try {
			cached = await chatCache.getConversations();
		} catch (error) {
			// 缓存只是首屏预热：读失败不能连带跳过下面的网络刷新，
			// 否则 IndexedDB 被禁用时私聊列表永远停在旧数据。
			console.warn("[directMessage] read cached conversations failed", error);
		}
		if (seq !== conversationsRequestSeq) return;
		// 缓存只做冷启动首屏预热：内存里已有列表（实时 upsert 的会话/未读更鲜）时，
		// 不拿旧缓存覆盖，避免收消息瞬间未读角标回跳与无谓的重渲染。
		if (cached.length > 0 && getState().conversations.length === 0) {
			useDirectMessageStore.setState({
				conversations: cached.map((c) => ({
					conversation_id: c.conversation_id,
					other_identity: c.other_identity,
					other_display_name: c.other_display_name,
					other_avatar: c.other_avatar,
					last_content: c.last_content,
					last_sender_identity: c.last_sender_identity,
					last_message_at: c.last_message_at,
					unread_count: c.unread_count,
				})),
			});
		}
		const list = await listConversations();
		if (seq !== conversationsRequestSeq) return;
		useDirectMessageStore.setState({ conversations: list });
		void chatCache
			.setConversations(list.map((c) => ({ ...c, cached_at: Date.now() })))
			.catch(() => {});
	} catch {
		// 调用方清一色是 `void loadConversations()`，这里必须自己吞掉失败：
		// 列表接口抖动只应保留上一次的列表，不能让 Promise 变成未处理拒绝。
	} finally {
		if (seq === conversationsRequestSeq) {
			useDirectMessageStore.setState({ loadingList: false });
		}
	}
}

/** 取消当前会话选中（仅清 activeConversationID，不动会话列表/消息/未读数）。 */
function closeConversation() {
	flushPendingMarkRead();
	flushPrivateMessageCache();
	useDirectMessageStore.setState({ activeConversationID: null });
}

async function selectConversation(convID: string) {
	// 离开当前会话前先把合并窗口里的已读上报落地，避免切走后丢失；
	// 同时把待写消息缓存落地，下面读缓存时能直接看到最新消息。
	flushPendingMarkRead();
	flushPrivateMessageCache();
	// 切会话即作废上一会话的在途 nonce：迟到的 ACK / created 不得串进新会话。
	// （乐观消息本身留在各自会话的 pmMessages 里，不会因为 bump 丢失。）
	sendMachine.bumpGeneration();
	useDirectMessageStore.setState((prev) => ({
		activeConversationID: convID,
		loadingMessages: { ...prev.loadingMessages, [convID]: true },
	}));
	try {
		const cached = await chatCache.getMessages(convID);
		if (cached.length > 0) {
			useDirectMessageStore.setState((prev) => ({
				pmMessages: {
					...prev.pmMessages,
					[convID]: cached.map((c) => ({
						uuid: c.id,
						author_id: c.sender_identity,
						content: c.content,
						created_at: new Date(c.timestamp).toISOString(),
						deleted: false,
						reply_to: c.reply_to || undefined,
						conversation_id: convID,
					})),
				},
			}));
		}
		// 本地占位会话尚未落库，服务端查不到记录：拉取历史会 404 并被全局
		// 拦截器提示「资源不存在」。等第一条消息落库后再走服务端历史。
		if (isLocalConversationID(convID)) return;

		const result = await getConversationMessages(convID);
		let skipped = false;
		useDirectMessageStore.setState((prev) => {
			// 历史回包可能来自旧会话，或在异步落库窗口内漏掉刚收到的 private:new。
			// 切会话必须先停写；同一会话则与本地消息按 uuid/nonce 合并，不能整体替换。
			if (
				getState().activeConversationID !== convID ||
				result.messages.some(
					(m) => m.conversation_id && m.conversation_id !== convID,
				)
			) {
				skipped = true;
				return prev;
			}
			return {
				pmMessages: {
					...prev.pmMessages,
					[convID]: mergePrivateMessages(
						prev.pmMessages[convID] ?? [],
						result.messages,
					),
				},
				pmHasMore: { ...prev.pmHasMore, [convID]: !!result.next_cursor },
				pmNextCursor: {
					...prev.pmNextCursor,
					[convID]: result.next_cursor || null,
				},
			};
		});
		if (skipped) return;
		void chatCache.appendMessages(
			convID,
			result.messages.map((m) => ({
				id: m.uuid,
				conversation_id: convID,
				content: m.content,
				sender_identity: m.author_id,
				sender_display: "",
				sender_role: "",
				timestamp: new Date(m.created_at).getTime(),
				reply_to: m.reply_to || "",
				target_identity: m.target_identity || "",
			})),
		);
		void markRead(convID);
	} finally {
		useDirectMessageStore.setState((prev) => ({
			loadingMessages: { ...prev.loadingMessages, [convID]: false },
		}));
	}
}

/** 单个私聊会话在内存中的消息上限；磁盘 chatCache 同样只保留 200 条。 */
const MAX_PM_MESSAGES_PER_CONVERSATION = 500;

async function loadMoreMessages(convID: string) {
	const state = getState();
	if (!state.pmHasMore[convID] || state.loadingMessages[convID]) return;
	useDirectMessageStore.setState((prev) => ({
		loadingMessages: { ...prev.loadingMessages, [convID]: true },
	}));
	try {
		const cursor = getState().pmNextCursor[convID];
		const result = await getConversationMessages(convID, cursor || undefined);
		useDirectMessageStore.setState((prev) => {
			const existing = prev.pmMessages[convID] || [];
			const merged = mergePrivateMessages(existing, result.messages);
			// mergePrivateMessages 按 created_at 升序返回；截断最旧部分，避免长会话无限增长。
			const limited =
				merged.length > MAX_PM_MESSAGES_PER_CONVERSATION
					? merged.slice(-MAX_PM_MESSAGES_PER_CONVERSATION)
					: merged;
			return {
				pmMessages: { ...prev.pmMessages, [convID]: limited },
				pmHasMore: { ...prev.pmHasMore, [convID]: !!result.next_cursor },
				pmNextCursor: {
					...prev.pmNextCursor,
					[convID]: result.next_cursor || null,
				},
			};
		});
	} finally {
		useDirectMessageStore.setState((prev) => ({
			loadingMessages: { ...prev.loadingMessages, [convID]: false },
		}));
	}
}

function markDirectFailed(convID: string, nonce: string, error: string) {
	sendMachine.fail(nonce);
	useDirectMessageStore.setState((prev) => ({
		pmMessages: {
			...prev.pmMessages,
			[convID]: (prev.pmMessages[convID] ?? []).map((m) =>
				m.client_nonce === nonce &&
				(m.uuid === nonce || m._status === "pending" || m._status === "failed")
					? { ...m, _status: "failed" as const, _error: error }
					: m,
			),
		},
	}));
}

/** 用户主动删除失败消息；发送失败本身不再触发超时静默删除。 */
function dismissFailed(convID: string, uuid: string) {
	sendMachine.forget(uuid);
	useDirectMessageStore.setState((prev) => ({
		pmMessages: {
			...prev.pmMessages,
			[convID]: (prev.pmMessages[convID] ?? []).filter((m) => m.uuid !== uuid),
		},
	}));
}

function dispatchDirect(
	convID: string,
	targetIdentity: string,
	content: string,
	clientNonce: string,
) {
	const socket = socketStore.getSocket();
	if (!socket?.isConnected()) {
		// WS 离线时走 HTTP 兜底：失败也保留消息并标记失败态，由用户重试/删除。
		void sendDirectMessage({
			target_identity: targetIdentity,
			content,
			client_nonce: clientNonce,
		})
			.then((dto) => acceptPrivateMessage(dto))
			.catch((err: unknown) => {
				const message = localizedApiMessage(err, "消息发送失败，请检查网络");
				markDirectFailed(convID, clientNonce, message);
				toast.error(message);
			});
		return;
	}
	void socket
		.emitAck(EVENTS.PRIVATE_SEND, {
			target_identity: targetIdentity,
			content,
			client_nonce: clientNonce,
		})
		.then((resp) => {
			if (!resp.conversation_id) {
				markDirectFailed(convID, clientNonce, "消息发送失败，请稍后重试");
				return;
			}
			sendMachine.settle(clientNonce);
			acceptPrivateMessage(resp);
		})
		.catch(() => {
			markDirectFailed(convID, clientNonce, "消息发送失败，请检查网络");
		});
}

function sendDirect(convID: string, content: string) {
	if (!content.trim()) return;
	const conv = getState().conversations.find(
		(c) => c.conversation_id === convID,
	);
	if (!conv) return;
	const targetIdentity = conv.other_identity;
	const clientNonce = crypto.randomUUID();

	const me = useUserStore.getState().user;
	const pending: PrivateMessageView = {
		uuid: clientNonce,
		author_id: me?.name ?? "",
		author_name: me?.display_name || me?.name || "",
		author_avatar: me?.avatar || "",
		content,
		deleted: false,
		created_at: new Date().toISOString(),
		conversation_id: convID,
		target_identity: targetIdentity,
		client_nonce: clientNonce,
	};
	sendMachine.track(clientNonce);
	useDirectMessageStore.setState((prev) => {
		const existing = prev.pmMessages[convID] || [];
		return {
			pmMessages: { ...prev.pmMessages, [convID]: [...existing, pending] },
		};
	});
	dispatchDirect(convID, targetIdentity, content, clientNonce);
}

/** 重试失败消息：复用原 nonce，服务端按 nonce 幂等，不会产生重复消息。 */
function retryDirect(convID: string, uuid: string) {
	const msg = getState().pmMessages[convID]?.find((m) => m.uuid === uuid);
	if (msg?._status !== "failed") return;
	const conv = getState().conversations.find(
		(c) => c.conversation_id === convID,
	);
	if (!conv) return;
	const nonce = msg.client_nonce || msg.uuid;
	sendMachine.track(nonce);
	useDirectMessageStore.setState((prev) => ({
		pmMessages: {
			...prev.pmMessages,
			[convID]: (prev.pmMessages[convID] ?? []).map((m) =>
				m.uuid === uuid
					? { ...m, _status: "pending" as const, _error: undefined }
					: m,
			),
		},
	}));
	dispatchDirect(convID, conv.other_identity, msg.content, nonce);
}

async function startConversation(
	identity: string,
	displayName?: string,
	avatar?: string,
) {
	const otherDisplayName = displayName || identity;
	const existing = getState().conversations.find(
		(c) => c.other_identity === identity,
	);
	if (existing) {
		await selectConversation(existing.conversation_id);
		return existing.conversation_id;
	}
	// Temporary placeholder conversation
	const convID = `pm_${identity}`;
	useDirectMessageStore.setState((prev) => {
		if (prev.conversations.some((c) => c.other_identity === identity)) {
			return prev;
		}
		return {
			conversations: [
				...prev.conversations,
				{
					conversation_id: convID,
					other_identity: identity,
					other_display_name: otherDisplayName,
					other_avatar: avatar ?? "",
					last_content: "",
					last_sender_identity: "",
					last_message_at: 0,
					unread_count: 0,
				},
			],
		};
	});
	useDirectMessageStore.setState({ activeConversationID: convID });
	return convID;
}

async function markRead(convID: string) {
	try {
		await markConversationRead(convID);
		useDirectMessageStore.setState((prev) => ({
			conversations: prev.conversations.map((c) =>
				c.conversation_id === convID ? { ...c, unread_count: 0 } : c,
			),
		}));
	} catch {
		// Best-effort
	}
}

// 模块级副作用：私聊推送入口随 directMessageStore 一起注册；
// 消息写入与发送状态由本模块统一管理，文字房走 textRoomStore。
setPrivateNewHandler(handlePrivateNew);

/**
 * 私聊模块门面。
 *
 * 与 `useDirectMessageStore` 双形态并存：组件内用 hook + selector 订阅，
 * 非组件代码（如 socket 事件层）通过门面调用。
 */
export const directMessageStore = {
	loadConversations,
	selectConversation,
	closeConversation,
	sendDirect,
	retryDirect,
	dismissFailed,
	startConversation,
};
