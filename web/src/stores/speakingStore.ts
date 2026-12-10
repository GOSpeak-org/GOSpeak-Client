import { useSocketStore } from "@/stores/socketStore";
import type { SocketState } from "@/stores/socketStore";

/**
 * 发言高亮状态的事实源收编在 socketStore（signal 聚合 + SFU 原生事件双源写入）。
 * 这里只保留对外读取 API：组件 hook（selector / getState / subscribe）与命令式门面。
 *
 * 写入方是会话编排层（`useVoiceSession` 把 `speakingStore.set` 作为
 * `AudioHandlerDeps.onActiveSpeakers` 注入 `@gospeak/voice`），所以音频包本身
 * 不依赖 socketStore，模块环已拆掉。
 */
export function selectSpeakingIdentities(state: SocketState): string[] {
	return state.speakingIdentities;
}

/** active speakers 每次事件都给新数组；内容一致时跳过写入，避免全房卡片无谓刷新。 */
function sameIdentities(a: readonly string[], b: readonly string[]): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	return a.every((identity, index) => identity === b[index]);
}

type UseSpeakingStore = {
	<T = string[]>(selector?: (state: SocketState) => T): T;
	getState(): string[];
	subscribe(
		listener: (state: SocketState, prev: SocketState) => void,
	): () => void;
};

export const useSpeakingStore: UseSpeakingStore = Object.assign(
	<T = string[]>(
		selector: (state: SocketState) => T = selectSpeakingIdentities as (
			state: SocketState,
		) => T,
	) => useSocketStore(selector),
	{
		getState: () => useSocketStore.getState().speakingIdentities,
		subscribe: (listener: (state: SocketState, prev: SocketState) => void) =>
			useSocketStore.subscribe(listener),
	},
);

export const speakingStore = {
	get: (): string[] => useSocketStore.getState().speakingIdentities,
	set: (identities: string[]) => {
		if (sameIdentities(speakingStore.get(), identities)) return;
		useSocketStore.setState({ speakingIdentities: identities });
	},
};
