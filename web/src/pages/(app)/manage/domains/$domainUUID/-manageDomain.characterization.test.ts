import React from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import baseline from "./__baselines__/domain-manage.json";
import { resetToastDedup } from "@/utils/toast";

const e = React.createElement;

const h = vi.hoisted(() => ({
	uuid: "d1" as string,
	ownerUUID: "u-other" as string,
	memberCache: {} as Record<
		string,
		Array<{ user_uuid: string; role_name: string }>
	>,
	globalPerms: [] as string[],
	domainPerms: [] as string[],
	// captured view model
	sections: [] as string[],
	settingsProps: null as any,
	memberProps: null as any,
	roleProps: null as any,
	roomProps: null as any,
	joinProps: null as any,
	modalProps: [] as any[],
	tasks: [] as any[],
	toasts: [] as string[],
	// api spies
	listRooms: vi.fn(),
	listJoinRequests: vi.fn(),
	listDomainRoles: vi.fn(),
	createDomainRole: vi.fn(),
	deleteDomainRole: vi.fn(),
	updateDomainRolePermissions: vi.fn(),
	deleteRoom: vi.fn(),
	updateDomainMemberRole: vi.fn(),
	kickDomainMember: vi.fn(),
	loadMembers: vi.fn(),
	loadMyPermissions: vi.fn(),
	setMemberCache: vi.fn(),
	updateCachedDomain: vi.fn(),
	setJoinApproval: vi.fn(),
	reviewJoinRequest: vi.fn(),
	upload: vi.fn(),
}));

const room = (id: number) => ({
	id,
	uuid: `room-${id}`,
	name: `Room ${id}`,
	description: "",
	limit: 10,
	audio_only: false,
	allow_audience: false,
});

vi.mock("@tanstack/react-router", () => ({
	lazyRouteComponent: () => () => null,
	createFileRoute: () => (opts: Record<string, unknown>) => ({
		...opts,
	}),
	useLocation: () => ({ pathname: `/manage/domains/${h.uuid}` }),
	Link: ({ children }: { children: React.ReactNode }) => e("a", null, children),
}));
vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({
		data: { groups: [], items: [] },
		isError: false,
		error: null,
	}),
	useQueryClient: () => ({
		setQueriesData: vi.fn(),
		invalidateQueries: vi.fn(),
	}),
}));
vi.mock("@gospeak/components", () => ({
	Skeleton: () => e("span"),
	toast: {
		success: (m: string) => h.toasts.push(`success:${m}`),
		warning: (m: string) => h.toasts.push(`warning:${m}`),
		error: (m: string) => h.toasts.push(`error:${m}`),
	},
}));
vi.mock("@/components/common/AsyncState", () => ({
	default: (props: any) =>
		e(
			"div",
			{ "data-testid": "async-state", "data-error": props.error ?? "" },
			props.loading || props.error ? null : props.children,
		),
}));
vi.mock("@gospeak/api-client/domain", () => ({
	getRoomLayout: vi.fn(async () => ({ groups: [], items: [] })),
	listDomainRoles: h.listDomainRoles,
	createDomainRole: h.createDomainRole,
	deleteDomainRole: h.deleteDomainRole,
	updateDomainRolePermissions: h.updateDomainRolePermissions,
	updateDomain: vi.fn(async (v: any) => ({
		uuid: h.uuid,
		name: v.name,
		description: v.description,
		is_public: v.is_public,
		icon_url: v.icon_url,
		owner_uuid: h.ownerUUID,
		require_join_approval: false,
	})),
	kickDomainMember: h.kickDomainMember,
	updateDomainMemberRole: h.updateDomainMemberRole,
}));
vi.mock("@gospeak/api-client/inviteJoin", () => ({
	listJoinRequests: h.listJoinRequests,
	reviewJoinRequest: h.reviewJoinRequest,
	setJoinApproval: h.setJoinApproval,
}));
vi.mock("@gospeak/api-client/room", () => ({
	listRooms: h.listRooms,
	deleteRoom: h.deleteRoom,
}));
vi.mock("@/stores/domainStore", () => ({
	useDomainStore: Object.assign(
		(selector: (s: any) => unknown) =>
			selector({
				domainCache: {
					d1: {
						uuid: "d1",
						name: "Domain",
						description: "desc",
						owner_uuid: h.ownerUUID,
						is_public: false,
						icon_url: "",
						require_join_approval: false,
					},
				},
				memberCache: h.memberCache,
				domainErrors: {},
				memberLoading: {},
				memberErrors: {},
				myPermissionsErrors: {},
			}),
		{
			getState: () => ({
				memberCache: h.memberCache,
				domainCache: {
					d1: { uuid: "d1", name: "Domain", owner_uuid: h.ownerUUID },
				},
			}),
		},
	),
	domainStore: {
		setCurrentDomain: vi.fn(),
		loadMembers: h.loadMembers,
		loadMyPermissions: h.loadMyPermissions,
		setMemberCache: h.setMemberCache,
		updateCachedDomain: h.updateCachedDomain,
	},
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: (selector: (s: any) => unknown) =>
		selector({
			user: { uuid: "u-me", name: "me", display_name: "Me", permissions: [] },
		}),
}));
vi.mock("@/access/permissions", () => ({
	hasPermission: (code: string) => h.globalPerms.includes(code),
}));
vi.mock("@/access/domainPermissions", () => ({
	hasDomainPermission: (_uuid: string, code: string) =>
		h.domainPerms.includes(code) || h.globalPerms.includes(code),
}));
vi.mock("@/hooks/useUpload", () => ({
	useUpload: () => ({ upload: h.upload, uploading: false, progress: 0 }),
}));
// Capture every runOptimistic task descriptor without executing it: the net drives
// each task itself so snapshot/apply/restore/settle/onError are observable.
vi.mock("@/utils/optimistic", async () => {
	const actual = await vi.importActual<any>("@/utils/optimistic");
	return {
		...actual,
		runOptimistic: (task: any) => {
			h.tasks.push(task);
			return Promise.resolve(true);
		},
	};
});

