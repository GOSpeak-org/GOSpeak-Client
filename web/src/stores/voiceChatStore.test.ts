import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const idb = vi.hoisted(() => {
	const pending: ((value: unknown) => void)[] = [];
	const get = vi.fn(
		() =>
			new Promise((resolve) => {
				pending.push(resolve);
			}),
	);
	const set = vi.fn(async () => {});
	return { pending, get, set };
});

vi.mock("idb-keyval", () => ({
	get: idb.get,
	set: idb.set,
	del: vi.fn(async () => {}),
}));

async function loadVoiceStore() {
	const mod = await import("./voiceChatStore");
	return {
		...mod,
		resolveLoad: idb.pending[idb.pending.length - 1] as (
			value: unknown,
		) => void,
	};
}

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	idb.pending.length = 0;
	idb.get.mockClear();
	idb.set.mockClear();
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("voiceChatStore 持久化", () => {
	it("不会用旧持久化值覆盖 hydrate 前用户已做的修改", async () => {
		const {
			default: VoiceChatStore,
			voiceChatStoreHydrated,
			resolveLoad,
		} = await loadVoiceStore();

		VoiceChatStore.setIsInputMute(true);

		resolveLoad({ isInputMute: false, isOutMute: false, isVideoMute: false });
		await voiceChatStoreHydrated;

		expect(VoiceChatStore.data.isInputMute).toBe(true);
	});

	it("兼容旧版数组格式并清洗非法字段", async () => {
		const { useVoiceChatStore, voiceChatStoreHydrated, resolveLoad } =
			await loadVoiceStore();

		resolveLoad({
			isOutMute: "not-a-boolean",
			inputVolume: "loud",
			outputVolume: 250,
			otherMemberState: [
				{ alice: { outputVolume: 40, isMute: true } },
				{ bob: { outputVolume: "bad", isMute: "nope" } },
			],
		});
		await voiceChatStoreHydrated;

		const state = useVoiceChatStore.getState();
		expect(state.isOutMute).toBe(false);
		expect(state.inputVolume).toBe(100);
		expect(state.outputVolume).toBe(100);
		expect(state.otherMemberState).toEqual({
			alice: { outputVolume: 40, isMute: true },
			bob: { outputVolume: 100, isMute: false },
		});
	});

	it("用户修改某个成员状态时保留该成员，并补回旧数据里未触碰的成员", async () => {
		const {
			default: VoiceChatStore,
			voiceChatStoreHydrated,
			resolveLoad,
		} = await loadVoiceStore();

		VoiceChatStore.setMemberOutputVolume("bob", 30);

		resolveLoad({
			otherMemberState: {
				alice: { outputVolume: 40, isMute: true },
				bob: { outputVolume: 10, isMute: false },
			},
		});
		await voiceChatStoreHydrated;

		expect(VoiceChatStore.data.otherMemberState).toEqual({
			alice: { outputVolume: 40, isMute: true },
			bob: { outputVolume: 30, isMute: false },
		});
	});

	it("hydrate 回填后用户改动会防抖落盘", async () => {
		const {
			default: VoiceChatStore,
			voiceChatStoreHydrated,
			resolveLoad,
		} = await loadVoiceStore();

		resolveLoad(undefined);
		await voiceChatStoreHydrated;
		VoiceChatStore.setIsVideoMute(true);
		vi.advanceTimersByTime(200);

		expect(idb.set).toHaveBeenCalledWith(
			"voiceChatStore",
			expect.objectContaining({ isVideoMute: true }),
		);
	});
});
