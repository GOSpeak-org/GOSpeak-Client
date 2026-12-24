import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteAudioTrackLike } from "@gospeak/sfu-client/types";

const { persistedMemberState, toastError } = vi.hoisted(() => ({
	persistedMemberState: {
		otherMemberState: {} as Record<
			string,
			{ outputVolume: number; isMute: boolean }
		>,
	},
	toastError: vi.fn(),
}));

// 输出设备切换依赖 AudioContext.setSinkId，jsdom 没有；默认按「支持」跑主路径
const { supportsOutputSwitch } = vi.hoisted(() => ({
	supportsOutputSwitch: { value: true },
}));

vi.mock("./engine", () => ({
	supportsAudioOutputSwitch: () => supportsOutputSwitch.value,
}));

type FakeTrack = RemoteAudioTrackLike & {
	setVolume: ReturnType<typeof vi.fn>;
	attach: ReturnType<typeof vi.fn>;
	detach: ReturnType<typeof vi.fn>;
};

type FakeClient = {
	onRemoteAudioTrack: ReturnType<
		typeof vi.fn<
			(cb: (info: { identity: string; track: FakeTrack }) => void) => void
		>
	>;
	onRemoteAudioTrackRemoved: ReturnType<typeof vi.fn>;
	onActiveSpeakers: ReturnType<typeof vi.fn>;
	onLocalSpeakingChange: ReturnType<typeof vi.fn>;
	getExistingRemoteAudioTracks: () => { identity: string; track: FakeTrack }[];
	setAudioOutputDevice: ReturnType<typeof vi.fn>;
	setAudioInputDevice: ReturnType<typeof vi.fn>;
};

const deps = {
	onActiveSpeakers: vi.fn(),
	onLocalSpeaking: vi.fn(),
	/** 宿主 store 的成员音量/静音（测试里用可变对象模拟持久化状态） */
	getMemberAudioState: (identity: string) =>
		persistedMemberState.otherMemberState[identity],
	/** 宿主注入的用户提示 */
	notify: toastError,
};

/**
 * `webAudio: true` 模拟 provider 的 WebAudio 路径——LiveKit 会把附着元素静音；
 * `false` 模拟媒体元素回落路径，元素保持可闻，必须挂进文档才会发声。
 */
function makeTrack({
	webAudio = true,
}: {
	webAudio?: boolean;
} = {}): FakeTrack {
	const element = document.createElement("audio");
	element.muted = webAudio;
	return {
		attach: vi.fn(() => element),
		detach: vi.fn(() => [element]),
		setVolume: vi.fn(),
	} as unknown as FakeTrack;
}

function makeClient(track: FakeTrack): FakeClient {
	return {
		onRemoteAudioTrack: vi.fn(
			(cb: (info: { identity: string; track: FakeTrack }) => void) => {
				cb({ identity: "alice", track });
			},
		),
		onRemoteAudioTrackRemoved: vi.fn(),
		onActiveSpeakers: vi.fn(),
		onLocalSpeakingChange: vi.fn(),
		getExistingRemoteAudioTracks: () => [],
		setAudioOutputDevice: vi.fn(async () => {}),
		setAudioInputDevice: vi.fn(async () => {}),
	};
}

type Mod = typeof import("./playout");
let mod: Mod;

beforeEach(async () => {
	vi.resetModules();
	mod = await import("./playout");
	mod.cleanupAudioHandler();
	persistedMemberState.otherMemberState = {};
	supportsOutputSwitch.value = true;
	toastError.mockClear();
	deps.onActiveSpeakers.mockClear();
	deps.onLocalSpeaking.mockClear();
	document.body.innerHTML = "";
});

