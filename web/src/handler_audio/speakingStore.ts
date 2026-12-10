import { useSocketStore } from "@/stores/socketStore";
import type { SocketState } from "@/stores/socketStore";

/**
 * 发言高亮状态的事实源收编在 socketStore（signal 聚合 + SFU 原生事件双源写入）。
 * 这里只保留对外读取 API：组件 hook（selector / getState / subscribe）与命令式门面。
 *
 * 写入方是会话编排层（`useVoiceSession` 把 `speakingStore.set` 作为
 * `AudioHandlerDeps.onActiveSpeakers` 注入 `handler_audio`），所以
 * `handler_audio/index` 本身不依赖 socketStore，模块环已拆掉。
 */
export function selectSpeakingIdentities(state: SocketState): string[] {
	return state.speakingIdentities;
}

type UseSpeakingStore = {
	(selector?: (state: SocketState) => string[]): string[];
	getState(): string[];
	subscribe(
		listener: (state: SocketState, prev: SocketState) => void,
	): () => void;
};

export const useSpeakingStore: UseSpeakingStore = Object.assign(
	(selector = selectSpeakingIdentities) => useSocketStore(selector),
	{
		getState: () => useSocketStore.getState().speakingIdentities,
		subscribe: (listener: (state: SocketState, prev: SocketState) => void) =>
			useSocketStore.subscribe(listener),
	},
);

export const speakingStore = {
	get: (): string[] => useSocketStore.getState().speakingIdentities,
	set: (identities: string[]) =>
		useSocketStore.setState({ speakingIdentities: identities }),
};
