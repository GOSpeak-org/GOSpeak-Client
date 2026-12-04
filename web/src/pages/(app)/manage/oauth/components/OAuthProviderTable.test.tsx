import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OAuthProviderTable from "./OAuthProviderTable";

const spies = vi.hoisted(() => ({
	ManageEmpty: vi.fn(),
	ManageSkeletonRegion: vi.fn(),
	ManageSkeletonTable: vi.fn(),
}));

vi.mock("@/components/manage/ManageShell", async () => {
	const actual = await vi.importActual<
		typeof import("@/components/manage/ManageShell")
	>("@/components/manage/ManageShell");
	return {
		...actual,
		ManageEmpty: (props: Record<string, unknown>) => {
			spies.ManageEmpty(props);
			return actual.ManageEmpty(
				props as Parameters<typeof actual.ManageEmpty>[0],
			);
		},
		ManageSkeletonRegion: (props: Record<string, unknown>) => {
			spies.ManageSkeletonRegion(props);
			return actual.ManageSkeletonRegion(
				props as Parameters<typeof actual.ManageSkeletonRegion>[0],
			);
		},
		ManageSkeletonTable: (props: Record<string, unknown>) => {
			spies.ManageSkeletonTable(props);
			return actual.ManageSkeletonTable(
				props as Parameters<typeof actual.ManageSkeletonTable>[0],
			);
		},
	};
});

const emptyClass =
	"border-border bg-muted/40 text-faint-foreground m-4 rounded-lg border border-dashed py-10 text-center text-sm";
const headClass =
	"border-border bg-muted/50 text-muted-foreground border-b text-xs font-semibold tracking-wide";
const rowClass = "border-border text-foreground hover:bg-muted/40 border-b";

afterEach(cleanup);

beforeEach(() => {
	spies.ManageEmpty.mockClear();
	spies.ManageSkeletonRegion.mockClear();
	spies.ManageSkeletonTable.mockClear();
});

const PROVIDER = {
	id: 1,
	name: "github",
	display_name: "GitHub",
	icon_url: "",
	client_id: "cid",
	client_secret: "",
	auth_url: "",
	token_url: "",
	userinfo_url: "",
	redirect_url: "",
	scopes: "",
	uid_field: "",
	username_field: "",
	avatar_field: "",
	email_field: "",
	enabled: true,
	created_at: "",
	updated_at: "",
};

function renderTable(loading: boolean, providers: (typeof PROVIDER)[] = []) {
	return render(
		<OAuthProviderTable
			loading={loading}
			providers={providers}
			deletingId={null}
			onEdit={() => {}}
			onDelete={() => {}}
		/>,
	);
}

describe("OAuthProviderTable 加载骨架", () => {
	it("加载态占位行与真实表头同列数，并保留 status 语义", () => {
		const { container, getByRole } = renderTable(true);
		const heads = container.querySelectorAll("thead th");
		const cells = container.querySelectorAll("tbody td");
		expect(heads).toHaveLength(6);
		expect(cells.length).toBeGreaterThan(0);
		expect(cells.length % heads.length).toBe(0);
		expect(getByRole("status").getAttribute("aria-busy")).toBe("true");
	});

	it("有数据时渲染真实行且不出现骨架", () => {
		const { container } = renderTable(false);
		expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(
			0,
		);
	});
});

describe("OAuthProviderTable 共享四件套", () => {
	it("空态使用 ManageEmpty，class 与文案与基线逐字一致", () => {
		const { getByText } = renderTable(false);
		expect(spies.ManageEmpty).toHaveBeenCalledTimes(1);
		expect(
			getByText("暂无 OAuth 提供商配置，点击「添加」开始配置").getAttribute(
				"class",
			),
		).toBe(emptyClass);
	});

	it("加载态使用 ManageSkeletonTable，且无 aria-label 的 DOM 与基线一致", () => {
		const { container, getByRole } = renderTable(true);
		expect(spies.ManageSkeletonTable).toHaveBeenCalledTimes(1);
		expect(spies.ManageSkeletonTable.mock.calls[0][0]).toMatchObject({
			label: "正在加载 OAuth 提供商",
		});

		const status = getByRole("status");
		expect(status.getAttribute("class")).toBe("overflow-x-auto");
		expect(status.getAttribute("aria-live")).toBe("polite");
		expect(status.getAttribute("aria-busy")).toBe("true");
		expect(status.hasAttribute("aria-label")).toBe(false);
		expect(status.querySelector("span.sr-only")?.textContent).toBe(
			"正在加载 OAuth 提供商",
		);
		expect(status.querySelector("table")?.getAttribute("class")).toBe(
			"w-full min-w-max text-sm",
		);
		expect(status.querySelectorAll("thead tr")[0].getAttribute("class")).toBe(
			headClass,
		);
		expect(status.querySelectorAll("tbody tr")[0].getAttribute("class")).toBe(
			rowClass,
		);
		expect(container.querySelectorAll("tbody tr")).toHaveLength(4);
	});

	it("非加载态复用 ManageSkeletonRegion 外壳，无 status 语义且 class 不变", () => {
		const { container } = renderTable(false, [PROVIDER]);
		expect(spies.ManageSkeletonRegion).toHaveBeenCalledTimes(1);
		expect(spies.ManageSkeletonRegion.mock.calls[0][0]).toMatchObject({
			className: "overflow-x-auto",
		});
		expect(
			container.querySelector("div.overflow-x-auto")?.getAttribute("role"),
		).toBeNull();
		expect(container.querySelector("table")?.getAttribute("class")).toBe(
			"w-full min-w-max text-sm",
		);
	});
});
