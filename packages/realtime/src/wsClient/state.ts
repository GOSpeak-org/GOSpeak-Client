/** WebSocket 连接状态：web 侧 store 直接依赖此联合类型。 */
export type WSConnectionState =
	| "new"
	| "connecting"
	| "open"
	| "closing"
	| "closed";

/**
 * 状态流转白名单：只允许前进或显式关闭，禁止 open 回退到 connecting 等倒退。
 * 非法流转被 setState 静默丢弃，因此这里就是连接状态机的单一事实源。
 */
export function validStateTransition(
	from: WSConnectionState,
	to: WSConnectionState,
): boolean {
	switch (from) {
		case "new":
			return to === "connecting" || to === "closing" || to === "closed";
		case "connecting":
			return to === "open" || to === "closing" || to === "closed";
		case "open":
			return to === "closing" || to === "closed";
		case "closing":
			return to === "closed";
		case "closed":
			return to === "connecting";
	}
	return false;
}

/** 退避基准：第一次重连等待 1s，之后按 2 的幂翻倍。 */
export const RECONNECT_BASE_DELAY_MS = 1_000;
/** 退避上限：指数增长封顶 15s。 */
export const RECONNECT_MAX_DELAY_MS = 15_000;
/** 抖动上限：打散多标签页同时重连，避免同一时刻齐刷刷打满服务端。 */
export const RECONNECT_JITTER_MS = 300;

/**
 * 第 attempt 次重连（从 0 开始计数）的等待时长：指数退避 + 上限 + 随机抖动。
 * random 可注入，便于单测锁定时序；默认 Math.random 保持线上行为。
 */
export function reconnectDelay(
	attempt: number,
	random: () => number = Math.random,
): number {
	const backoff = Math.min(
		RECONNECT_BASE_DELAY_MS * 2 ** attempt,
		RECONNECT_MAX_DELAY_MS,
	);
	return backoff + random() * RECONNECT_JITTER_MS;
}
