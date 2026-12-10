// 信令传输单例：WS 适配器 + ack 发送 + 连接等待。
// 本模块不认识 socket/lifecycle 与业务命令：store 命令层与装配层都单向依赖它。
import { getWSEndpoint } from "@gospeak/api-client/ws";
import type { AckEventName, AckWireData } from "@gospeak/realtime/events";
import { createWSClient } from "@gospeak/realtime/wsClient";
import { currentDomainUUID } from "@/stores/domainStore";

const adapter = createWSClient({
	refreshEndpoint: () => getWSEndpoint(currentDomainUUID() ?? undefined),
});

export function getSocket() {
	return adapter;
}

export function onConnected(cb: () => void) {
	return adapter.onConnected(cb);
}

export function signalEmit<E extends AckEventName>(
	event: E,
	payload?: Record<string, unknown>,
): Promise<AckWireData<E>> {
	return adapter.emitAck(event, payload);
}

export function waitForConnected(timeoutMs = 8000): Promise<void> {
	if (adapter.isConnected()) return Promise.resolve();
	// 进房时 socket 可能仍在握手；短等连接，避免 emit 丢进未连接队列后永久无 ack。
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			off();
			reject(new Error("socket connect timeout"));
		}, timeoutMs);
		const off = adapter.onConnected(() => {
			clearTimeout(timer);
			off();
			resolve();
		});
		if (adapter.isConnected()) {
			clearTimeout(timer);
			off();
			resolve();
		}
	});
}
