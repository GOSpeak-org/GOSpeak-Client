import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeContext = {
	state: AudioContextState;
	resume: ReturnType<typeof vi.fn>;
};

/** AudioContext.state 是只读属性，测试里靠假实现改写。 */
function setContextState(ctx: AudioContext, state: AudioContextState): void {
	(ctx as unknown as { state: AudioContextState }).state = state;
}

const harness = vi.hoisted(() => ({
	instances: [] as FakeContext[],
	resumeRejects: false,
}));

class FakeAudioContext implements FakeContext {
	state: AudioContextState = "suspended";
	resume = vi.fn(async () => {
		if (harness.resumeRejects) throw new Error("NotAllowedError");
		this.state = "running";
	});
	constructor() {
		harness.instances.push(this as unknown as FakeContext);
	}
}

async function loadEngine() {
	return await import("./engine");
}

beforeEach(() => {
	vi.resetModules();
	harness.instances = [];
	harness.resumeRejects = false;
	vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("getAudioContext", () => {
	it("returns the app-wide single context", async () => {
		const { getAudioContext } = await loadEngine();

		expect(getAudioContext()).toBe(getAudioContext());
		expect(harness.instances).toHaveLength(1);
	});
});

describe("resumeAudio", () => {
	it("resumes a suspended context", async () => {
		const { getAudioContext, resumeAudio } = await loadEngine();
		const ctx = getAudioContext();

		await resumeAudio();

		expect(ctx.resume).toHaveBeenCalledTimes(1);
	});

	it("is a no-op once the context is running", async () => {
		const { getAudioContext, resumeAudio } = await loadEngine();
		const ctx = getAudioContext();
		setContextState(ctx, "running");

		await resumeAudio();

		expect(ctx.resume).not.toHaveBeenCalled();
	});

	it("swallows the autoplay rejection so a later gesture can retry", async () => {
		harness.resumeRejects = true;
		const { resumeAudio } = await loadEngine();

		await expect(resumeAudio()).resolves.toBeUndefined();
	});
});

describe("supportsAudioOutputSwitch", () => {
	it("reports the engine capability from the AudioContext prototype", async () => {
		const { supportsAudioOutputSwitch } = await loadEngine();

		expect(supportsAudioOutputSwitch()).toBe(
			"setSinkId" in
				(AudioContext as unknown as { prototype: object }).prototype,
		);
	});

	it("is false when the engine cannot route output devices", async () => {
		vi.unstubAllGlobals();
		vi.stubGlobal("AudioContext", class {});
		const { supportsAudioOutputSwitch } = await loadEngine();

		expect(supportsAudioOutputSwitch()).toBe(false);
	});
});

describe("installAudioUnlock", () => {
	it("unlocks the context on the first pointer gesture and detaches itself", async () => {
		const { getAudioContext, installAudioUnlock } = await loadEngine();
		const ctx = getAudioContext();
		const uninstall = installAudioUnlock();

		window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
		await vi.waitFor(() => expect(ctx.resume).toHaveBeenCalledTimes(1));

		window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
		await Promise.resolve();
		expect(ctx.resume).toHaveBeenCalledTimes(1);

		uninstall();
	});

	it("stays armed while the browser still blocks playback", async () => {
		harness.resumeRejects = true;
		const { getAudioContext, installAudioUnlock } = await loadEngine();
		const ctx = getAudioContext();
		const uninstall = installAudioUnlock();

		window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
		await vi.waitFor(() => expect(ctx.resume).toHaveBeenCalledTimes(1));

		window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
		await vi.waitFor(() => expect(ctx.resume).toHaveBeenCalledTimes(2));

		uninstall();
	});

	it("also accepts a keyboard gesture", async () => {
		const { getAudioContext, installAudioUnlock } = await loadEngine();
		const ctx = getAudioContext();
		const uninstall = installAudioUnlock();

		window.dispatchEvent(new Event("keydown"));

		await vi.waitFor(() => expect(ctx.resume).toHaveBeenCalledTimes(1));
		uninstall();
	});

	it("stops listening after the returned disposer runs", async () => {
		const { getAudioContext, installAudioUnlock } = await loadEngine();
		const ctx = getAudioContext();
		const uninstall = installAudioUnlock();
		uninstall();

		window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
		await Promise.resolve();

		expect(ctx.resume).not.toHaveBeenCalled();
	});
});
