import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
	details: [
		{
			uuid: "d1",
			name: "Domain 1",
			icon_url: "",
			member_count: 1,
			room_count: 1,
		},
	],
	detailedCalls: vi.fn(),
	queryCache: new Map<string, unknown>(),
	navigate: vi.fn(),
}));

vi.mock("@gospeak/api-client/domain", () => ({
	getMyDomainsDetailed: () => h.detailedCalls(),
}));
vi.mock("@gospeak/components", () => ({
	Skeleton: () => <span />,
	ScrollArea: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
	toast: { error: vi.fn(), warning: vi.fn(), success: vi.fn() },
}));
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => h.navigate,
	useLocation: () => ({ pathname: "/" }),
}));
vi.mock("@tanstack/react-query", () => ({
	useQuery: ({
		queryKey,
		queryFn,
	}: {
		queryKey: unknown[];
		queryFn: () => unknown;
	}) => {
		const key = JSON.stringify(queryKey);
		if (!h.queryCache.has(key)) h.queryCache.set(key, queryFn());
		return { data: undefined, isLoading: false };
	},
}));
vi.mock("@dnd-kit/core", () => ({
	DndContext: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
	MouseSensor: vi.fn(),
	TouchSensor: vi.fn(),
	KeyboardSensor: vi.fn(),
	closestCenter: vi.fn(),
	useSensor: vi.fn(() => ({})),
	useSensors: vi.fn(() => []),
}));
vi.mock("@dnd-kit/sortable", () => ({
	SortableContext: ({ children }: { children: React.ReactNode }) => (
		<div>{children}</div>
	),
	sortableKeyboardCoordinates: vi.fn(),
	useSortable: () => ({
		attributes: {},
		listeners: {},
		setNodeRef: vi.fn(),
		transform: null,
		transition: null,
	}),
	verticalListSortingStrategy: vi.fn(),
}));
vi.mock("@/components/common/optionSquare", () => ({
	default: () => <span />,
}));
vi.mock("@/components/common/Skeletons", () => ({
	LoadingRegion: () => <span />,
}));
vi.mock("@/components/domain/DomainIcon", () => ({ default: () => <span /> }));
vi.mock("@/components/domain/DomainGroupTile", () => ({
	default: () => <span />,
}));
vi.mock("@/components/domain/DomainLayoutContextMenu", () => ({
	default: () => <span />,
}));
vi.mock("@/components/manage/manageNav", () => ({
	firstAccessibleManagePath: () => "users",
}));
vi.mock("@/access/permissions", () => ({ hasManageAccess: () => false }));
vi.mock("@/stores/domainLayoutStore", () => ({
	useDomainLayoutStore: (selector: (s: unknown) => unknown) =>
		selector({ groups: [], items: [] }),
	domainLayoutStore: { load: vi.fn(async () => {}) },
}));

import Sidebar from "./sidebar";
import { createDomainStore, useDomainStore } from "@/stores/domainStore";

beforeEach(() => {
	createDomainStore();
	h.queryCache.clear();
	h.detailedCalls.mockReset();
	h.detailedCalls.mockImplementation(async () => h.details);
});

afterEach(cleanup);

describe("Sidebar 域详情请求收敛", () => {
	it("挂载及 UUID 异步到达后，getMyDomainsDetailed 只调用一次", async () => {
		const view = render(<Sidebar />);
		await waitFor(() =>
			expect(useDomainStore.getState().myDomainUUIDs).toEqual(["d1"]),
		);
		await act(async () => {
			view.rerender(<Sidebar />);
		});

		expect(h.detailedCalls).toHaveBeenCalledTimes(1);
	});
});
