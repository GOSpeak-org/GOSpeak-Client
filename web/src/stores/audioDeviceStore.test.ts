import { afterEach, describe, expect, it, vi } from "vitest";

const { getMock, setMock } = vi.hoisted(() => ({
	getMock: vi.fn(),
	setMock: vi.fn(async () => {}),
}));

vi.mock("idb-keyval", () => ({ get: getMock, set: setMock }));
vi.mock("@gospeak/components", () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("../hooks/media", () => ({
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

		const { useAudioDeviceStore } = await loadStore();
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
});