describe("remote track playback", () => {
	it("keeps WebAudio playback out of the document", () => {
		const track = makeTrack();

		mod.setupAudioHandler(makeClient(track) as never, deps);

		expect(track.attach).toHaveBeenCalledTimes(1);
		expect(document.body.children).toHaveLength(0);
	});

	it("mounts the media element fallback so it is audible", () => {
		const track = makeTrack({ webAudio: false });

		mod.setupAudioHandler(makeClient(track) as never, deps);

		expect(document.body.children).toHaveLength(1);
		const element = document.body.children[0] as HTMLAudioElement;
		expect(element.tagName).toBe("AUDIO");
		expect(element.autoplay).toBe(true);
		expect(element.style.display).toBe("none");
	});

	it("applies the effective volume on subscribe", () => {
		const track = makeTrack();

		mod.setupAudioHandler(makeClient(track) as never, deps);

		expect(track.setVolume).toHaveBeenCalledWith(1);
	});

	it("detaches the track on unsubscribe", () => {
		const track = makeTrack();
		const client = makeClient(track);
		mod.setupAudioHandler(client as never, deps);

		const removeCb = client.onRemoteAudioTrackRemoved.mock.calls[0][0] as (
			identity: string,
		) => void;
		removeCb("alice");

		expect(track.detach).toHaveBeenCalledTimes(1);
	});

	it("removes the fallback element when the track unsubscribes", () => {
		const track = makeTrack({ webAudio: false });
		const client = makeClient(track);
		mod.setupAudioHandler(client as never, deps);

		const removeCb = client.onRemoteAudioTrackRemoved.mock.calls[0][0] as (
			identity: string,
		) => void;
		removeCb("alice");

		expect(document.body.children).toHaveLength(0);
	});

	it("removes the fallback element on cleanup", () => {
		mod.setupAudioHandler(
			makeClient(makeTrack({ webAudio: false })) as never,
			deps,
		);

		mod.cleanupAudioHandler();

		expect(document.body.children).toHaveLength(0);
	});

	it("detaches the previous track when a new track arrives for the same identity", () => {
		const first = makeTrack({ webAudio: false });
		const second = makeTrack({ webAudio: false });
		const client = makeClient(first);
		mod.setupAudioHandler(client as never, deps);

		const addCb = client.onRemoteAudioTrack.mock.calls[0][0] as (info: {
			identity: string;
			track: FakeTrack;
		}) => void;
		addCb({ identity: "alice", track: second });

		expect(first.detach).toHaveBeenCalledTimes(1);
		expect(document.body.children).toHaveLength(1);
		expect(document.body.children[0]).toBe(second.attach.mock.results[0].value);
	});
});

describe("volume and mute semantics", () => {
	it("server mute zeroes volume and unmute restores it", () => {
		const track = makeTrack();
		mod.setupAudioHandler(makeClient(track) as never, deps);

		mod.setServerMutedByIdentity("alice", true);
		expect(track.setVolume).toHaveBeenLastCalledWith(0);
		mod.setServerMutedByIdentity("alice", false);
		expect(track.setVolume).toHaveBeenLastCalledWith(1);
	});

	it("server mute is independent from personal volume", () => {
		const track = makeTrack();
		mod.setupAudioHandler(makeClient(track) as never, deps);

		mod.setVolumeByIdentity("alice", 0.5);
		mod.setServerMutedByIdentity("alice", true);
		expect(track.setVolume).toHaveBeenLastCalledWith(0);
		mod.setServerMutedByIdentity("alice", false);
		expect(track.setVolume).toHaveBeenLastCalledWith(0.5);
	});

	it("unmuting server mute does not clear personal mute", () => {
		const track = makeTrack();
		mod.setupAudioHandler(makeClient(track) as never, deps);

		mod.setMutedByIdentity("alice", true);
		mod.setServerMutedByIdentity("alice", false);
		expect(track.setVolume).toHaveBeenLastCalledWith(0);
		mod.setMutedByIdentity("alice", false);
		expect(track.setVolume).toHaveBeenLastCalledWith(1);
	});

	it("clamps out-of-range member volume before it reaches the provider", () => {
		const track = makeTrack();
		mod.setupAudioHandler(makeClient(track) as never, deps);

		mod.setVolumeByIdentity("alice", 4);
		expect(track.setVolume).toHaveBeenLastCalledWith(1);

		mod.setVolumeByIdentity("alice", -1);
		expect(track.setVolume).toHaveBeenLastCalledWith(0);
	});

	it("clears server mute state when the remote track unsubscribes", () => {
		const client = makeClient(makeTrack());
		mod.setupAudioHandler(client as never, deps);
		mod.setServerMutedByIdentity("alice", true);

		const removeCb = client.onRemoteAudioTrackRemoved.mock.calls[0][0] as (
			identity: string,
		) => void;
		removeCb("alice");

		// 重连后 join ack 会重新同步禁言：残留的静音态不能把新 track 压成 0
		const revived = makeTrack();
		const subscribeCb = client.onRemoteAudioTrack.mock.calls[0][0] as (info: {
			identity: string;
			track: FakeTrack;
		}) => void;
		subscribeCb({ identity: "alice", track: revived });

		expect(revived.setVolume).toHaveBeenLastCalledWith(1);
	});
});

