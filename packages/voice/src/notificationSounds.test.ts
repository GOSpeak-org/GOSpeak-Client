import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeParam = {
	setValueAtTime: ReturnType<typeof vi.fn>;
	exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
};

type FakeOscillator = {
	type: OscillatorType;
	frequency: FakeParam;
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
	start: ReturnType<typeof vi.fn>;
	stop: ReturnType<typeof vi.fn>;
	onended: (() => void) | null;
};

type FakeGain = {
	gain: FakeParam;
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
};

const harness = vi.hoisted(() => ({
	context: null as unknown,
	oscillators: [] as FakeOscillator[],
	gains: [] as FakeGain[],
	resume: vi.fn(async () => {}),
	currentTime: 5,
	state: "running" as AudioContextState,
}));

function makeParam(): FakeParam {
	return {
		setValueAtTime: vi.fn(),
		exponentialRampToValueAtTime: vi.fn(),
	};
}

class FakeAudioContext {
	get currentTime() {
		return harness.currentTime;
	}
	get state() {
		return harness.state;
	}
	resume = harness.resume;
	destination = { id: "destination" };
	createOscillator(): FakeOscillator {
		const osc: FakeOscillator = {
			type: "sine",
			frequency: makeParam(),
			connect: vi.fn(),
			disconnect: vi.fn(),
			start: vi.fn(),
			stop: vi.fn(),
			onended: null,
		};
		harness.oscillators.push(osc);
		return osc;
	}
	createGain(): FakeGain {
		const gain: FakeGain = {
			gain: makeParam(),
			connect: vi.fn(),
			disconnect: vi.fn(),
		};
		harness.gains.push(gain);
		return gain;
	}
}

async function loadModule() {
	const engine = await import("./engine");
	const sounds = await import("./notificationSounds");
	return { engine, sounds };
}

beforeEach(() => {
	vi.resetModules();
	harness.oscillators = [];
	harness.gains = [];
	harness.resume.mockClear();
	harness.currentTime = 5;
	harness.state = "running";
	vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("playJoinSound", () => {
	it("plays two rising tones on precise audio-clock offsets", async () => {
		const { sounds, engine } = await loadModule();

		sounds.playJoinSound();

		expect(engine.getAudioContext()).toBeInstanceOf(FakeAudioContext);
		expect(harness.oscillators).toHaveLength(2);
		expect(harness.oscillators.map((o) => o.type)).toEqual(["sine", "sine"]);
		expect(
			harness.oscillators[0].frequency.setValueAtTime,
		).toHaveBeenCalledWith(523, 5);
		expect(
			harness.oscillators[1].frequency.setValueAtTime,
		).toHaveBeenCalledWith(659, 5 + 0.08);
		expect(harness.oscillators[0].start).toHaveBeenCalledWith(5);
		expect(harness.oscillators[1].start).toHaveBeenCalledWith(5 + 0.08);
	});

	it("routes every tone through its own gain into the shared destination", async () => {
		const { sounds } = await loadModule();

		sounds.playJoinSound();

		expect(harness.gains).toHaveLength(2);
		for (const [index, osc] of harness.oscillators.entries()) {
			const gain = harness.gains[index];
			expect(osc.connect).toHaveBeenCalledWith(gain);
			expect(gain.connect).toHaveBeenCalledWith({ id: "destination" });
		}
	});

	it("disconnects the nodes once the tone ends", async () => {
		const { sounds } = await loadModule();

		sounds.playJoinSound();
		harness.oscillators[0].onended?.();

		expect(harness.oscillators[0].disconnect).toHaveBeenCalledTimes(1);
		expect(harness.gains[0].disconnect).toHaveBeenCalledTimes(1);
	});
});

describe("playLeaveSound", () => {
	it("plays two falling triangle tones", async () => {
		const { sounds } = await loadModule();

		sounds.playLeaveSound();

		expect(harness.oscillators.map((o) => o.type)).toEqual([
			"triangle",
			"triangle",
		]);
		expect(
			harness.oscillators[0].frequency.setValueAtTime,
		).toHaveBeenCalledWith(440, 5);
		expect(
			harness.oscillators[1].frequency.setValueAtTime,
		).toHaveBeenCalledWith(349, 5 + 0.1);
	});
});

describe("setNotificationSoundEnabled", () => {
	it("silences every sound without building audio nodes", async () => {
		const { sounds } = await loadModule();

		sounds.setNotificationSoundEnabled(false);
		sounds.playJoinSound();
		sounds.playLeaveSound();

		expect(harness.oscillators).toHaveLength(0);
	});

	it("resumes the shared context before scheduling", async () => {
		harness.state = "suspended";
		const { sounds } = await loadModule();

		sounds.playJoinSound();

		expect(harness.resume).toHaveBeenCalledTimes(1);
	});
});
