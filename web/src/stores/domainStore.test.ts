import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainDetail } from "@gospeak/api-client/domain";

function makeDetail(uuid: string): DomainDetail {
	return {
		id: 1,
		uuid,
		name: uuid,
		icon_url: "",
		description: "",
		owner_uuid: "u-1",
		is_public: false,
		created_at: "2026-01-01T00:00:00Z",
		member_count: 1,
		room_count: 1,
	};
}

const getMyDomainsDetailedMock = vi.fn();
vi.mock("@gospeak/components", () => ({
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@gospeak/api-client/domain", () => ({
	getMyDomainsDetailed: (...args: unknown[]) =>
		getMyDomainsDetailedMock(...args),
	myDomainPermissions: vi.fn(),
	getDomain: vi.fn(),
	domainMembers: vi.fn(),
	deleteDomain: vi.fn(),
	leaveDomain: vi.fn(),
}));

import domainStore from "./domainStore";

describe("domainStore.loadMyDomains", () => {
	beforeEach(() => {
		getMyDomainsDetailedMock.mockReset();
	});

	it("一次调用同时写入 UUID 与详情，两者来自同一响应对象", async () => {
		const details = [makeDetail("a"), makeDetail("b")];
		getMyDomainsDetailedMock.mockResolvedValue(details);
		await domainStore.loadMyDomains();

		expect(domainStore.state.myDomainDetails).toBe(details);
		expect(domainStore.state.myDomainUUIDs).toEqual(["a", "b"]);
		expect(domainStore.state.myDomainDetails.map((d) => d.uuid)).toEqual(
			domainStore.state.myDomainUUIDs,
		);
		expect(getMyDomainsDetailedMock).toHaveBeenCalledTimes(1);
	});

	it("数据未变化时保留同一数组引用（下游 resource 不重新挂起）", async () => {
		getMyDomainsDetailedMock.mockResolvedValue([
			makeDetail("a"),
			makeDetail("b"),
		]);
		await domainStore.loadMyDomains();
		const first = domainStore.state.myDomainUUIDs;
		await domainStore.loadMyDomains();
		expect(domainStore.state.myDomainUUIDs).toBe(first);
	});

	it("数据变化时更新为新数组", async () => {
		getMyDomainsDetailedMock.mockResolvedValueOnce([makeDetail("a")]);
		getMyDomainsDetailedMock.mockResolvedValueOnce([
			makeDetail("a"),
			makeDetail("b"),
		]);
		await domainStore.loadMyDomains();
		await domainStore.loadMyDomains();
		expect(domainStore.state.myDomainUUIDs).toEqual(["a", "b"]);
	});

	it("并发去重：旧版本响应不覆盖新版本", async () => {
		let resolveSlow!: (v: DomainDetail[]) => void;
		getMyDomainsDetailedMock.mockImplementationOnce(
			() => new Promise<DomainDetail[]>((r) => (resolveSlow = r)),
		);
		const first = domainStore.loadMyDomains();
		getMyDomainsDetailedMock.mockResolvedValueOnce([makeDetail("new")]);
		const second = domainStore.loadMyDomains();
		await second;
		resolveSlow([makeDetail("stale")]);
		await first;
		expect(domainStore.state.myDomainUUIDs).toEqual(["new"]);
	});
});
