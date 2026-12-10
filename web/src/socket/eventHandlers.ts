// 由各业务 store 注册的 wire 事件消费者：本模块只做注册与转发，不认识任何 store。
// 装配层（socket/lifecycle）从这里取 dispatcher，store 从这里取 setter，两侧都单向依赖。
import type { AnnouncementDTO } from "@gospeak/protocol/announcement";
import type { PrivateMessageDTO } from "@gospeak/protocol/conversation";
import type { MessageDTO } from "@/types/message";

let privateNewHandler: ((dto: PrivateMessageDTO) => void) | null = null;

export function setPrivateNewHandler(
	handler: (dto: PrivateMessageDTO) => void,
) {
	privateNewHandler = handler;
}

export function dispatchPrivateNew(dto: PrivateMessageDTO) {
	privateNewHandler?.(dto);
}

let messageCreatedHandler: ((dto: MessageDTO) => void) | null = null;

export function setMessageCreatedHandler(handler: (dto: MessageDTO) => void) {
	messageCreatedHandler = handler;
}

export function dispatchMessageCreated(dto: MessageDTO) {
	messageCreatedHandler?.(dto);
}

let announcementHandler: ((dto: AnnouncementDTO) => void) | null = null;

export function setAnnouncementHandler(
	handler: (dto: AnnouncementDTO) => void,
) {
	announcementHandler = handler;
}

export function dispatchAnnouncementNew(dto: AnnouncementDTO) {
	announcementHandler?.(dto);
}
