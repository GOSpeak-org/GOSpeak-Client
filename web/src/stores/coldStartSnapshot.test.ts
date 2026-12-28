import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainDetail } from "@gospeak/api-client/domain";
import { COLD_START_SNAPSHOT_KEY } from "@gospeak/api-client/sessionCache";
import type { RoomInfo } from "@gospeak/realtime/types";
import {
	flushColdStartSnapshot,
	forgetColdStartSnapshot,
	readColdStartSnapshot,
	rememberActiveDomain,
	rememberMyDomains,
} from "./coldStartSnapshot";

function domainDetail(uuid: string): DomainDetail {
	return {
		id: 1,
		uuid,
		name: `Domain ${uuid}`,
		icon_url: "",
		description: "",
		owner_uuid: "u-1",
		is_public: false,
		created_at: "2026-01-01T00:00:00Z",
		member_count: 2,
		room_count: 1,
	};
}

function room(name: string, domainUUID: string): RoomInfo {
	return {
		id: 1,
		uuid: `${domainUUID}-${name}`,
		name,
		domain_uuid: domainUUID,
		has_password: false,
		limit: 10,
		members: [],
		count: 0,
	} as RoomInfo;
}

describe("coldStartSnapshot", () => {
	beforeEach(() => {
		forgetColdStartSnapshot();
	});

	it("按用户隔离，只返回属于当前用户的快照", () => {
		rememberMyDomains("u-1", [domainDetail("d-1")]);
		expect(readColdStartSnapshot("u-1")?.myDomains).toHaveLength(1);
		expect(readColdStartSnapshot("u-2")).toBeNull();
		expect(readColdStartSnapshot(undefined)).toBeNull();
	});

	it("flush 后写盘，新模块实例同步读回", async () => {
		rememberMyDomains("u-1", [domainDetail("d-1")]);
		rememberActiveDomain("u-1", {
			uuid: "d-1",
			domain: domainDetail("d-1"),
			rooms: [room("lobby", "d-1")],
			roomLayout: { groups: [], ungrouped_position: 0 },
			members: [],
		});
		flushColdStartSnapshot();

		expect(localStorage.getItem(COLD_START_SNAPSHOT_KEY)).toContain("d-1");
		vi.resetModules();
		const fresh = await import("./coldStartSnapshot");
		const snapshot = fresh.readColdStartSnapshot("u-1");
		expect(snapshot?.myDomains[0]?.uuid).toBe("d-1");
		expect(snapshot?.activeDomain?.rooms?.[0]?.name).toBe("lobby");
		expect(snapshot?.activeDomain?.members).toEqual([]);
	});

	it("members 未加载过时不写入空数组，避免首屏误判为已加载", () => {
		rememberActiveDomain("u-1", { uuid: "d-1" });
		expect(readColdStartSnapshot("u-1")?.activeDomain?.members).toBeUndefined();
		rememberActiveDomain("u-1", { uuid: "d-1", members: [] });
		expect(readColdStartSnapshot("u-1")?.activeDomain?.members).toEqual([]);
	});

	it("切换活动域时丢弃旧域的房子与成员", () => {
		rememberActiveDomain("u-1", {
			uuid: "d-1",
			rooms: [room("lobby", "d-1")],
			members: [],
		});
		rememberActiveDomain("u-1", { uuid: "d-2", rooms: [] });
		const active = readColdStartSnapshot("u-1")?.activeDomain;
		expect(active?.uuid).toBe("d-2");
		expect(active?.rooms).toEqual([]);
		expect(active?.members).toBeUndefined();
	});

	it("换用户写入会整体重置快照", () => {
		rememberMyDomains("u-1", [domainDetail("d-1")]);
		rememberActiveDomain("u-1", { uuid: "d-1", rooms: [room("lobby", "d-1")] });
		rememberMyDomains("u-2", []);
		const snapshot = readColdStartSnapshot("u-2");
		expect(snapshot?.myDomains).toEqual([]);
		expect(snapshot?.activeDomain).toBeUndefined();
		expect(readColdStartSnapshot("u-1")).toBeNull();
	});

	it("损坏或版本不符的持久化数据被丢弃", async () => {
		localStorage.setItem(COLD_START_SNAPSHOT_KEY, "{not json");
		vi.resetModules();
		let fresh = await import("./coldStartSnapshot");
		expect(fresh.readColdStartSnapshot("u-1")).toBeNull();

		localStorage.setItem(
			COLD_START_SNAPSHOT_KEY,
			JSON.stringify({ version: 99, userUUID: "u-1", myDomains: [] }),
		);
		vi.resetModules();
		fresh = await import("./coldStartSnapshot");
		expect(fresh.readColdStartSnapshot("u-1")).toBeNull();
	});

	it("forget 同时清掉内存与持久化", () => {
		rememberMyDomains("u-1", [domainDetail("d-1")]);
		flushColdStartSnapshot();
		forgetColdStartSnapshot();
		expect(localStorage.getItem(COLD_START_SNAPSHOT_KEY)).toBeNull();
		expect(readColdStartSnapshot("u-1")).toBeNull();
	});
});
