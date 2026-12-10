import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/stores/voiceChatStore", () => ({
	useVoiceChatStore: { getState: () => ({ otherMemberState: {} }) },
}));

type Mod = typeof import("./index");
let mod: Mod;

const deps = {
	onActiveSpeakers: vi.fn(),
	onLocalSpeaking: vi.fn(),
};

function makeClient(overrides: Record<string, unknown> = {}) {
	return {
		onRemoteAudioTrack: vi.fn(),
		onRemoteAudioTrackRemoved: vi.fn(),
		onActiveSpeakers: vi.fn(),
		onLocalSpeakingChange: vi.fn(),
		getExistingRemoteAudioTracks: vi.fn(() => []),
		setAudioOutputDevice: vi.fn(async () => {}),
		...overrides,
	};
}

beforeEach(async () => {
	vi.resetModules();
	mod = await import("./index");
	mod.cleanupAudioHandler();
	deps.onActiveSpeakers.mockClear();
	deps.onLocalSpeaking.mockClear();
});

describe("setupAudioHandler", () => {
	it("does not rebind when called twice with the same client", () => {
		const client = makeClient();

		mod.setupAudioHandler(client as never, deps);
		mod.setupAudioHandler(client as never, deps);

		expect(client.onRemoteAudioTrack).toHaveBeenCalledTimes(1);
	});

	it("rebinds when the client instance changes", () => {
		const a = makeClient();
		const b = makeClient();

		mod.setupAudioHandler(a as never, deps);
		mod.setupAudioHandler(b as never, deps);

		expect(a.onRemoteAudioTrack).toHaveBeenCalledTimes(1);
		expect(b.onRemoteAudioTrack).toHaveBeenCalledTimes(1);
	});

	it("forwards provider active speakers to the injected sink", () => {
		const client = makeClient();

		mod.setupAudioHandler(client as never, deps);
		const onActiveSpeakers = client.onActiveSpeakers.mock.calls[0][0] as (
			identities: string[],
		) => void;
		onActiveSpeakers(["alice", "bob"]);

		expect(deps.onActiveSpeakers).toHaveBeenCalledWith(["alice", "bob"]);
	});

	it("forwards local speaking to the injected sink", () => {
		const client = makeClient();

		mod.setupAudioHandler(client as never, deps);
		const onLocalSpeaking = client.onLocalSpeakingChange.mock.calls[0][0] as (
			speaking: boolean,
		) => void;
		onLocalSpeaking(true);

		expect(deps.onLocalSpeaking).toHaveBeenCalledWith(true);
	});

	it("ignores speaking events from a client that is no longer bound", () => {
		const stale = makeClient();
		mod.setupAudioHandler(stale as never, deps);
		const staleSpeaking = stale.onLocalSpeakingChange.mock.calls[0][0] as (
			speaking: boolean,
		) => void;

		mod.setupAudioHandler(makeClient() as never, deps);
		deps.onLocalSpeaking.mockClear();
		staleSpeaking(true);

		expect(deps.onLocalSpeaking).not.toHaveBeenCalled();
	});

	it("backfills tracks subscribed before the callback was registered", () => {
		const element = document.createElement("audio");
		// WebAudio 路径：LiveKit 会把附着元素静音，元素不必进文档
		element.muted = true;
		const track = {
			attach: vi.fn(() => element),
			detach: vi.fn(() => [element]),
			setVolume: vi.fn(),
		};
		const client = makeClient({
			getExistingRemoteAudioTracks: vi.fn(() => [{ identity: "alice", track }]),
		});

		mod.setupAudioHandler(client as never, deps);

		expect(track.setVolume).toHaveBeenCalledWith(1);
	});

	it("tolerates providers without local speaking detection", () => {
		const client = makeClient({ onLocalSpeakingChange: undefined });

		expect(() => mod.setupAudioHandler(client as never, deps)).not.toThrow();
	});
});