vi.mock("@/components/manage/ManageShell", () => ({
	ManagePage: ({ children }: any) =>
		e("div", { "data-testid": "manage-page" }, children),
	ManageHeader: () => null,
	ManageSection: (props: any) => {
		h.sections.push(props.title);
		return e(
			"div",
			{ "data-section": props.title },
			props.actions ?? null,
			props.children,
		);
	},
}));
vi.mock("@/components/manage/domain/DomainMemberTable", () => ({
	default: (props: any) => {
		h.memberProps = props;
		return e("div", { "data-testid": "member-table" });
	},
	memberDisplayName: (m: any) => m?.display_name ?? m?.name ?? "",
}));
vi.mock("@/components/manage/domain/DomainRoomTable", () => ({
	default: (props: any) => {
		h.roomProps = props;
		return e("div", { "data-testid": "room-table" });
	},
}));
vi.mock("@/components/manage/domain/JoinRequestTable", () => ({
	default: (props: any) => {
		h.joinProps = props;
		return e("div", { "data-testid": "join-table" });
	},
	JoinRequestTable: (props: any) => {
		h.joinProps = props;
		return e("div", { "data-testid": "join-table" });
	},
}));
vi.mock("@/components/manage/DomainRolePanel", () => ({
	default: (props: any) => {
		h.roleProps = props;
		return e("div", { "data-testid": "role-panel" });
	},
}));
vi.mock("@/components/manage/DomainRoomLayoutPanel", () => ({
	default: (_props: any) => e("div", { "data-testid": "layout-panel" }),
}));
vi.mock("@/components/modal/createRoomModal", () => ({ default: () => null }));
vi.mock("@/components/modal/editRoomModal", () => ({ default: () => null }));
vi.mock("@/components/common/ConfirmModal", () => ({
	default: (props: any) => {
		h.modalProps.push(props);
		return e("div", {
			"data-testid": "confirm-modal",
			"data-title": props.title,
		});
	},
}));
vi.mock("@/components/manage/domain/DomainSettingsForm", () => ({
	DomainSettingsForm: (props: any) => {
		h.settingsProps = props;
		return e("div", { "data-testid": "settings-form" });
	},
}));

