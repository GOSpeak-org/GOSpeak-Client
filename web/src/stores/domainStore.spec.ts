import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
	Domain,
	DomainDetail,
	DomainMember,
} from "@gospeak/api-client/domain";
import { createDomainStore } from "./domainStore";

const {
	getMyDomainsDetailedMock,
	getDomainMock,
	domainMembersMock,
	myDomainPermissionsMock,
	leaveDomainMock,
	deleteDomainMock,
} = vi.hoisted(() => ({
	getMyDomainsDetailedMock: vi.fn(),
	getDomainMock: vi.fn(),
	domainMembersMock: vi.fn(),
	myDomainPermissionsMock: vi.fn(),
	leaveDomainMock: vi.fn(),
	deleteDomainMock: vi.fn(),
}));

vi.mock("@gospeak/components", () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@gospeak/api-client/domain", () => ({
	getMyDomainsDetailed: getMyDomainsDetailedMock,
	getDomain: getDomainMock,
	domainMembers: domainMembersMock,
	myDomainPermissions: myDomainPermissionsMock,
	leaveDomain: leaveDomainMock,
	deleteDomain: deleteDomainMock,
}));

function makeDomain(overrides: Partial<Domain> = {}): Domain {
	return {
		id: 1,
		uuid: "g-1",
		name: "Test Domain",
		icon_url: "",
		description: "",
		owner_uuid: "u-1",
		is_public: false,
		created_at: "2026-01-01T00:00:00Z",
		...overrides,
	};
}

function makeDetail(overrides: Partial<DomainDetail> = {}): DomainDetail {
	return { ...makeDomain(), member_count: 1, room_count: 1, ...overrides };
}

function makeMembers(): DomainMember[] {
	return [
		{
			id: 1,
			domain_uuid: "g-1",
			user_uuid: "u-1",
			role_name: "owner",
			joined_at: "2026-01-01T00:00:00Z",
			name: "owner-name",
			display_name: "Owner",
		},
		{
			id: 2,
			domain_uuid: "g-1",
			user_uuid: "u-2",
			role_name: "member",
			joined_at: "2026-01-02T00:00:00Z",
			name: "member-name",
			display_name: "Member",
		},
	];
}

