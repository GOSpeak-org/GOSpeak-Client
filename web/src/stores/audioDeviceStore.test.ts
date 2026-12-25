import { afterEach, describe, expect, it, vi } from "vitest";

const { getMock, setMock } = vi.hoisted(() => ({
	getMock: vi.fn(),
	setMock: vi.fn(async () => {}),
}));

vi.mock("idb-keyval", () => ({ get: getMock, set: setMock }));
vi.mock("@gospeak/components", () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@gospeak/voice", () => ({
	getAudioDevices: vi.fn(async () => ({ audioinputs: [], audiooutputs: [] })),
}));

async function loadStore() {
	vi.resetModules();
	return import("./audioDeviceStore");
}

describe("audioDeviceStore", () => {
	afterEach(() => {
		getMock.mockReset();
		setMock.mockClear();
		vi.restoreAllMocks();
	});

	it("持久化读取失败时回退到 initialState，模块不再 reject（不会白屏）", async () => {
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		getMock.mockRejectedValue(new Error("idb unavailable"));

		const { useAudioDeviceStore, audioDeviceStoreHydrated } = await loadStore();
		await audioDeviceStoreHydrated;
		const state = useAudioDeviceStore.getState();

		expect(state.selectedAudioInput).toBe("");
		expect(state.selectedAudioOutput).toBe("");
		expect(state.audioinputs).toEqual([]);
		expect(state.audiooutputs).toEqual([]);
		expect(state.loaded).toBe(false);
		expect(state.deviceLoadError).toBeNull();
		expect(state.audioBitrate).toBe(64000);
		expect(state.stereo).toBe(false);
		expect(state.dtx).toBe(true);
		expect(state.red).toBe(true);
		expect(state.sampleRate).toBe(48000);
		expect(state.sampleSize).toBe(16);
		expect(state.echoCancellation).toBe(true);
		expect(state.noiseSuppression).toBe(true);
		expect(state.autoGainControl).toBe(true);
		expect(state.voiceIsolation).toBe(false);
		expect(state.muteOnJoin).toBe(false);
		expect(state.inputMode).toBe("voice");
		expect(state.notificationSounds).toBe(true);
		expect(state.deviceChangeNotice).toBe(true);
		expect(errorSpy).toHaveBeenCalled();
	});

	it("模块求值不被 IndexedDB 读取阻塞，读取完成后回填持久化偏好", async () => {
		let resolvePersisted!: (value: unknown) => void;
		getMock.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolvePersisted = resolve;
				}),
		);

		const { useAudioDeviceStore, audioDeviceStoreHydrated } = await loadStore();
		// import 已经返回，此时只能读到同步默认值
		expect(useAudioDeviceStore.getState().audioBitrate).toBe(64000);
		expect(useAudioDeviceStore.getState().selectedAudioInput).toBe("");

		resolvePersisted({
			audioBitrate: 128000,
			selectedAudioInput: "mic-2",
			stereo: true,
		});
		await audioDeviceStoreHydrated;

		const state = useAudioDeviceStore.getState();
		expect(state.audioBitrate).toBe(128000);
		expect(state.selectedAudioInput).toBe("mic-2");
		expect(state.stereo).toBe(true);
	});

	it("hydration 返回前用户已经改过的字段不被持久化值覆盖", async () => {
		let resolvePersisted!: (value: unknown) => void;
		getMock.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolvePersisted = resolve;
				}),
		);

		const { useAudioDeviceStore, audioDeviceStoreHydrated } = await loadStore();
		useAudioDeviceStore.getState().setAudioBitrate(96000);

		resolvePersisted({ audioBitrate: 32000, stereo: true });
		await audioDeviceStoreHydrated;

		const state = useAudioDeviceStore.getState();
		expect(state.audioBitrate).toBe(96000);
		expect(state.stereo).toBe(true);
	});

	it("忽略持久化中的非偏好字段，并把非法枚举/类型回退为默认值", async () => {
		getMock.mockResolvedValue({
			audioBitrate: 999999,
			sampleRate: 123,
			sampleSize: 64,
			inputMode: "bogus",
			stereo: "yes",
			selectedAudioInput: "mic-2",
			deviceLoadError: "stale error",
			audioinputs: [{ deviceId: "stale", label: "stale" }],
		});

		const { useAudioDeviceStore, audioDeviceStoreHydrated } = await loadStore();
		await audioDeviceStoreHydrated;
		const state = useAudioDeviceStore.getState();

		expect(state.audioBitrate).toBe(64000);
		expect(state.sampleRate).toBe(48000);
		expect(state.sampleSize).toBe(16);
		expect(state.inputMode).toBe("voice");
		expect(state.stereo).toBe(false);
		expect(state.selectedAudioInput).toBe("mic-2");
		expect(state.deviceLoadError).toBeNull();
		expect(state.audioinputs).toEqual([]);
	});
});