import { DomainDetailPage as Page } from "./-domainDetailPage";
import { validateDomainForm } from "./hooks/useDomainSettings";

function serialized(value: unknown): unknown {
	return JSON.parse(JSON.stringify(value ?? null));
}

const apiNames = new Map<any, string>();
function nameApis() {
	apiNames.set(h.createDomainRole, "createDomainRole");
	apiNames.set(h.deleteDomainRole, "deleteDomainRole");
	apiNames.set(h.updateDomainRolePermissions, "updateDomainRolePermissions");
	apiNames.set(h.deleteRoom, "deleteRoom");
	apiNames.set(h.updateDomainMemberRole, "updateDomainMemberRole");
	apiNames.set(h.kickDomainMember, "kickDomainMember");
	apiNames.set(h.listRooms, "listRooms");
	apiNames.set(h.listDomainRoles, "listDomainRoles");
	apiNames.set(h.loadMembers, "loadMembers");
	apiNames.set(h.loadMyPermissions, "loadMyPermissions");
	apiNames.set(h.setJoinApproval, "setJoinApproval");
}

async function mount() {
	const view = render(e(Page));
	await waitFor(() => expect(h.roomProps).not.toBeNull());
	return view;
}

async function driveTask(task: any, fail: boolean) {
	const steps: string[] = [];
	const snap = task.snapshot();
	steps.push("snapshot");
	task.apply();
	steps.push("apply");

	const before: Array<[any, number]> = [
		[h.createDomainRole, h.createDomainRole.mock.calls.length],
		[h.deleteDomainRole, h.deleteDomainRole.mock.calls.length],
		[
			h.updateDomainRolePermissions,
			h.updateDomainRolePermissions.mock.calls.length,
		],
		[h.deleteRoom, h.deleteRoom.mock.calls.length],
		[h.updateDomainMemberRole, h.updateDomainMemberRole.mock.calls.length],
		[h.kickDomainMember, h.kickDomainMember.mock.calls.length],
	];
	let error: any = null;
	try {
		await task.request();
	} catch (err) {
		error = err;
	}
	const requestCalls = before.flatMap(([spy, n]) =>
		spy.mock.calls.slice(n).map((args: unknown[]) => ({
			api: apiNames.get(spy) ?? "unknown",
			args: serialized(args),
		})),
	);
	steps.push("request");

	let restoreValue: unknown = null;
	let errorMessage = "";
	if (fail) {
		await act(async () => {
			task.restore(snap);
		});
		restoreValue = serialized(snap);
		steps.push("restore");
		resetToastDedup();
		task.onError?.(error ?? new Error("boom"));
		errorMessage = h.toasts.filter((t) => t.startsWith("error:")).pop() ?? "";
		steps.push("onError");
	} else {
		task.onSuccess?.();
		steps.push("onSuccess");
	}

	const settleBefore: Array<[any, number]> = [
		[h.listRooms, h.listRooms.mock.calls.length],
		[h.listDomainRoles, h.listDomainRoles.mock.calls.length],
		[h.loadMembers, h.loadMembers.mock.calls.length],
		[h.loadMyPermissions, h.loadMyPermissions.mock.calls.length],
	];
	await act(async () => {
		await task.settle?.();
	});
	const settleCalls = settleBefore.flatMap(([spy, n]) =>
		spy.mock.calls.slice(n).map((args: unknown[]) => ({
			api: apiNames.get(spy) ?? "unknown",
			args: serialized(args),
		})),
	);
	if (settleCalls.length) steps.push("settle");

	return {
		steps,
		snapshot: serialized(snap),
		requestCalls,
		restoreValue,
		errorMessage,
		successToast: h.toasts.filter((t) => t.startsWith("success:")).pop() ?? "",
		settleCalls,
	};
}