function deferred<T>() {
	let resolve!: (value: T | PromiseLike<T>) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

describe("domainStore", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("adds a domain so UUID, cache, and current domain are immediately readable", () => {
		const store = createDomainStore();
		const domain = makeDomain();

		store.addDomain(domain);
		store.setCurrentDomain(domain.uuid);

		expect(store.state.myDomainUUIDs).toContain(domain.uuid);
		expect(store.state.domainCache[domain.uuid]).toEqual(domain);
		expect(store.state.currentDomainUUID).toBe(domain.uuid);
	});

	it("removes a domain from ids and caches after leave or delete", async () => {
		const store = createDomainStore();
		const domain = makeDomain({ uuid: "g-1" });

		store.addDomain(domain);
		store.setCurrentDomain("g-1");
		store.removeDomain("g-1");

		expect(store.state.myDomainUUIDs).not.toContain("g-1");
		expect(store.state.domainCache["g-1"]).toBeUndefined();
		expect(store.state.memberCache["g-1"]).toBeUndefined();
		expect(store.state.currentDomainUUID).toBeNull();
	});

	it("clears domain caches after a successful leave API call", async () => {
		const store = createDomainStore();
		const domain = makeDomain();
		store.addDomain(domain);
		store.setMemberCache(domain.uuid, makeMembers());
		store.setCurrentDomain(domain.uuid);
		leaveDomainMock.mockResolvedValue(undefined);

		await store.leaveAndClear(domain.uuid);

		expect(leaveDomainMock).toHaveBeenCalledWith(domain.uuid);
		expect(store.state.myDomainUUIDs).not.toContain(domain.uuid);
		expect(store.state.domainCache[domain.uuid]).toBeUndefined();
		expect(store.state.memberCache[domain.uuid]).toBeUndefined();
		expect(store.state.currentDomainUUID).toBeNull();
	});

	it("keeps caches and current domain when leave API fails", async () => {
		const store = createDomainStore();
		const domain = makeDomain();
		const members = makeMembers();
		store.addDomain(domain);
		store.setMemberCache(domain.uuid, members);
		store.setCurrentDomain(domain.uuid);
		leaveDomainMock.mockRejectedValueOnce(new Error("network"));

		await expect(store.leaveAndClear(domain.uuid)).rejects.toThrow("network");

		expect(store.state.myDomainUUIDs).toContain(domain.uuid);
		expect(store.state.domainCache[domain.uuid]).toEqual(domain);
		expect(store.state.memberCache[domain.uuid]).toEqual(members);
		expect(store.state.currentDomainUUID).toBe(domain.uuid);
	});

	it("clears domain caches after a successful delete API call", async () => {
		const store = createDomainStore();
		const domain = makeDomain();
		store.addDomain(domain);
		store.setMemberCache(domain.uuid, makeMembers());
		store.setCurrentDomain(domain.uuid);
		deleteDomainMock.mockResolvedValue(undefined);

		await store.deleteAndClear(domain.uuid);

		expect(deleteDomainMock).toHaveBeenCalledWith(domain.uuid);
		expect(store.state.myDomainUUIDs).not.toContain(domain.uuid);
		expect(store.state.domainCache[domain.uuid]).toBeUndefined();
		expect(store.state.memberCache[domain.uuid]).toBeUndefined();
		expect(store.state.currentDomainUUID).toBeNull();
	});

	it("keeps caches and current domain when delete API fails", async () => {
		const store = createDomainStore();
		const domain = makeDomain();
		const members = makeMembers();
		store.addDomain(domain);
		store.setMemberCache(domain.uuid, members);
		store.setCurrentDomain(domain.uuid);
		deleteDomainMock.mockRejectedValueOnce(new Error("network"));

		await expect(store.deleteAndClear(domain.uuid)).rejects.toThrow("network");

		expect(store.state.myDomainUUIDs).toContain(domain.uuid);
		expect(store.state.domainCache[domain.uuid]).toEqual(domain);
		expect(store.state.memberCache[domain.uuid]).toEqual(members);
		expect(store.state.currentDomainUUID).toBe(domain.uuid);
	});

	it("keeps a failed member refresh retryable", async () => {
		domainMembersMock.mockRejectedValueOnce(new Error("network"));
		const store = createDomainStore();

		await expect(store.loadMembers("g-1")).rejects.toThrow("network");
		expect(store.state.memberLoading["g-1"]).toBe(false);
		expect(store.state.memberErrors["g-1"]).toBe("network");
	});

	it("caches members after a successful refresh", async () => {
		const members = makeMembers();
		domainMembersMock.mockResolvedValue(members);
		const store = createDomainStore();

		await store.loadMembers("g-1");

		expect(store.state.memberCache["g-1"]).toEqual(members);
		expect(store.state.memberLoading["g-1"]).toBe(false);
		expect(store.state.memberErrors["g-1"]).toBeNull();
	});

	it("keeps the previous member cache and allows a retry after failure", async () => {
		const members = makeMembers();
		domainMembersMock.mockResolvedValueOnce(members);
		const store = createDomainStore();

		await store.loadMembers("g-1");
		domainMembersMock.mockRejectedValueOnce(new Error("network"));
		await expect(store.loadMembers("g-1")).rejects.toThrow("network");

		expect(store.state.memberCache["g-1"]).toEqual(members);
		expect(store.state.memberErrors["g-1"]).toBe("network");

		const refreshed = [
			...members,
			{
				id: 3,
				domain_uuid: "g-1",
				user_uuid: "u-3",
				role_name: "member",
				joined_at: "2026-01-03T00:00:00Z",
				name: "newcomer-name",
				display_name: "Newcomer",
			},
		];
		domainMembersMock.mockResolvedValueOnce(refreshed);
		await store.loadMembers("g-1");

		expect(store.state.memberCache["g-1"]).toEqual(refreshed);
		expect(store.state.memberErrors["g-1"]).toBeNull();
	});

	it("loads a domain into the cache when missing", async () => {
		const domain = makeDomain();
		getDomainMock.mockResolvedValue(domain);
		const store = createDomainStore();

		await store.ensureDomainLoaded("g-1");

		expect(store.state.domainCache["g-1"]).toEqual(domain);
		expect(store.state.domainLoading["g-1"]).toBe(false);
		expect(store.state.domainErrors["g-1"]).toBeNull();
	});

	it("activates a domain by UUID and loads its members", async () => {
		const domain = makeDomain();
		const members = makeMembers();
		getDomainMock.mockResolvedValue(domain);
		domainMembersMock.mockResolvedValue(members);
		const store = createDomainStore();

		store.activateDomain("g-1");

		expect(store.state.currentDomainUUID).toBe("g-1");
		await vi.waitFor(() => {
			expect(store.state.domainCache["g-1"]).toEqual(domain);
			expect(store.state.memberCache["g-1"]).toEqual(members);
		});
	});

	it("reports a domain load failure without blocking retry", async () => {
		getDomainMock.mockRejectedValueOnce(new Error("network"));
		const store = createDomainStore();

		await expect(store.ensureDomainLoaded("g-1")).rejects.toThrow("network");
		expect(store.state.domainLoading["g-1"]).toBe(false);
		expect(store.state.domainErrors["g-1"]).toBe("network");
	});

	it("loads my domain UUIDs and resets global loading", async () => {
		getMyDomainsDetailedMock.mockResolvedValue([
			makeDetail({ uuid: "g-1" }),
			makeDetail({ uuid: "g-2" }),
		]);
		const store = createDomainStore();

		const promise = store.loadMyDomains();
		expect(store.state.loading).toBe(true);
		await promise;

		expect(store.state.myDomainUUIDs).toEqual(["g-1", "g-2"]);
		expect(store.state.loading).toBe(false);
	});

	it("keeps loading true until the newest overlapping loadMyDomains resolves", async () => {
		const first = deferred<DomainDetail[]>();
		const second = deferred<DomainDetail[]>();
		getMyDomainsDetailedMock
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(second.promise);
		const store = createDomainStore();

		const firstPromise = store.loadMyDomains();
		const secondPromise = store.loadMyDomains();
		expect(store.state.loading).toBe(true);

		first.resolve([makeDetail({ uuid: "g-1" })]);
		await firstPromise;
		expect(store.state.loading).toBe(true);

		second.resolve([makeDetail({ uuid: "g-1" }), makeDetail({ uuid: "g-2" })]);
		await secondPromise;
		expect(store.state.myDomainUUIDs).toEqual(["g-1", "g-2"]);
		expect(store.state.loading).toBe(false);
	});

	it("ensureMyDomainsLoaded 并发调用共享同一个在途请求", async () => {
		const pending = deferred<DomainDetail[]>();
		getMyDomainsDetailedMock.mockReturnValueOnce(pending.promise);
		const store = createDomainStore();

		const first = store.ensureMyDomainsLoaded();
		const second = store.ensureMyDomainsLoaded();
		expect(getMyDomainsDetailedMock).toHaveBeenCalledTimes(1);

		pending.resolve([makeDetail({ uuid: "g-1" })]);
		await Promise.all([first, second]);
		expect(store.state.myDomainUUIDs).toEqual(["g-1"]);
		expect(store.state.loading).toBe(false);
	});

	it("ensureMyDomainsLoaded 短窗内复用结果，loadMyDomains 仍强制刷新", async () => {
		getMyDomainsDetailedMock.mockResolvedValue([makeDetail({ uuid: "g-1" })]);
		const store = createDomainStore();

		await store.ensureMyDomainsLoaded();
		await store.ensureMyDomainsLoaded();
		expect(getMyDomainsDetailedMock).toHaveBeenCalledTimes(1);

		await store.loadMyDomains();
		expect(getMyDomainsDetailedMock).toHaveBeenCalledTimes(2);
	});

	it("ensureMyDomainsLoaded 成功加载后不再因时间窗口过期重复请求", async () => {
		getMyDomainsDetailedMock.mockResolvedValue([makeDetail({ uuid: "g-1" })]);
		const store = createDomainStore();
		await store.ensureMyDomainsLoaded();

		const nowSpy = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
		try {
			await store.ensureMyDomainsLoaded();
		} finally {
			nowSpy.mockRestore();
		}

		expect(getMyDomainsDetailedMock).toHaveBeenCalledTimes(1);
	});

	it("已有快照时后台刷新不把 loading 置为 true", async () => {
		getMyDomainsDetailedMock.mockResolvedValueOnce([
			makeDetail({ uuid: "g-1" }),
		]);
		const store = createDomainStore();
		await store.loadMyDomains();

		const pending = deferred<DomainDetail[]>();
		getMyDomainsDetailedMock.mockReturnValueOnce(pending.promise);
		const refresh = store.loadMyDomains();
		expect(store.state.loading).toBe(false);

		pending.resolve([makeDetail({ uuid: "g-1" })]);
		await refresh;
		expect(store.state.loading).toBe(false);
	});

	it("ensureMyDomainsLoaded 失败不缓存，下一次会重新请求", async () => {
		getMyDomainsDetailedMock
			.mockRejectedValueOnce(new Error("network"))
			.mockResolvedValueOnce([makeDetail({ uuid: "g-1" })]);
		const store = createDomainStore();
		const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

		await expect(store.ensureMyDomainsLoaded()).rejects.toThrow("network");
		await store.ensureMyDomainsLoaded();

		expect(getMyDomainsDetailedMock).toHaveBeenCalledTimes(2);
		expect(store.state.myDomainUUIDs).toEqual(["g-1"]);
		errorSpy.mockRestore();
	});

	it("resets global loading when loadMyDomains fails", async () => {
		getMyDomainsDetailedMock.mockRejectedValue(new Error("network"));
		const store = createDomainStore();

		await expect(store.loadMyDomains()).rejects.toThrow("network");
		expect(store.state.loading).toBe(false);
	});

	it("updates an existing domain cache in place", () => {
		const store = createDomainStore();
		const domain = makeDomain();
		store.addDomain(domain);

		const updated = makeDomain({ name: "Updated Domain" });
		store.updateCachedDomain(updated);

		expect(store.state.domainCache["g-1"]).toEqual(updated);
	});

	it("does not repopulate domain cache when a load resolves after removal", async () => {
		const { promise, resolve } = deferred<Domain>();
		getDomainMock.mockReturnValueOnce(promise);
		const store = createDomainStore();

		const loading = store.ensureDomainLoaded("g-1");
		store.removeDomain("g-1");
		resolve(makeDomain({ name: "Stale Domain" }));
		await loading;

		expect(store.state.domainCache["g-1"]).toBeUndefined();
		expect(store.state.domainLoading["g-1"]).toBeUndefined();
		expect(store.state.domainErrors["g-1"]).toBeUndefined();
	});

	it("does not let a stale domain load overwrite a fresh re-add", async () => {
		const { promise, resolve } = deferred<Domain>();
		getDomainMock.mockReturnValueOnce(promise);
		const store = createDomainStore();

		const loading = store.ensureDomainLoaded("g-1");
		store.removeDomain("g-1");
		const fresh = makeDomain({ name: "Fresh Domain" });
		store.addDomain(fresh);
		resolve(makeDomain({ name: "Stale Domain" }));
		await loading;

		expect(store.state.domainCache["g-1"]).toEqual(fresh);
		expect(store.state.myDomainUUIDs).toEqual(["g-1"]);
	});

	it("does not repopulate member cache when a load resolves after removal", async () => {
		const { promise, resolve } = deferred<DomainMember[]>();
		domainMembersMock.mockReturnValueOnce(promise);
		const store = createDomainStore();

		const loading = store.loadMembers("g-1");
		store.removeDomain("g-1");
		resolve(makeMembers());
		await loading;

		expect(store.state.memberCache["g-1"]).toBeUndefined();
		expect(store.state.memberLoading["g-1"]).toBeUndefined();
		expect(store.state.memberErrors["g-1"]).toBeUndefined();
	});
	it("does not start a removed domain member load after removal", async () => {
		domainMembersMock.mockResolvedValue(makeMembers());
		const store = createDomainStore();

		store.removeDomain("g-1");
		await store.loadMembers("g-1");

		expect(domainMembersMock).not.toHaveBeenCalled();
		expect(store.state.memberCache["g-1"]).toBeUndefined();
		expect(store.state.memberLoading["g-1"]).toBeUndefined();
		expect(store.state.memberErrors["g-1"]).toBeUndefined();
	});

	it("does not let a stale my domains response re-add a removed domain", async () => {
		const { promise, resolve } = deferred<DomainDetail[]>();
		getMyDomainsDetailedMock.mockReturnValueOnce(promise);
		const store = createDomainStore();

		const loading = store.loadMyDomains();
		store.removeDomain("g-1");
		resolve([makeDetail({ uuid: "g-1" })]);
		await loading;

		expect(store.state.myDomainUUIDs).not.toContain("g-1");
		expect(store.state.loading).toBe(false);
	});

	it("does not let a stale my domains response drop a freshly added domain", async () => {
		const { promise, resolve } = deferred<DomainDetail[]>();
		getMyDomainsDetailedMock.mockReturnValueOnce(promise);
		const store = createDomainStore();

		const loading = store.loadMyDomains();
		store.addDomain(makeDomain({ uuid: "g-2" }));
		resolve([]);
		await loading;

		expect(store.state.myDomainUUIDs).toEqual(["g-2"]);
		expect(store.state.loading).toBe(false);
	});

	it("does not restore cache when updateCachedDomain runs after removal", () => {
		const store = createDomainStore();
		store.addDomain(makeDomain());
		store.removeDomain("g-1");

		store.updateCachedDomain(makeDomain({ name: "Updated Domain" }));

		expect(store.state.domainCache["g-1"]).toBeUndefined();
		expect(store.state.myDomainUUIDs).not.toContain("g-1");
	});
	it("updates a cached domain before my domains have loaded", () => {
		const store = createDomainStore();
		store.addDomain(makeDomain());

		const updated = makeDomain({ name: "Updated Domain" });
		store.updateCachedDomain(updated);

		expect(store.state.domainCache["g-1"]).toEqual(updated);
	});

	it("loads the selected domain when it is not already cached", async () => {
		const domain = makeDomain();
		getDomainMock.mockResolvedValue(domain);
		const store = createDomainStore();

		store.setCurrentDomain("g-1");

		expect(store.state.currentDomainUUID).toBe("g-1");
		await vi.waitFor(() => {
			expect(store.state.domainCache["g-1"]).toEqual(domain);
		});
	});
});

describe("domainStore permissions", () => {
	it("loads and caches my domain permissions", async () => {
		const store = createDomainStore();
		myDomainPermissionsMock.mockResolvedValue({
			role_name: "admin",
			permissions: ["room:read", "room:delete"],
		});
		await store.loadMyPermissions("g-1");
		expect(store.state.myRolePermissions["g-1"]).toEqual([
			"room:read",
			"room:delete",
		]);
	});
});

it("logs and resets loading when loadMyDomains rejects", async () => {
	const store = createDomainStore();
	getMyDomainsDetailedMock.mockRejectedValue(new Error("network"));
	const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

	await expect(store.loadMyDomains()).rejects.toThrow("network");

	expect(store.state.loading).toBe(false);
	expect(errorSpy).toHaveBeenCalled();
	errorSpy.mockRestore();
});
