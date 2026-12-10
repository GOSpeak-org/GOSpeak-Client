import type {
	AckErrorIn,
	AckEventName,
	AckFailure,
	AckFrame,
	AckResult,
} from "@gospeak/protocol/generated/envelope";
import { ACK_ERROR_IN } from "@gospeak/protocol/generated/envelope";
import type { AckError } from "@gospeak/protocol/generated/payloads";

/**
 * 该事件的 ACK 失败载荷走哪个通道（生成物 ACK_ERROR_IN 是单一事实源）。
 *
 * - "error"：失败走帧级 ACK.error（{code, message}），emitAck 直接 reject；
 * - "data" ：失败作为 ACK.data.error 下发（room 族历史约定），emitAck 原样
 *   resolve，由调用方用 isAckFailure 判别。
 *
 * 前端不再手写「room 读 data.error / message 读 msg.error」的双通道猜测。
 */
export function ackErrorIn<E extends AckEventName>(event: E): AckErrorIn<E> {
	return ACK_ERROR_IN[event];
}

/** 帧级 ACK 失败载荷（errorIn="error"）：类型来自生成物 AckError。 */
export function ackFrameFailure(frame: AckFrame): AckError | undefined {
	return frame.error;
}

/** data 通道的 ACK 事件集合：由生成物 ACK_ERROR_IN 推导，不在这里手写名单。 */
export type AckDataChannelEvent = {
	[E in AckEventName]: AckErrorIn<E> extends "data" ? E : never;
}[AckEventName];

/**
 * data 通道 ACK 失败判别（room:join / room:join:sfu / room:leave）。
 *
 * 与改造前调用侧的 `if (data.error) throw new Error(data.error)` 同语义：
 * error 为真值即失败（空串 / undefined 不算失败）；判别通过后 `data` 收窄为
 * 生成物里的 RoomAckError。error 通道的事件不会走这里——它们的失败在
 * 传输层就以 reject 形式抛出。
 */
export function isAckFailure<E extends AckDataChannelEvent>(
	event: E,
	data: AckResult<E> | AckFailure<E>,
): data is AckFailure<E> {
	if (ACK_ERROR_IN[event] !== "data") return false;
	if (!data || typeof data !== "object") return false;
	return Boolean(Reflect.get(data, "error"));
}
