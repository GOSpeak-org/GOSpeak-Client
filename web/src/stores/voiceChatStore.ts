import { create } from "zustand";
import {
	createPersistedSlice,
	type MergeContext,
	idbPersistStorage,
} from "./persist";

type MemberVoiceChatState = {
	outputVolume: number;
	isMute: boolean;
};

type OtherMemberStateType = Record<string, MemberVoiceChatState>;

type SelfVoiceChatState = {
	isInputMute: boolean; // 音频输入是否静音
	isOutMute: boolean; // 音频输出是否静音
	isVideoMute: boolean; // 视频输出是否静音
	inputVolume: number; // 音频输入音量 (0-100)
	outputVolume: number; // 音频输出音量 (0-100)
	videoVolume: number; // 视频输出音量 (0-100)
	otherMemberState: OtherMemberStateType;
};

const initialState: SelfVoiceChatState = {
	isInputMute: false,
	isOutMute: false,
	isVideoMute: false,
	inputVolume: 100,
	outputVolume: 100,
	videoVolume: 100,
	otherMemberState: {},
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickBoolean(value: unknown, fallback: boolean): boolean {
	return typeof value === "boolean" ? value : fallback;
}

function pickVolume(value: unknown, fallback: number): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
	return Math.min(100, Math.max(0, value));
}

function normalizeMemberState(raw: unknown): MemberVoiceChatState {
	const state = isRecord(raw) ? raw : {};
	return {
		outputVolume: pickVolume(state.outputVolume, 100),
		isMute: pickBoolean(state.isMute, false),
	};
}

/**
 * 兼容旧版持久化格式：旧实现可能把 otherMemberState 存成
 * `[{ [identity]: { outputVolume, isMute } }, ...]` 的数组。
 */
function normalizeOtherMemberState(value: unknown): OtherMemberStateType {
	const sources: Record<string, unknown>[] = [];
	if (Array.isArray(value)) {
		for (const entry of value) {
			if (isRecord(entry)) sources.push(entry);
		}
	} else if (isRecord(value)) {
		sources.push(value);
	}
	const result: OtherMemberStateType = {};
	for (const source of sources) {
		for (const [identity, rawState] of Object.entries(source)) {
			result[identity] = normalizeMemberState(rawState);
		}
	}
	return result;
}

function sanitizePersistedVoiceChatState(
	raw: unknown,
): SelfVoiceChatState | undefined {
	if (!isRecord(raw)) return undefined;
	return {
		isInputMute: pickBoolean(raw.isInputMute, initialState.isInputMute),
		isOutMute: pickBoolean(raw.isOutMute, initialState.isOutMute),
		isVideoMute: pickBoolean(raw.isVideoMute, initialState.isVideoMute),
		inputVolume: pickVolume(raw.inputVolume, initialState.inputVolume),
		outputVolume: pickVolume(raw.outputVolume, initialState.outputVolume),
		videoVolume: pickVolume(raw.videoVolume, initialState.videoVolume),
		otherMemberState: normalizeOtherMemberState(raw.otherMemberState),
	};
}

/**
 * 顶层标量按 dirty key 保护；otherMemberState 是嵌套 Map：
 * 用户改动过任一成员时，保留当前成员项，同时补回旧数据中用户没碰过的成员。
 */
function mergeVoiceChatState(
	persisted: SelfVoiceChatState,
	current: SelfVoiceChatState,
	context: MergeContext<SelfVoiceChatState>,
): SelfVoiceChatState {
	const { dirtyKeys } = context;
	return {
		isInputMute: dirtyKeys.has("isInputMute")
			? current.isInputMute
			: persisted.isInputMute,
		isOutMute: dirtyKeys.has("isOutMute")
			? current.isOutMute
			: persisted.isOutMute,
		isVideoMute: dirtyKeys.has("isVideoMute")
			? current.isVideoMute
			: persisted.isVideoMute,
		inputVolume: dirtyKeys.has("inputVolume")
			? current.inputVolume
			: persisted.inputVolume,
		outputVolume: dirtyKeys.has("outputVolume")
			? current.outputVolume
			: persisted.outputVolume,
		videoVolume: dirtyKeys.has("videoVolume")
			? current.videoVolume
			: persisted.videoVolume,
		otherMemberState: dirtyKeys.has("otherMemberState")
			? { ...persisted.otherMemberState, ...current.otherMemberState }
			: persisted.otherMemberState,
	};
}

export const useVoiceChatStore = create<SelfVoiceChatState>(() => ({
	...initialState,
	otherMemberState: {},
}));

const voiceChatActions = {
	// 设置音频输入是否静音
	setIsInputMute(isInputMute: boolean) {
		useVoiceChatStore.setState({ isInputMute });
	},
	// 设置音频输出是否静音
	setIsOutMute(isOutMute: boolean) {
		useVoiceChatStore.setState({ isOutMute });
	},
	// 设置视频输出是否静音
	setIsVideoMute(isVideoMute: boolean) {
		useVoiceChatStore.setState({ isVideoMute });
	},
	// 设置音频输入音量
	setInputVolume(inputVolume: number) {
		useVoiceChatStore.setState({ inputVolume });
	},
	// 设置音频输出音量
	setOutputVolume(outputVolume: number) {
		useVoiceChatStore.setState({ outputVolume });
	},
	// 设置视频输出音量
	setVideoVolume(videoVolume: number) {
		useVoiceChatStore.setState({ videoVolume });
	},
	setMemberOutputVolume(identity: string, outputVolume: number) {
		useVoiceChatStore.setState((prev) => ({
			otherMemberState: {
				...prev.otherMemberState,
				[identity]: {
					outputVolume,
					isMute: prev.otherMemberState[identity]?.isMute ?? false,
				},
			},
		}));
	},
	setMemberMute(identity: string, isMute: boolean) {
		useVoiceChatStore.setState((prev) => ({
			otherMemberState: {
				...prev.otherMemberState,
				[identity]: {
					outputVolume: prev.otherMemberState[identity]?.outputVolume ?? 100,
					isMute,
				},
			},
		}));
	},
	memberState(identity: string): MemberVoiceChatState {
		return (
			useVoiceChatStore.getState().otherMemberState[identity] || {
				outputVolume: 100,
				isMute: false,
			}
		);
	},
};

const persisted = createPersistedSlice<SelfVoiceChatState>({
	storage: idbPersistStorage,
	key: "voiceChatStore",
	initial: initialState,
	sanitize: sanitizePersistedVoiceChatState,
	merge: mergeVoiceChatState,
	debounceMs: 200,
});

export const voiceChatStoreHydrated: Promise<void> = persisted.hydrated;

persisted.subscribePersist(useVoiceChatStore);

export const useVoiceChatActions = () => voiceChatActions;

const VoiceChatStore = {
	get data() {
		return useVoiceChatStore.getState();
	},
	...voiceChatActions,
};
export default VoiceChatStore;