describe("syncPlayback / syncInputDevice", () => {
	it("pushes the whole playback snapshot in one call", () => {
		const track = makeTrack();
		const client = makeClient(track);
		mod.setupAudioHandler(client as never, deps);

		mod.syncPlayback({
			volume: 0.4,
			muted: true,
			outputDeviceId: "speaker-1",
		});

		expect(track.setVolume).toHaveBeenLastCalledWith(0);
		expect(client.setAudioOutputDevice).toHaveBeenCalledWith("speaker-1");
	});

	it("treats the first input sync as the join baseline", () => {
		const client = makeClient(makeTrack());
		mod.setupAudioHandler(client as never, deps);

		mod.syncInputDevice("mic-a");
		mod.syncInputDevice("mic-a");

		// join 已按当时的选择采集，首次同步不该再重启一次采集
		expect(client.setAudioInputDevice).not.toHaveBeenCalled();
	});

	it("switches the microphone when the device really changes", () => {
		const client = makeClient(makeTrack());
		mod.setupAudioHandler(client as never, deps);

		mod.syncInputDevice("mic-a");
		mod.syncInputDevice("mic-b");

		expect(client.setAudioInputDevice).toHaveBeenCalledTimes(1);
		expect(client.setAudioInputDevice).toHaveBeenCalledWith("mic-b");
	});

	it("re-baselines on the next media session", () => {
		const first = makeClient(makeTrack());
		mod.setupAudioHandler(first as never, deps);
		mod.syncInputDevice("mic-a");
		mod.syncInputDevice("mic-b");

		const second = makeClient(makeTrack());
		mod.setupAudioHandler(second as never, deps);
		mod.syncInputDevice("mic-b");

		expect(second.setAudioInputDevice).not.toHaveBeenCalled();
	});
});

describe("cleanupAudioHandler", () => {
	it("keeps the user's master volume and mute across session teardown", () => {
		const first = makeTrack();
		mod.setupAudioHandler(makeClient(first) as never, deps);
		mod.setMasterVolume(0.4);
		mod.setMasterMuted(true);

		mod.cleanupAudioHandler();

		const second = makeTrack();
		mod.setupAudioHandler(makeClient(second) as never, deps);

		expect(second.setVolume).toHaveBeenCalledWith(0);
	});
});

describe("persisted member state", () => {
	function subscribeWithPersistedState(state: {
		outputVolume: number;
		isMute: boolean;
	}) {
		persistedMemberState.otherMemberState = { alice: state };
		const track = makeTrack();
		mod.setupAudioHandler(makeClient(track) as never, deps);
		return track.setVolume;
	}

	it("applies persisted volume on subscribe", () => {
		const setVolume = subscribeWithPersistedState({
			outputVolume: 40,
			isMute: false,
		});

		expect(setVolume).toHaveBeenCalledTimes(1);
		expect(setVolume).toHaveBeenCalledWith(0.4);
	});

	it("applies persisted mute on subscribe", () => {
		const setVolume = subscribeWithPersistedState({
			outputVolume: 40,
			isMute: true,
		});

		expect(setVolume).toHaveBeenCalledWith(0);
	});

	it("does not override a later immediate volume change", () => {
		const setVolume = subscribeWithPersistedState({
			outputVolume: 40,
			isMute: false,
		});

		mod.setVolumeByIdentity("alice", 0.9);

		expect(setVolume).toHaveBeenLastCalledWith(0.9);
	});
});

describe("setAudioOutputDevice", () => {
	it("delegates the switch to the provider instead of touching media elements", async () => {
		const track = makeTrack();
		const client = makeClient(track);
		mod.setupAudioHandler(client as never, deps);

		mod.setAudioOutputDevice("speaker-1");

		expect(client.setAudioOutputDevice).toHaveBeenCalledWith("speaker-1");
	});

	it("does not talk to the provider in the initial system-default state", () => {
		const track = makeTrack();
		const client = makeClient(track);
		mod.setupAudioHandler(client as never, deps);

		mod.setAudioOutputDevice("");

		expect(client.setAudioOutputDevice).not.toHaveBeenCalled();
	});

	it("replays the choice onto the next media session", () => {
		const first = makeClient(makeTrack());
		mod.setupAudioHandler(first as never, deps);
		mod.setAudioOutputDevice("speaker-1");

		const second = makeClient(makeTrack());
		mod.setupAudioHandler(second as never, deps);

		expect(second.setAudioOutputDevice).toHaveBeenCalledWith("speaker-1");
	});

	it("explains the browser refusal instead of switching silently", async () => {
		const track = makeTrack();
		const client = makeClient(track);
		client.setAudioOutputDevice.mockRejectedValue(
			new Error("cannot switch audio output"),
		);
		mod.setupAudioHandler(client as never, deps);

		mod.setAudioOutputDevice("speaker-1");

		await vi.waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
		expect(toastError).toHaveBeenCalledWith(
			"无法切换到所选输出设备，请检查浏览器音频权限",
		);
	});

	it("stays on the system default when the engine cannot switch output", () => {
		supportsOutputSwitch.value = false;
		const track = makeTrack();
		const client = makeClient(track);
		mod.setupAudioHandler(client as never, deps);

		mod.setAudioOutputDevice("speaker-1");

		expect(client.setAudioOutputDevice).not.toHaveBeenCalled();
	});

	it("does not push the same device twice", () => {
		const track = makeTrack();
		const client = makeClient(track);
		mod.setupAudioHandler(client as never, deps);

		mod.setAudioOutputDevice("speaker-1");
		mod.setAudioOutputDevice("speaker-1");

		expect(client.setAudioOutputDevice).toHaveBeenCalledTimes(1);
	});
});
