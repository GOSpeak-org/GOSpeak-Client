// 拆分前特征网：锁住用户表格权限矩阵与虚拟禁言列表的可观察输出。
// CHAR_RECORD=1 录制基线；默认逐用例比对，差异即红。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { BackendUser } from "@gospeak/api-client/auth";
import type { MuteRecord } from "@gospeak/api-client/mute";

type Perms = { mute: boolean; update: boolean; delete: boolean };
type VirtualOptions = {
	count: number;
	estimateSize: (i: number) => number;
	getItemKey?: (i: number) => string | number;
	overscan?: number;
};

const h = vi.hoisted(() => ({
	permissions: { mute: false, update: false, delete: false } as Perms,
	selfUUID: "u-self",
	users: [] as BackendUser[],
	mutes: [] as MuteRecord[],
	virtualOptions: null as VirtualOptions | null,
	virtualWindow: 10,
}));

vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: (o: VirtualOptions) => {
		h.virtualOptions = o;
		const size = o.estimateSize(0);
		const n = Math.min(o.count, h.virtualWindow);
		const items = Array.from({ length: n }, (_, index) => ({
			index,
			key: o.getItemKey?.(index) ?? index,
			start: index * size,
			end: (index + 1) * size,
			size,
		}));
		return {
			getVirtualItems: () => items,
			getTotalSize: () => o.count * size,
			measureElement: () => {},
			scrollToIndex: () => {},
			scrollToOffset: () => {},
		};
	},
}));

vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (opts: Record<string, unknown>) => opts,
	lazyRouteComponent: () => () => null,
	Link: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("@tanstack/react-query", () => ({
	useQueryClient: () => ({
		invalidateQueries: vi.fn(),
		setQueriesData: vi.fn(),
		setQueryData: vi.fn(),
		getQueryData: vi.fn(),
	}),
	useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({
		data:
			queryKey[0] === "manage-users"
				? { users: h.users, total: h.users.length }
				: h.mutes,
		isLoading: false,
	}),
}));

vi.mock("@/stores/userStore", () => ({
	useUserStore: (sel: (s: unknown) => unknown) =>
		sel({ user: { uuid: h.selfUUID } }),
}));
vi.mock("@/access/permissions", () => ({
	hasPermission: (code: string) =>
		code === "mute:manage"
			? h.permissions.mute
			: code === "user:update"
				? h.permissions.update
				: code === "user:delete"
					? h.permissions.delete
					: false,
}));
vi.mock("@/utils/accessDenied", () => ({ denyAccess: vi.fn() }));

vi.mock("@gospeak/components", async () => {
	const R = await vi.importActual<typeof import("react")>("react");
	const Ctx = R.createContext<((v: string) => void) | null>(null);
	return {
		Button: ({ children, ...rest }: Record<string, unknown>) => (
			<button
				type={(rest.type as "button" | "submit") ?? "button"}
				disabled={Boolean(rest.disabled)}
				onClick={rest.onClick as never}
			>
				{children as ReactNode}
			</button>
		),
		Skeleton: ({ className }: { className?: string }) => (
			<span data-testid="skeleton" data-class={className ?? ""} />
		),
		Select: ({
			value,
			disabled,
			onValueChange,
			children,
		}: {
			value: string;
			disabled?: boolean;
			onValueChange: (v: string) => void;
			children: ReactNode;
		}) => (
			<div
				data-testid="select"
				data-value={String(value)}
				data-disabled={disabled ? "true" : "false"}
			>
				{R.createElement(Ctx.Provider, { value: onValueChange }, children)}
			</div>
		),
		SelectTrigger: ({
			children,
			...rest
		}: Record<string, unknown> & { children: ReactNode }) => (
			<button
				type="button"
				data-testid="select-trigger"
				aria-label={(rest["aria-label"] as string) ?? ""}
				id={rest.id as string}
			>
				{children}
			</button>
		),
		SelectValue: ({ placeholder }: { placeholder?: string }) => (
			<span data-testid="select-value">{placeholder ?? ""}</span>
		),
		SelectContent: ({ children }: { children: ReactNode }) => (
			<div data-testid="select-content">{children}</div>
		),
		SelectItem: ({
			value,
			children,
		}: {
			value: string;
			children: ReactNode;
		}) => {
			const cb = R.useContext(Ctx);
			return (
				<button
					type="button"
					data-testid="select-item"
					data-value={value}
					onClick={() => cb?.(value)}
				>
					{children}
				</button>
			);
		},
		toast: { success: vi.fn() },
	};
});

