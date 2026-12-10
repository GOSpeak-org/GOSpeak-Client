// 文字房 store 组装层：把各业务模块的 action 挂到中立状态容器上，
// 并保留历史门面出口。状态容器与只读访问器见 textRoomState.ts。
import { setMessageCreatedHandler } from "@/stores/socketStore";
import type { MessageDTO } from "@/types/message";
import {
	applyIncoming,
	applyReaction,
	applyUpdated,
	joinTextRoom,
	leaveTextRoom,
	removeMessage,
	retryTextRoomWithPassword,
	setIsAtBottom,
} from "./textRoomEffects";
import {
	loadInitial,
	loadMore,
	replaySinceLastMessage,
} from "./textRoomHistory";
import {
	applyCreated,
	applyDeleted,
	deleteMessage,
	retryMessage,
	send,
	sendMachine,
	sendMachineDiagnostics,
} from "./textRoomSend";
import { setGenerationSource, useTextRoomStore } from "./textRoomState";

// 门面/测试的历史出口保持不变：诊断对象由 textRoomSend 持有，这里只转发。
export { sendMachineDiagnostics };
// 状态容器与只读访问器由中立模块持有，这里转发以兼容既有 import 路径。
export { getState, isStale, useTextRoomStore } from "./textRoomState";
export type { TextRoomState } from "./textRoomState";

// 发送代次源注入到中立 state 模块，避免 state 反向依赖 Send。
setGenerationSource(() => sendMachine.generation());

interface TextRoomActions {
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
	/** 本地失败消息的移除：乐观项从未上过服务端，直接过滤，不走 ACK 链路。 */
	removeMessage: (uuid: string) => void;
	/** 未读推送入口：来自 socketEvents 的全局 message:created。 */
	applyIncoming: (dto: MessageDTO) => void;
}

// actions 都是其它模块里的函数（内部走 useTextRoomStore.setState），
// 这里只做挂载，不需要 zustand 的 set 参数。
useTextRoomStore.setState({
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
	removeMessage,
	applyIncoming,
} satisfies TextRoomActions);

// 模块级副作用：文字房 message:created 推送入口注册在这里（随 textRoomStore 一起加载），
// 不留在 chatStore，避免删门面时把副作用一起删掉。
// 位置被 socketHandlerRegistration.test.ts 锁定为 textRoomStore.ts，勿搬进 effects 模块。
setMessageCreatedHandler(applyIncoming);

/**
 * 文字房模块门面。
 *
 * 与 `useTextRoomStore` 双形态并存：组件内用 hook + selector 订阅，
 * 非组件代码用门面调用，只保留真实生产调用点需要的成员。
 * 状态读取走 hook selector / getState；发送状态机的只读诊断走 sendMachineDiagnostics。
 */
export const textRoomStore = {
	textRoom: () => useTextRoomStore.getState().textRoom,
	textRoomName: () => useTextRoomStore.getState().textRoomName,
	messages: () => useTextRoomStore.getState().messages,
	joinTextRoom,
	leaveTextRoom,
	retryTextRoomWithPassword,
	loadInitial,
	loadMore,
	send,
	retryMessage,
	deleteMessage,
};
