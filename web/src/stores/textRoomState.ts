/**
 * 文字房状态的唯一容器与只读访问器。
 *
 * 拆出的动机：Send / History / Effects 都需要读写这份状态，
 * 而它们此前从 textRoomStore（组装层，挂载 actions）import，形成环。
 * 本模块只持有数据与纯访问器，不 import 任何业务模块；
 * action 的组装与副作用注册留在 textRoomStore.ts。
 */
import { create } from "zustand";
import type { MessageDTO } from "@/types/message";
import { createIsStale, type IsStale } from "./textRoomGuards";

export interface TextRoomState {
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

/** 组装层只需 action 签名：从完整状态派生，避免二次定义。 */
export type TextRoomActions = Omit<
	TextRoomState,
	| "textRoom"
	| "textRoomName"
	| "textRoomDomainUUID"
	| "textRoomPassword"
	| "textRoomError"
	| "textRoomNeedsPassword"
	| "messages"
	| "hasMore"
	| "nextBefore"
	| "isAtBottom"
	| "loading"
	| "reactions"
>;

const noop = () => {};
const noopAsync = async () => {};

/** 初始化状态：actions 为占位实现，由 textRoomStore 组装时覆盖。 */
export const initialTextRoomState: TextRoomState = {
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
	setIsAtBottom: noop,
	joinTextRoom: noopAsync,
	leaveTextRoom: noop,
	retryTextRoomWithPassword: noopAsync,
	loadInitial: noopAsync,
	loadMore: noopAsync,
	replaySinceLastMessage: noopAsync,
	send: noop,
	retryMessage: noop,
	applyCreated: noop,
	applyUpdated: noop,
	applyDeleted: noop,
	applyReaction: noop,
	deleteMessage: noop,
	removeMessage: noop,
	applyIncoming: noop,
};

export const useTextRoomStore = create<TextRoomState>(() => ({
	...initialTextRoomState,
}));

/** 显式返回类型：actions 与 getState 互相引用时不标注会退化成 any。 */
export function getState(): TextRoomState {
	return useTextRoomStore.getState();
}

/** 代次源由发送状态机注入（textRoomSend 模块加载时），避免本模块依赖 Send。 */
let generationSource: () => number = () => 0;
export function setGenerationSource(source: () => number): void {
	generationSource = source;
}

/**
 * 房间 / 代次过期守卫的唯一实例。
 *
 * 所有异步路径（join / 历史加载 / 翻页 / 断线补拉）在 await 前捕获
 * room + generation，await 后统一用 isStale(room, generation) 判定是否过期。
 */
export const isStale: IsStale = createIsStale({
	getRoom: () => getState().textRoom,
	getGeneration: () => generationSource(),
});
