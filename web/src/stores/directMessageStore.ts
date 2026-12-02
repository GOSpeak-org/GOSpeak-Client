import { toast } from "@gospeak/components";
import { create } from "zustand";
import {
	type ConversationDTO,
	getConversationMessages,
	listConversations,
	markConversationRead,
	type PrivateMessageDTO,
	sendDirectMessage,
} from "@/api/conversation";
import { EVENTS } from "@/socket/events";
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
import { localizedApiMessage } from "@/utils/errorMessages";
import { chatCache } from "@/utils/idb-cache";

interface DirectMessageState {
	conversations: ConversationDTO[];
	activeConversationID: string | null;
	pmMessages: Record<string, PrivateMessageDTO[]>;
	pmHasMore: Record<string, boolean>;
	pmNextCursor: Record<string, string | null>;
	loadingList: boolean;
	loadingMessages: Record<string, boolean>;
	loadConversations: () => Promise<void>;
	selectConversation: (convID: string) => Promise<void>;
	loadMoreMessages: (convID: string) => Promise<void>;
	sendDirect: (convID: string, content: string) => void;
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
	loadMoreMessages,
	sendDirect,
	startConversation,
	markRead,
	handlePrivateNew,
}));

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
	void chatCache.renameConversation(from, to).catch(() => undefined);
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
		void loadConversations();
		return;
	}
	appendPrivateMessage(convID, dto);
	upsertPrivateConversation(dto);
	const me = useUserStore.getState().user?.name ?? "";
	// 自己发出的消息：乐观会话已由 upsertPrivateConversation 落地，未读数本来就是 0。
	// 服务端异步落库此时可能还没写入 conversation_participants，刷新列表会把刚建的
	// 会话从列表冲掉，mark-read 也会 404 并弹出误导性的「资源不存在」。
	if (dto.author_id && dto.author_id === me) return;
	void loadConversations();
	if (getState().activeConversationID === convID) {
		void markRead(convID);
	}
}

function handlePrivateNew(dto: PrivateMessageDTO) {
	acceptPrivateMessage(dto);
}

// 会话列表的请求序号：私聊消息到达会触发多次 loadConversations，
// 只有最后一次发出的请求才能写列表、复位 loadingList，否则先返回的旧响应
// 会覆盖新列表并提前收掉 loading。
let conversationsRequestSeq = 0;

async function loadConversations() {
	const seq = ++conversationsRequestSeq;
	useDirectMessageStore.setState({ loadingList: true });
	try {
		const cached = await chatCache.getConversations();
		if (seq !== conversationsRequestSeq) return;
		if (cached.length > 0) {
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

async function selectConversation(convID: string) {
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
			const map = new Map<string, PrivateMessageDTO>();
			for (const m of result.messages) map.set(m.uuid, m);
			for (const m of existing) {
				if (!map.has(m.uuid)) map.set(m.uuid, m);
			}
			return {
				pmMessages: { ...prev.pmMessages, [convID]: Array.from(map.values()) },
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

function sendDirect(convID: string, content: string) {
	if (!content.trim()) return;
	const conv = getState().conversations.find(
		(c) => c.conversation_id === convID,
	);
	if (!conv) return;
	const targetIdentity = conv.other_identity;
	const clientNonce = crypto.randomUUID();

	const me = useUserStore.getState().user;
	const pending: PrivateMessageDTO = {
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

	const removeOptimistic = () => {
		useDirectMessageStore.setState((prev) => {
			const existing = prev.pmMessages[convID] || [];
			return {
				pmMessages: {
					...prev.pmMessages,
					[convID]: existing.filter((m) => m.client_nonce !== clientNonce),
				},
			};
		});
	};

	const socket = socketStore.getSocket();
	if (!socket?.isConnected()) {
		// WS 离线时走 HTTP 兜底：既不清空用户输入，也不让乐观消息永久停在 UI。
		void sendDirectMessage({
			target_identity: targetIdentity,
			content,
			client_nonce: clientNonce,
		})
			.then((dto) => {
				acceptPrivateMessage(dto);
			})
			.catch((err: unknown) => {
				sendMachine.forget(clientNonce);
				removeOptimistic();
				toast.error(localizedApiMessage(err, "消息发送失败，请检查网络"));
			});
		return;
	}
	// 用本地标记而不是回读状态机：切会话会 bumpGeneration 清空 Map，
	// 回读会拿到 undefined，导致乐观消息永久残留在列表里。
	let confirmed = false;
	const markFailed = () => {
		sendMachine.fail(clientNonce);
		setTimeout(() => {
			// 两个判据都要看，缺一不可：
			//  · confirmed：ACK 成功但 created 迟迟未到（服务端已落库）——不能删。
			//  · placeholderAlive：占位是否还在列表里。占位消息的 uuid 就是 clientNonce，
			//    而 created 落库后真实消息的 uuid 已换成服务端 uuid（虽然它仍带
			//    client_nonce 字段）。所以按 uuid===clientNonce 判断，既不会误删
			//    已经替换成功的真实消息，也不依赖状态机——切会话 bumpGeneration
			//    清空 nonce 记录后，这里依然能凭列表内容正确判断。
			const placeholderAlive = (getState().pmMessages[convID] ?? []).some(
				(m) => m.uuid === clientNonce,
			);
			if (confirmed || !placeholderAlive) return;
			useDirectMessageStore.setState((prev) => {
				const existing = prev.pmMessages[convID] || [];
				return {
					pmMessages: {
						...prev.pmMessages,
						[convID]: existing.filter((m) => m.uuid !== clientNonce),
					},
				};
			});
			sendMachine.forget(clientNonce);
		}, 15000);
	};
	void socket
		.emitAck(EVENTS.PRIVATE_SEND, {
			target_identity: targetIdentity,
			content,
			client_nonce: clientNonce,
		})
		.then((resp) => {
			// 服务端错误走 reject（ACK error 通道），由 catch markFailed；
			// 成功结果的类型来自协议生成物（AckDataMap["private:send"] = MessageDTO）。
			if (!resp.conversation_id) {
				markFailed();
				return;
			}
			confirmed = true;
			sendMachine.settle(clientNonce);
			acceptPrivateMessage(resp);
		})
		.catch(markFailed);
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

// 模块级副作用：私聊推送入口注册在这里（随 directMessageStore 一起加载），
// 不留在 chatStore，避免删门面时把副作用一起删掉。
setPrivateNewHandler(handlePrivateNew);

/**
 * 私聊模块门面。
 *
 * 与 `useDirectMessageStore` 双形态并存：组件内用 hook + selector 订阅，
 * 非组件代码用门面调用，签名与迁移前 chatStore 保持一致。
 */
export const directMessageStore = {
	conversations: () => getState().conversations,
	activeConversationID: () => getState().activeConversationID,
	pmMessages: () => getState().pmMessages,
	pmHasMore: () => getState().pmHasMore,
	loadingList: () => getState().loadingList,
	loadingMessages: () => getState().loadingMessages,
	loadConversations,
	selectConversation,
	loadMoreMessages,
	sendDirect,
	startConversation,
	markRead,
	handlePrivateNew,
};
