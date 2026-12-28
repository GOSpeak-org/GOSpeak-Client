import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainDetail, DomainMember } from "@gospeak/api-client/domain";
import { COLD_START_SNAPSHOT_KEY } from "@gospeak/api-client/sessionCache";
import type { RoomInfo } from "@gospeak/realtime/types";

const mocks = vi.hoisted(() => ({
	getMyDomainsDetailed: vi.fn(),
	domainMembers: vi.fn(),
}));

vi.mock("@gospeak/components", () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@gospeak/api-client/domain", () => ({
	getMyDomainsDetailed: mocks.getMyDomainsDetailed,
	getDomain: vi.fn(),
	domainMembers: mocks.domainMembers,
	myDomainPermissions: vi.fn(async () => ({ permissions: [] })),
	leaveDomain: vi.fn(),
	deleteDomain: vi.fn(),
}));
vi.mock("@/socket/transport", () => ({
	getSocket: () => ({}),
	onConnected: vi.fn(),
	signalEmit: vi.fn(),
	waitForConnected: vi.fn(),
}));

const USER = {
	id: 1,
	uuid: "u-1",
	name: "tester",
	display_name: "Tester",
	avatar: "",
	role: "user",
};

function detail(uuid: string, name = `Domain ${uuid}`): DomainDetail {
	return {
		id: 1,
		uuid,
		name,
		icon_url: "",
		description: "",
		owner_uuid: "u-1",
		is_public: false,
		created_at: "2026-01-01T00:00:00Z",
		member_count: 2,
		room_count: 1,
	};
}

function member(): DomainMember {
	return {
		id: 1,
		domain_uuid: "d-1",
		user_uuid: "u-1",
		role_name: "owner",
		joined_at: "2026-01-01T00:00:00Z",
		name: "tester",
		display_name: "Tester",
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

/** 写入快照后模拟一次「重新打开页面」：模块重新求值，必须从 localStorage 同步回填。 */
async function seedAndReload(options: {
	activeDomain?: string;
	rooms?: RoomInfo[];
	layout?: {
		groups: { uuid: string; name: string; sort_order: number }[];
		ungrouped_position: number;
	};
	members?: DomainMember[];
}) {
	localStorage.setItem("user", JSON.stringify(USER));
	localStorage.setItem("gospeak_last_domain", "d-1");
	vi.resetModules();
	const snapshot = await import("./coldStartSnapshot");
	snapshot.forgetColdStartSnapshot();
	snapshot.rememberMyDomains("u-1", [detail("d-1"), detail("d-2")]);
	if (options.activeDomain) {
		snapshot.rememberActiveDomain("u-1", {
			uuid: options.activeDomain,
			domain: detail(options.activeDomain),
			...(options.rooms !== undefined && { rooms: options.rooms }),
			...(options.layout !== undefined && { roomLayout: options.layout }),
			...(options.members !== undefined && { members: options.members }),
		});
	}
	snapshot.flushColdStartSnapshot();
	vi.resetModules();
	return { snapshot: await import("./coldStartSnapshot") };
}

beforeEach(() => {
	localStorage.clear();
	localStorage.setItem("gospeak-locale", "zh-CN");
	mocks.getMyDomainsDetailed.mockReset();
	mocks.domainMembers.mockReset();
});

describe("冷启动快照回填", () => {
	it("域列表 / 当前域详情 / 成员同步回填，不等待网络", async () => {
		await seedAndReload({
			activeDomain: "d-1",
			members: [member()],
		});
		const { useDomainStore } = await import("./domainStore");
		const state = useDomainStore.getState();

		expect(state.myDomainUUIDs).toEqual(["d-1", "d-2"]);
		expect(state.myDomainDetails).toHaveLength(2);
		expect(state.domainCache["d-1"]?.name).toBe("Domain d-1");
		expect(state.currentDomainUUID).toBe("d-1");
		expect(state.memberCache["d-1"]).toEqual([member()]);
		// 快照成员仍需一次网络确认
		expect(state.memberStale["d-1"]).toBe(true);
	});

	it("快照成员刷新成功后清除 stale", async () => {
		await seedAndReload({ activeDomain: "d-1", members: [member()] });
		const { domainStore, useDomainStore } = await import("./domainStore");
		const fresh = [
			member(),
			{ ...member(), id: 2, user_uuid: "u-2", name: "new" },
		];
		mocks.domainMembers.mockResolvedValue(fresh);

		await domainStore.loadMembers("d-1");

		expect(useDomainStore.getState().memberCache["d-1"]).toEqual(fresh);
		expect(useDomainStore.getState().memberStale["d-1"]).toBe(false);
	});

	it("域列表网络刷新失败时保留快照列表，不清空", async () => {
		await seedAndReload({ activeDomain: "d-1", members: [member()] });
		const { domainStore } = await import("./domainStore");
		mocks.getMyDomainsDetailed.mockRejectedValue(new Error("offline"));

		await domainStore.loadMyDomains().catch(() => {});

		expect(domainStore.state.myDomainUUIDs).toEqual(["d-1", "d-2"]);
		expect(domainStore.state.myDomainDetails).toHaveLength(2);
		expect(domainStore.state.loading).toBe(false);
	});

	it("当前域房间与布局同步回填，只保留当前域", async () => {
		const layout = {
			groups: [{ uuid: "g-1", name: "Group", sort_order: 0 }],
			ungrouped_position: 1,
		};
		await seedAndReload({
			activeDomain: "d-1",
			rooms: [room("lobby", "d-1"), room("foreign", "d-2")],
			layout,
		});
		const { useSocketStore } = await import("./socketStore");
		const state = useSocketStore.getState();

		expect(state.rooms.map((r) => r.name)).toEqual(["lobby"]);
		expect(state.roomLayout).toEqual(layout);
	});

	it("上次所在域与快照当前域不一致时不回填房间", async () => {
		await seedAndReload({
			activeDomain: "d-2",
			rooms: [room("other", "d-2")],
		});
		const { useSocketStore } = await import("./socketStore");
		expect(useSocketStore.getState().rooms).toEqual([]);
	});

	it("setRooms 只把当前域房间写回快照", async () => {
		const { snapshot } = await seedAndReload({
			activeDomain: "d-1",
			rooms: [],
		});
		const { setRooms } = await import("./socketStore");
		setRooms([room("lobby", "d-1"), room("foreign", "d-2")]);
		snapshot.flushColdStartSnapshot();

		const saved = JSON.parse(
			localStorage.getItem(COLD_START_SNAPSHOT_KEY) ?? "null",
		);
		expect(saved.activeDomain.uuid).toBe("d-1");
		expect(saved.activeDomain.rooms.map((r: RoomInfo) => r.name)).toEqual([
			"lobby",
		]);
	});
});
