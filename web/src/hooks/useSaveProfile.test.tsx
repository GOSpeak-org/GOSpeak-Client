import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updateProfile = vi.hoisted(() => vi.fn());

vi.mock("@gospeak/api-client/user", () => ({ updateProfile }));

import { domainStore, useDomainStore } from "@/stores/domainStore";
import { socketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import { useSaveProfile } from "./useSaveProfile";

const payload = { display_name: "灭建国", avatar: "/uploads/a.png" };

let activeClient: QueryClient;

function Wrapper({ children }: { children: ReactNode }) {
	return (
		<QueryClientProvider client={activeClient}>{children}</QueryClientProvider>
	);
}

function setupQueryClient(invalidate: () => void) {
	activeClient = new QueryClient();
	vi.spyOn(activeClient, "invalidateQueries").mockImplementation(async () => {
		invalidate();
	});
}

afterEach(() => {
	vi.restoreAllMocks();
	updateProfile.mockReset();
});

describe("useSaveProfile", () => {
	it("保存后刷新用户资料及其派生缓存", async () => {
		updateProfile.mockResolvedValue({});
		const fetchProfile = vi.fn(async () => {
			useUserStore.setState({
				user: {
					id: 1,
					uuid: "u1",
					name: "NoelOrin",
					display_name: "灭建国",
					avatar: "/uploads/a.png",
					role: "user",
				},
			});
			return true;
		});
		useUserStore.setState({ user: null, fetchProfile });
		useDomainStore.setState({
			memberCache: { d1: [], d2: undefined },
		});
		vi.spyOn(domainStore, "loadMembers").mockResolvedValue([]);
		vi.spyOn(socketStore, "listRooms").mockImplementation(() => {});
		const invalidate = vi.fn();
		setupQueryClient(invalidate);

		const { result } = renderHook(() => useSaveProfile(), { wrapper: Wrapper });
		await result.current(payload);

		expect(updateProfile).toHaveBeenCalledWith(payload);
		expect(fetchProfile).toHaveBeenCalled();
		expect(socketStore.listRooms).toHaveBeenCalled();
		expect(domainStore.loadMembers).toHaveBeenCalledWith("d1");
		expect(domainStore.loadMembers).toHaveBeenCalledTimes(1);
		expect(invalidate).toHaveBeenCalled();
	});

	it("接口失败时不触碰任何缓存", async () => {
		updateProfile.mockRejectedValue(new Error("保存失败"));
		const fetchProfile = vi.fn();
		useUserStore.setState({ fetchProfile });
		useDomainStore.setState({ memberCache: { d1: [] } });
		vi.spyOn(domainStore, "loadMembers").mockResolvedValue([]);
		vi.spyOn(socketStore, "listRooms").mockImplementation(() => {});
		setupQueryClient(() => {});

		const { result } = renderHook(() => useSaveProfile(), { wrapper: Wrapper });
		await expect(result.current(payload)).rejects.toThrow("保存失败");

		expect(fetchProfile).not.toHaveBeenCalled();
		expect(socketStore.listRooms).not.toHaveBeenCalled();
		expect(domainStore.loadMembers).not.toHaveBeenCalled();
	});
});