vi.mock("@/components/common/ConfirmModal", () => ({
	default: (props: Record<string, unknown>) => (
		<div
			data-testid="confirm-modal"
			data-open={props.open ? "true" : "false"}
			data-title={(props.title as string) ?? ""}
			data-confirm-text={(props.confirmText as string) ?? ""}
			data-confirm-phrase={(props.confirmPhrase as string) ?? ""}
		>
			{props.message as ReactNode}
		</div>
	),
}));
vi.mock("@/components/manage/MuteDurationPicker", () => ({
	default: () => null,
}));
vi.mock("@/components/common/AsyncState", () => ({
	default: (props: { children?: ReactNode }) => (
		<div data-testid="async-state">{props.children}</div>
	),
}));

import { ActiveMutesTable } from "@/components/manage/users/ActiveMutesTable";
import { UsersPage } from "./-usersPage";

const RECORD = process.env.CHAR_RECORD === "1";
const BPATH = join(
	process.cwd(),
	"src/pages/(app)/manage/users/__baselines__/users-characterization.json",
);
const baseline: Record<string, unknown> = RECORD
	? {}
	: JSON.parse(readFileSync(BPATH, "utf8"));

afterAll(() => {
	if (RECORD) {
		mkdirSync(dirname(BPATH), { recursive: true });
		writeFileSync(BPATH, `${JSON.stringify(baseline, null, 2)}\n`);
	}
});

afterEach(() => {
	cleanup();
	h.permissions = { mute: false, update: false, delete: false };
	h.selfUUID = "u-self";
	h.users = [];
	h.mutes = [];
	h.virtualOptions = null;
	h.virtualWindow = 10;
});

function check(id: string, actual: unknown) {
	if (RECORD) baseline[id] = actual;
	else expect(actual, id).toEqual(baseline[id]);
}

function clean(node: Element): string {
	const c = node.cloneNode(true) as Element;
	c.querySelectorAll('[data-testid="select-content"]').forEach((n) => {
		n.remove();
	});
	return (c.textContent ?? "").replace(/\s+/g, " ").trim();
}

function user(
	uuid: string,
	role: string,
	extra: Partial<BackendUser> = {},
): BackendUser {
	return {
		id: uuid === "u-self" ? 1 : 2,
		uuid,
		name: uuid === "u-self" ? "self" : "other",
		display_name: uuid === "u-self" ? "自己" : "他人",
		avatar: "",
		role,
		...extra,
	};
}

function mute(i: number, extra: Partial<MuteRecord> = {}): MuteRecord {
	return {
		id: i + 1,
		uuid: `mute-${i}`,
		user_uuid: `u-${i}`,
		muter_uuid: "u-admin",
		duration: 3600,
		permanent: false,
		expires_at: null,
		reason: `原因${i}`,
		created_at: "2026-01-01T00:00:00.000Z",
		updated_at: "2026-01-01T00:00:00.000Z",
		...extra,
	};
}

function capturePage(container: HTMLElement) {
	const table = Array.from(container.querySelectorAll("table")).find((t) =>
		(t.textContent ?? "").includes("用户名"),
	);
	const header = table
		? Array.from(table.querySelectorAll("thead th")).map((th) => clean(th))
		: [];
	const rows = table
		? Array.from(table.querySelectorAll("tbody tr")).map((tr) => {
				const sel = tr.querySelector('[data-testid="select"]');
				return {
					cells: Array.from(tr.querySelectorAll("td")).map((td) => clean(td)),
					titledButtons: Array.from(tr.querySelectorAll("[title]")).map(
						(b) => ({
							title: b.getAttribute("title"),
							disabled: (b as HTMLButtonElement).disabled,
						}),
					),
					roleSelect: sel
						? {
								value: sel.getAttribute("data-value"),
								disabled: sel.getAttribute("data-disabled"),
								ariaLabel:
									sel
										.querySelector('[data-testid="select-trigger"]')
										?.getAttribute("aria-label") ?? "",
							}
						: null,
				};
			})
		: [];
	const modals = Array.from(
		container.querySelectorAll('[data-testid="confirm-modal"]'),
	).map((m) => ({
		open: m.getAttribute("data-open"),
		title: m.getAttribute("data-title"),
		message: clean(m),
		confirmText: m.getAttribute("data-confirm-text"),
		confirmPhrase: m.getAttribute("data-confirm-phrase"),
	}));
	return {
		header,
		rows,
		quickMuteVisible: (container.textContent ?? "").includes("快速禁言"),
		activeMutesVisible: (container.textContent ?? "").includes("活跃禁言"),
		pagination: container.textContent?.match(/第 \d+ \/ \d+ 页/)?.[0] ?? "",
		modals,
	};
}