beforeEach(() => {
	h.uuid = "d1";
	h.ownerUUID = "u-other";
	h.memberCache = {};
	h.globalPerms = [];
	h.domainPerms = [];
	h.sections = [];
	h.settingsProps = null;
	h.memberProps = null;
	h.roleProps = null;
	h.roomProps = null;
	h.joinProps = null;
	h.modalProps = [];
	h.tasks = [];
	h.toasts = [];
	nameApis();
	h.listRooms.mockReset();
	h.listRooms.mockResolvedValue({
		rooms: [room(1), room(2)],
		total: 2,
		page: 1,
	});
	h.listJoinRequests.mockReset();
	h.listJoinRequests.mockResolvedValue({
		items: [],
		total: 0,
		counts: { pending: 0, approved: 0, rejected: 0 },
	});
	h.listDomainRoles.mockReset();
	h.listDomainRoles.mockResolvedValue({
		roles: [
			{ name: "admin", is_system: false, permissions: ["domain:manage"] },
		],
		assignable: ["domain:manage", "domain:kick"],
	});
	for (const spy of [
		h.createDomainRole,
		h.deleteDomainRole,
		h.updateDomainRolePermissions,
		h.deleteRoom,
		h.updateDomainMemberRole,
		h.kickDomainMember,
		h.loadMembers,
		h.loadMyPermissions,
		h.setMemberCache,
		h.updateCachedDomain,
		h.setJoinApproval,
		h.reviewJoinRequest,
	]) {
		spy.mockReset();
		spy.mockResolvedValue(undefined);
	}
	h.setJoinApproval.mockResolvedValue({ require_join_approval: true });
	h.setMemberCache.mockImplementation((uuid: string, value: any) => {
		h.memberCache[uuid] = value;
	});
});

afterEach(() => {
	cleanup();
});

function check(caseId: string, actual: unknown, expected: unknown) {
	if (process.env.CHAR_RECORD === "1") {
		console.log(`__BASELINE__${caseId}=${JSON.stringify(actual)}`);
	}
	expect(actual).toEqual(expected);
}

function viewModel() {
	const actionsText = h.sections.length
		? screen.queryAllByText("新建房间").length
		: 0;
	return {
		sections: [...new Set(h.sections)],
		settingsCanManage: h.settingsProps?.canManage ?? null,
		memberCanKick: h.memberProps?.canKick ?? null,
		memberCanChangeRole: h.memberProps?.canChangeRole ?? null,
		memberRoles: [...(h.memberProps?.roles ?? [])],
		hasNewRoomButton: actionsText > 0,
		hasJoinSection: h.sections.includes("加入申请"),
		hasRoleSection: h.sections.includes("角色与权限"),
		hasMessageSection: h.sections.includes("成员管理"),
	};
}

