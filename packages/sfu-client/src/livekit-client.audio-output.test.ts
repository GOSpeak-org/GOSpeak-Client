import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
	roomOptions: [] as Record<string, unknown>[],
	switchActiveDevice: vi.fn(async (_kind: string, _deviceId: string) => true),
	startAudio: vi.fn(async () => {}),
}));

vi.mock("livekit-client", () => {
	class Room {
		constructor(options: Record<string, unknown>) {
			harness.roomOptions.push(options);
		}
		state = "connected";
		remoteParticipants = new Map();
		localParticipant = {
			setMicrophoneEnabled: async () => {},
			setCameraEnabled: async () => {},
			setScreenShareEnabled: async () => {},
			trackPublications: new Map(),
			getTrackPublication: () => undefined,
		};
		switchActiveDevice(kind: string, deviceId: string) {
			return harness.switchActiveDevice(kind, deviceId);
		}
		startAudio() {
			return harness.startAudio();
		}
		on() {
			return this;
		}
		removeAllListeners() {}
		async disconnect() {}
	}
	return {
		Room,
		RoomEvent: {
			Disconnected: "disconnected",
			Reconnecting: "reconnecting",
			Reconnected: "reconnected",
			ActiveSpeakersChanged: "activeSpeakersChanged",
			TrackSubscribed: "trackSubscribed",
			TrackUnsubscribed: "trackUnsubscribed",
			LocalTrackPublished: "localTrackPublished",
			LocalTrackUnpublished: "localTrackUnpublished",
		},
		LogLevel: { warn: "warn" },
		setLogLevel: () => {},
		DisconnectReason: { DUPLICATE_IDENTITY: "DUPLICATE_IDENTITY" },
		Track: {
			Kind: { Audio: "audio", Video: "video" },
			Source: { ScreenShare: "screen_share" },
		},
		VideoPresets: { h720: { resolution: { width: 1280, height: 720 } } },
	};
});

import { LiveKitSFUClient } from "./livekit-client";

function lastRoomOptions(): Record<string, unknown> {
	return harness.roomOptions.at(-1) ?? {};
}

beforeEach(() => {
	harness.roomOptions = [];
	harness.switchActiveDevice.mockClear();
	harness.switchActiveDevice.mockResolvedValue(true);
	harness.startAudio.mockClear();
	harness.startAudio.mockResolvedValue(undefined);
});

describe("LiveKitSFUClient app-owned audio context", () => {
	it("routes remote audio through the injected AudioContext", () => {
		const audioContext = { state: "running" } as unknown as AudioContext;

		new LiveKitSFUClient({ audioContext });

		expect(lastRoomOptions().webAudioMix).toEqual({ audioContext });
	});

	it("keeps the SDK-owned mixer when the app does not inject a context", () => {
		new LiveKitSFUClient();

		expect(lastRoomOptions().webAudioMix).toBe(true);
	});
});

describe("LiveKitSFUClient.setAudioOutputDevice", () => {
	it("switches every remote audio track to the selected device", async () => {
		const client = new LiveKitSFUClient();

		await client.setAudioOutputDevice?.("speaker-1");

		expect(harness.switchActiveDevice).toHaveBeenCalledWith(
			"audiooutput",
			"speaker-1",
		);
	});

	it("maps the empty device id to the system default", async () => {
		const client = new LiveKitSFUClient();

		await client.setAudioOutputDevice?.("");

		expect(harness.switchActiveDevice).toHaveBeenCalledWith(
			"audiooutput",
			"default",
		);
	});

	it("surfaces the browser rejection so the caller can explain it", async () => {
		harness.switchActiveDevice.mockRejectedValueOnce(
			new Error(
				"cannot switch audio output, the current browser does not support it",
			),
		);
		const client = new LiveKitSFUClient();

		await expect(client.setAudioOutputDevice?.("speaker-1")).rejects.toThrow(
			"does not support it",
		);
	});
});

describe("LiveKitSFUClient.resumeAudio", () => {
	it("unlocks the room audio graph", async () => {
		const client = new LiveKitSFUClient();

		await client.resumeAudio?.();

		expect(harness.startAudio).toHaveBeenCalledTimes(1);
	});

	it("stays silent when the browser still blocks playback", async () => {
		harness.startAudio.mockRejectedValueOnce(new Error("NotAllowedError"));
		const client = new LiveKitSFUClient();

		await expect(client.resumeAudio?.()).resolves.toBeUndefined();
	});
});
