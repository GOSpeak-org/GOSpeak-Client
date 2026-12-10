// 事件常量已收编至 protocol/generated（由后端 internal/protocol 生成，CI 拦漂移）。
// 本文件保留原 import 路径，消费点零改动；勿在此新增事件。
export {
	EVENTS,
	EVENT_META,
	type EventDirection,
	type EventName,
} from "@gospeak/protocol/generated/events";

// ACK 类型与判别函数统一从 socket 层导出：调用方不必直接 import 生成物，
// 也不再用 `data.error` / `msg.error` 手写双通道猜测。
export {
	ackErrorIn,
	ackFrameFailure,
	isAckFailure,
	type AckDataChannelEvent,
} from "./ack";
export type {
	AckErrorIn,
	AckEventName,
	AckFailure,
	AckResult,
	AckWireData,
} from "@gospeak/protocol/generated/envelope";
