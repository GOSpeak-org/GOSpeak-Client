import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
	useQuery: vi.fn(),
	ManageSkeletonRegion: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
	useQuery: spies.useQuery,
	useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@tanstack/react-router", async () => {
	const React = await import("react");
	return {
		lazyRouteComponent: () => () => null,
		createFileRoute: () => () => ({}),
		useNavigate: () => vi.fn(),
		Link: ({ children }: { children: React.ReactNode }) =>
			React.createElement("a", { href: "#" }, children),
	};
});
vi.mock("@gospeak/api-client/domain", () => ({
	myDomains: vi.fn(),
	getDomain: vi.fn(),
}));

vi.mock("@/components/manage/ManageShell", async () => {
	const actual = await vi.importActual<
		typeof import("@/components/manage/ManageShell")
	>("@/components/manage/ManageShell");
	return {
		...actual,
		ManageSkeletonRegion: (props: Record<string, unknown>) => {
			spies.ManageSkeletonRegion(props);
			return actual.ManageSkeletonRegion(
				props as Parameters<typeof actual.ManageSkeletonRegion>[0],
			);
		},
	};
});

import DomainsPage from "./index";

afterEach(cleanup);

beforeEach(() => {
	spies.ManageSkeletonRegion.mockClear();
});

function renderPage() {
	return render(<DomainsPage />);
}

describe("域管理共享骨架外壳", () => {
	it("加载态使用 ManageSkeletonRegion，且 divide-y 列表骨架 DOM 不变", () => {
		spies.useQuery
			.mockReturnValueOnce({
				data: undefined,
				isLoading: true,
				isError: false,
				refetch: vi.fn(),
			})
			.mockReturnValueOnce({
				data: undefined,
				isLoading: true,
				isError: false,
				refetch: vi.fn(),
			});
		const { container } = renderPage();

		expect(spies.ManageSkeletonRegion).toHaveBeenCalledTimes(1);
		expect(spies.ManageSkeletonRegion.mock.calls[0][0]).toMatchObject({
			className: "divide-border divide-y",
		});

		const wrapper = container.querySelector("div.divide-border.divide-y");
		expect(wrapper).not.toBeNull();
		expect(wrapper?.hasAttribute("role")).toBe(false);
		expect(wrapper?.hasAttribute("aria-busy")).toBe(false);
		expect(wrapper?.children).toHaveLength(4);
		for (const row of Array.from(wrapper?.children ?? [])) {
			expect(row.getAttribute("class")).toBe(
				"flex items-center justify-between gap-3 px-4 py-3",
			);
		}
		expect(wrapper?.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(
			12,
		);
	});

	it("非空态仍使用原生 div.divide-y 列表，无骨架外壳调用", () => {
		spies.useQuery
			.mockReturnValueOnce({
				data: ["d1"],
				isLoading: false,
				isError: false,
				refetch: vi.fn(),
			})
			.mockReturnValueOnce({
				data: {
					domains: [{ uuid: "d1", name: "语音域", description: "描述" }],
					failed: 0,
				},
				isLoading: false,
				isError: false,
				refetch: vi.fn(),
			});
		const { container, getByText } = renderPage();

		expect(spies.ManageSkeletonRegion).not.toHaveBeenCalled();
		expect(getByText("语音域")).toBeTruthy();
		expect(
			container.querySelectorAll("div.divide-border.divide-y"),
		).toHaveLength(1);
	});
});