function captureVirtual(container: HTMLElement) {
	const table = container.querySelector("table");
	const thead = table?.querySelector("thead");
	const o = h.virtualOptions;
	return {
		options: o
			? {
					count: o.count,
					size: o.estimateSize(0),
					overscan: o.overscan ?? null,
					keys: [0, 1, 9].map((i) => o.getItemKey?.(i) ?? null),
				}
			: null,
		sticky: thead
			? {
					sticky: thead.className.includes("sticky"),
					top0: thead.className.includes("top-0"),
					z10: thead.className.includes("z-10"),
					bgCard: thead.className.includes("bg-card"),
				}
			: null,
		header: thead ? clean(thead) : "",
		rows: Array.from(table?.querySelectorAll("tbody tr") ?? []).map((tr) => ({
			height: (tr as HTMLElement).style.height || null,
			colSpan: tr.querySelector("td")?.getAttribute("colspan") ?? null,
			cells: Array.from(tr.querySelectorAll("td")).map((td) => clean(td)),
			buttons: Array.from(tr.querySelectorAll("button")).map((b) => ({
				text: clean(b),
				disabled: (b as HTMLButtonElement).disabled,
			})),
		})),
	};
}

const combos: Perms[] = [
	{ mute: false, update: false, delete: false },
	{ mute: true, update: false, delete: false },
	{ mute: false, update: true, delete: false },
	{ mute: false, update: false, delete: true },
	{ mute: true, update: true, delete: false },
	{ mute: true, update: false, delete: true },
	{ mute: false, update: true, delete: true },
	{ mute: true, update: true, delete: true },
];
const ids = combos.map(
	(p) => `mute=${+p.mute}/update=${+p.update}/delete=${+p.delete}`,
);

describe("特征网 / 用户表格权限矩阵（拆分前基线）", () => {
	it.each(combos.map((p, i) => [ids[i], p] as const))("%s", (id, perms) => {
		h.permissions = perms;
		h.users = [
			user("u-self", "admin"),
			user("u-other", "user"),
			user("u-bot", "ban", { is_bot: true }),
		];
		h.mutes = [mute(0, { user_uuid: "u-other" })];
		const { container } = render(<UsersPage />);
		check(`perm.${id}`, capturePage(container));
	});
});

describe("特征网 / ConfirmModal 文案（拆分前基线）", () => {
	it("删除用户确认文案", () => {
		h.permissions = { mute: false, update: false, delete: true };
		h.users = [user("u-self", "admin"), user("u-other", "user")];
		const { container } = render(<UsersPage />);
		const rows = container.querySelectorAll("tbody tr");
		fireEvent.click(
			rows[1].querySelector('[title="删除用户"]') as HTMLButtonElement,
		);
		check("modal.delete", capturePage(container).modals);
	});
	it("禁言确认文案", () => {
		h.permissions = { mute: true, update: false, delete: false };
		h.users = [user("u-self", "admin"), user("u-other", "user")];
		const { container } = render(<UsersPage />);
		fireEvent.click(
			container.querySelector('[title="禁言"]') as HTMLButtonElement,
		);
		const confirm = Array.from(container.querySelectorAll("button")).find(
			(b) => clean(b) === "确认禁言",
		) as HTMLButtonElement;
		fireEvent.click(confirm);
		check("modal.mute", capturePage(container).modals);
	});
	it("封禁角色确认文案", () => {
		h.permissions = { mute: false, update: true, delete: false };
		h.users = [user("u-self", "admin"), user("u-other", "user")];
		const { container } = render(<UsersPage />);
		const sels = Array.from(
			container.querySelectorAll('[data-testid="select"]'),
		);
		const other = sels.find((x) =>
			x
				.querySelector('[data-testid="select-trigger"]')
				?.getAttribute("aria-label")
				?.includes("他人"),
		) as HTMLElement;
		fireEvent.click(
			other.querySelector(
				'[data-testid="select-item"][data-value="ban"]',
			) as HTMLButtonElement,
		);
		check("modal.ban", capturePage(container).modals);
	});
});

describe("特征网 / ActiveMutesTable 虚拟列表（拆分前基线）", () => {
	it("200 行只渲染可视窗口", () => {
		h.mutes = Array.from({ length: 200 }, (_, i) => mute(i));
		const { container } = render(
			<ActiveMutesTable
				mutes={h.mutes}
				userMap={new Map([["u-1", "张三"]])}
				cancellingId={null}
				onCancel={vi.fn()}
			/>,
		);
		check("virtual.window200", captureVirtual(container));
	});
	it("永久/空原因/解除中/空列表", () => {
		h.mutes = [mute(0, { permanent: true, reason: "" }), mute(1)];
		const { container, unmount } = render(
			<ActiveMutesTable
				mutes={h.mutes}
				userMap={new Map()}
				cancellingId="u-0"
				onCancel={vi.fn()}
			/>,
		);
		check("virtual.permanentAndCancelling", captureVirtual(container));
		unmount();
		h.virtualOptions = null;
		const empty = render(
			<ActiveMutesTable
				mutes={[]}
				userMap={new Map()}
				cancellingId={null}
				onCancel={vi.fn()}
			/>,
		);
		check("virtual.empty", captureVirtual(empty.container));
	});
});
