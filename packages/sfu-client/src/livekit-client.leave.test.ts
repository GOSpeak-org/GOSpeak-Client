import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
	micRejects: false,
	cameraRejects: false,
	disconnectRejects: false,
	stop: vi.fn(),
	disconnect: vi.fn(),
	publications: new Map<string, { track?: { stop: () => void } }>(),
}));

vi.mock("livekit-client", () => {
	class Room {
		state = "connected";
		remoteParticipants = new Map();
		localParticipant = {
			setMicrophoneEnabled: async (enabled: boolean) => {
				if (!enabled && harness.micRejects) throw new Error("mic unplugged");
			},
			setCameraEnabled: async (enabled: boolean) => {
				if (!enabled && harness.cameraRejects) {
					throw new Error("camera unplugged");
				}
			},
			setScreenShareEnabled: async () => {},
			trackPublications: harness.publications,
			getTrackPublication: () => undefined,
		};
		on() {
			return this;
		}
		removeAllListeners() {}
		async disconnect() {
			harness.disconnect();
			if (harness.disconnectRejects) throw new Error("socket gone");
		}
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

beforeEach(() => {
	harness.micRejects = false;
	harness.cameraRejects = false;
	harness.disconnectRejects = false;
	harness.stop.mockClear();
	harness.disconnect.mockClear();
	harness.publications = new Map([["mic", { track: { stop: harness.stop } }]]);
	vi.restoreAllMocks();
});

describe("LiveKitSFUClient.leaveRoom cleanup", () => {
	it("stops local tracks and disconnects on the happy path", async () => {
		const client = new LiveKitSFUClient();
		await client.leaveRoom();

		expect(harness.stop).toHaveBeenCalledTimes(1);
		expect(harness.disconnect).toHaveBeenCalledTimes(1);
	});

	it("still stops tracks and disconnects when disabling the microphone throws", async () => {
		harness.micRejects = true;
		const client = new LiveKitSFUClient();

		await expect(client.leaveRoom()).resolves.toBeUndefined();

		expect(harness.stop).toHaveBeenCalledTimes(1);
		expect(harness.disconnect).toHaveBeenCalledTimes(1);
	});

	it("still stops tracks and disconnects when disabling the camera throws", async () => {
		harness.cameraRejects = true;
		const client = new LiveKitSFUClient();

		await expect(client.leaveRoom()).resolves.toBeUndefined();

		expect(harness.stop).toHaveBeenCalledTimes(1);
		expect(harness.disconnect).toHaveBeenCalledTimes(1);
	});

	it("does not reject the leave promise when disconnect itself fails", async () => {
		harness.disconnectRejects = true;
		const client = new LiveKitSFUClient();

		// 调用方是 void leaveRoom()：disconnect 抛错也不能变成未处理拒绝
		await expect(client.leaveRoom()).resolves.toBeUndefined();

		expect(harness.stop).toHaveBeenCalledTimes(1);
		expect(harness.disconnect).toHaveBeenCalledTimes(1);
	});

	it("still disconnects and reports the failure when stopping a track throws", async () => {
		harness.publications = new Map([
			[
				"mic",
				{
					track: {
						stop: () => {
							throw new Error("track already disposed");
						},
					},
				},
			],
		]);
		const consoleError = vi
			.spyOn(console, "error")
			.mockImplementation(() => {});
		const client = new LiveKitSFUClient();

		await expect(client.leaveRoom()).resolves.toBeUndefined();

		expect(harness.disconnect).toHaveBeenCalledTimes(1);
		expect(consoleError).toHaveBeenCalledWith(
			"[sfu] leave cleanup failed",
			expect.objectContaining({ step: "track.stop" }),
		);
	});

	it("is idempotent", async () => {
		const client = new LiveKitSFUClient();
		await client.leaveRoom();
		await client.leaveRoom();

		expect(harness.disconnect).toHaveBeenCalledTimes(1);
	});
});
