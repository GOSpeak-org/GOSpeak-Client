import { toast } from "@gospeak/components";
import { EVENTS } from "@gospeak/realtime/events";
import { socketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import {
	type SendMachine,
	createSendMachine,
} from "@/stores/messageSendMachine";
import type { MessageDTO } from "@/types/message";
import { mergeMessages } from "@/utils/chat-merge";
import { localizedApiMessage } from "@gospeak/api-client";
import { getState, useTextRoomStore } from "./textRoomStore";

/**
 * 消息发送状态机（P1-1 抽出）。
 *
 * 替代原先模块级的 `pendingNonces` Map：状态机自带 generation，
 * 切房时 bumpGeneration 一次性作废旧 nonce，迟到的 ACK / created 不会串进新房间。
 */
export const sendMachine: SendMachine = createSendMachine();

/**
 * 只读诊断出口（测试断言 nonce 生命周期用）。
 * 不暴露 sendMachine 本身：外部若能调 clearAll()/bumpGeneration()，
 * 就能绕过「切房由 leaveTextRoom 统一作废」的纪律。
 */
export const sendMachineDiagnostics = {
	generation: () => sendMachine.generation(),
	has: (nonce: string) => sendMachine.has(nonce),
};

// ------------------------------------------------------------------
// 发送 / 重试 / ACK
// ------------------------------------------------------------------

export function send(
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
export function retryMessage(uuid: string) {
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
// 服务端 created 推送的 nonce 幂等替换（发送 ACK 链路的收尾）
// ------------------------------------------------------------------

export function applyCreated(dto: MessageDTO) {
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

/** 乐观软删：deleteMessage 的 ACK 失败回滚也复用它。 */
export function applyDeleted(dto: Pick<MessageDTO, "uuid">) {
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) =>
			m.uuid === dto.uuid ? { ...m, deleted: true } : m,
		),
	}));
}

function restoreDeleted(messageUUID: string) {
	useTextRoomStore.setState((prev) => ({
		messages: prev.messages.map((m) =>
			m.uuid === messageUUID ? { ...m, deleted: false } : m,
		),
	}));
}

export function deleteMessage(messageUUID: string) {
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