describe("characterization net: domain manage page", () => {
	it("case=perm-owner", async () => {
		h.ownerUUID = "u-me";
		await mount();
		check("perm-owner", viewModel(), baseline.permissions["perm-owner"]);
	});

	it("case=perm-admin-role", async () => {
		h.memberCache.d1 = [{ user_uuid: "u-me", role_name: "admin" }];
		await mount();
		check(
			"perm-admin-role",
			viewModel(),
			baseline.permissions["perm-admin-role"],
		);
	});

	it("case=perm-global-manage", async () => {
		h.globalPerms = ["domain:manage"];
		await mount();
		check(
			"perm-global-manage",
			viewModel(),
			baseline.permissions["perm-global-manage"],
		);
	});

	it("case=perm-review-domain", async () => {
		h.domainPerms = ["domain:member:review"];
		await mount();
		check(
			"perm-review-domain",
			viewModel(),
			baseline.permissions["perm-review-domain"],
		);
	});

	it("case=perm-role-manage-domain", async () => {
		h.domainPerms = ["domain:role:manage"];
		await mount();
		check(
			"perm-role-manage-domain",
			viewModel(),
			baseline.permissions["perm-role-manage-domain"],
		);
	});

	it("case=perm-room-update-domain", async () => {
		h.domainPerms = ["room:update"];
		await mount();
		check(
			"perm-room-update-domain",
			viewModel(),
			baseline.permissions["perm-room-update-domain"],
		);
	});

	it("case=perm-room-delete-domain", async () => {
		h.domainPerms = ["room:delete"];
		await mount();
		check(
			"perm-room-delete-domain",
			viewModel(),
			baseline.permissions["perm-room-delete-domain"],
		);
	});

	it("case=perm-none", async () => {
		await mount();
		check("perm-none", viewModel(), baseline.permissions["perm-none"]);
	});

	it("case=validate-domain-form", () => {
		const cases = ["", "   ", "ok", "  ok  ", "a".repeat(80)];
		const out = cases.map((value) => ({
			value,
			errors: validateDomainForm(value),
		}));
		check("validate-domain-form", out, baseline.validateDomainForm);
	});
});

describe("characterization net: optimistic task semantics", () => {
	async function trigger(label: string) {
		if (
			label.startsWith("create-role") ||
			label.startsWith("update-role") ||
			label.startsWith("delete-role")
		) {
			h.domainPerms = ["domain:role:manage"];
		}
		await mount();
		switch (label) {
			case "create-role":
				await act(async () => {
					await h.roleProps.onCreate("new-role", ["domain:kick"]);
				});
				break;
			case "update-role":
				await act(async () => {
					await h.roleProps.onUpdate("admin", ["domain:kick"]);
				});
				break;
			case "delete-role":
				await act(async () => {
					await h.roleProps.onDelete("admin");
				});
				await act(async () => {
					await h.modalProps
						.filter((p: any) => p.title === "删除角色")
						.at(-1)
						?.onConfirm();
				});
				break;
			case "member-role":
				await act(async () => {
					await h.memberProps.onChangeRole("u-other", "admin");
				});
				break;
			case "delete-room":
				await act(async () => {
					h.roomProps.onDelete(room(1));
				});
				await act(async () => {
					await h.modalProps
						.filter((p: any) => p.title === "删除房间")
						.at(-1)
						?.onConfirm();
				});
				break;
			case "kick-member":
				await act(async () => {
					h.memberProps.onKick("u-other");
				});
				await act(async () => {
					await h.modalProps
						.filter((p: any) => p.title === "移出成员")
						.at(-1)
						?.onConfirm();
				});
				break;
		}
		return h.tasks[h.tasks.length - 1];
	}

	const cases = [
		"create-role",
		"update-role",
		"delete-role",
		"member-role",
		"delete-room",
		"kick-member",
	] as const;

	it.each(cases)("case=optimistic-%s-success", async (label) => {
		h.memberCache.d1 = [
			{ user_uuid: "u-me", role_name: "admin" },
			{ user_uuid: "u-other", role_name: "member" },
		];
		const task = await trigger(label);
		expect(task).toBeTruthy();
		const actual = await driveTask(task, false);
		check(
			`optimistic-${label}-success`,
			actual,
			(baseline.optimistic as Record<string, unknown>)[
				`optimistic-${label}-success`
			],
		);
	});

	it.each(cases)("case=optimistic-%s-failure", async (label) => {
		h.memberCache.d1 = [
			{ user_uuid: "u-me", role_name: "admin" },
			{ user_uuid: "u-other", role_name: "member" },
		];
		const task = await trigger(label);
		expect(task).toBeTruthy();
		const actual = await driveTask(task, true);
		check(
			`optimistic-${label}-failure`,
			actual,
			(baseline.optimistic as Record<string, unknown>)[
				`optimistic-${label}-failure`
			],
		);
	});
});
