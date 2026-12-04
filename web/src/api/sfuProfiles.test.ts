import { describe, expect, it } from "vitest";
import * as sfuProfiles from "./sfuProfiles";
import { getSFUEnforcementProfile } from "./sfuProfiles";

describe("SFU enforcement profile is the single capability source", () => {
	it("不再导出布尔能力双轨（SFU_PROVIDER_CAPABILITIES / getSFUProviderCapabilities）", () => {
		expect(Object.keys(sfuProfiles)).not.toContain("SFU_PROVIDER_CAPABILITIES");
		expect(Object.keys(sfuProfiles)).not.toContain(
			"getSFUProviderCapabilities",
		);
	});

	it("livekit 的 serverMute/serverKick level 为 hard", () => {
		const details = getSFUEnforcementProfile("livekit").details;
		expect(details.find((d) => d.key === "serverMute")?.level).toBe("hard");
		expect(details.find((d) => d.key === "serverKick")?.level).toBe("hard");
	});

	it("livekit 的 listRooms/listMembers level 为 hard", () => {
		const details = getSFUEnforcementProfile("livekit").details;
		expect(details.find((d) => d.key === "listRooms")?.level).toBe("hard");
		expect(details.find((d) => d.key === "listMembers")?.level).toBe("hard");
	});

	it("后端能力覆盖通过 level 收敛，而不是布尔标志", () => {
		const profile = getSFUEnforcementProfile("livekit", {
			serverMute: true,
			serverKick: true,
			deleteRoom: true,
			listRooms: true,
			listMembers: true,
			muteLevel: "degraded",
			kickLevel: "soft",
		});
		expect(profile.details.find((d) => d.key === "serverMute")?.level).toBe(
			"degraded",
		);
		expect(profile.details.find((d) => d.key === "serverKick")?.level).toBe(
			"soft",
		);
	});
});
