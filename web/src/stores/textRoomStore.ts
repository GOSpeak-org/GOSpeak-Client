import { create } from "zustand";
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
import { createIsStale } from "./textRoomGuards";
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

// 门面/测试的历史出口保持不变：诊断对象由 textRoomSend 持有，这里只转发。
export { sendMachineDiagnostics };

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
	/** 本地失败消息的移除：乐观项从未上过服务端，直接过滤，不走 ACK 链路。 */
	removeMessage: (uuid: string) => void;
	/** 未读推送入口：来自 socketEvents 的全局 message:created。 */
	applyIncoming: (dto: MessageDTO) => void;
}

// actions 都是其它模块里的函数（内部走 useTextRoomStore.setState），
// 这里只做挂载，不需要 zustand 的 set 参数。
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
	removeMessage,
	applyIncoming,
}));

// 显式标注返回类型：store 的 actions 与 getState 互相引用，
// 不标注会让 TS 在循环推导中退化成 any。
export function getState(): TextRoomState {
	return useTextRoomStore.getState();
}

/**
 * 房间 / 代次过期守卫的唯一实例。
 *
 * 所有异步路径（join / 历史加载 / 翻页 / 断线补拉）在 await 前捕获
 * room + generation，await 后统一用 isStale(room, generation) 判定是否过期；
 * 注入的只读快照源保证 isStale 本身无副作用。
 */
export const isStale = createIsStale({
	getRoom: () => getState().textRoom,
	getGeneration: () => sendMachine.generation(),
});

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
	textRoom: () => getState().textRoom,
	textRoomName: () => getState().textRoomName,
	messages: () => getState().messages,
	joinTextRoom,
	leaveTextRoom,
	retryTextRoomWithPassword,
	loadInitial,
	loadMore,
	send,
	retryMessage,
	deleteMessage,
};
