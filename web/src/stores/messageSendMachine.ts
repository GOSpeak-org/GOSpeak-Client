/** 单条消息的发送状态：等待服务端 ack / 已确认 / 失败。 */
export type SendStatus = "pending" | "sent" | "failed";

/**
 * 消息发送状态机。
 *
 * 负责记录「客户端 nonce -> 发送状态」，供 ACK 丢失时的幂等替换使用。
 * 内部 Map 不对外暴露，避免调用方绕过 generation 直接改写状态。
 */
export interface SendMachine {
	/** 标记一个 nonce 为 pending（发送中）。 */
	track(nonce: string): void;
	/** 标记 nonce 已确认（收到 ACK 或 created 事件）。未 track 的 nonce 会被忽略。 */
	settle(nonce: string): void;
	/** 标记 nonce 发送失败。未 track 的 nonce 会被忽略。 */
	fail(nonce: string): void;
	/**
	 * 彻底移除一个 nonce 的记录（不动 generation）。
	 *
	 * 与 settle 的区别：settle 保留 "sent" 记录供诊断，但那条记录会一直留到
	 * 下次 clearAll/bumpGeneration。确认消息已幂等落库后再也不会用到该 nonce，
	 * 因此用 forget 及时回收，避免长会话下 Map 无界增长。
	 */
	forget(nonce: string): void;
	/** 该 nonce 是否仍属于当前 generation。 */
	has(nonce: string): boolean;
	/** 读取 nonce 的发送状态，已作废的 nonce 返回 undefined。 */
	get(nonce: string): SendStatus | undefined;
	/** 清空全部 nonce 并自增 generation（切换会话 / 退出房间时使用）。 */
	clearAll(): void;
	/** 当前 generation。 */
	generation(): number;
	/** 作废当前 generation 的全部 nonce 并自增 generation，返回新值。 */
	bumpGeneration(): number;
}

/**
 * 创建一个独立的发送状态机实例。
 *
 * generation 用于「切房 / 切会话」时整体作废旧 nonce：迟到的 ACK 或 created
 * 事件带着旧 nonce 回来时，`has()` 为 false，不会被误当成当前会话的在途消息。
 * `settle` / `fail` 只更新已 track 的 nonce，避免迟到事件把已作废的 nonce 复活。
 */
export function createSendMachine(): SendMachine {
	const statuses = new Map<string, SendStatus>();
	let generationCount = 0;

	const invalidate = (): number => {
		statuses.clear();
		generationCount += 1;
		return generationCount;
	};

	return {
		track(nonce) {
			statuses.set(nonce, "pending");
		},
		settle(nonce) {
			if (!statuses.has(nonce)) return;
			statuses.set(nonce, "sent");
		},
		fail(nonce) {
			if (!statuses.has(nonce)) return;
			statuses.set(nonce, "failed");
		},
		forget(nonce) {
			// 只删记录，不动 generation：作废语义由 clearAll/bumpGeneration 负责。
			statuses.delete(nonce);
		},
		has(nonce) {
			return statuses.has(nonce);
		},
		get(nonce) {
			return statuses.get(nonce);
		},
		clearAll() {
			invalidate();
		},
		generation() {
			return generationCount;
		},
		bumpGeneration() {
			return invalidate();
		},
	};
}
