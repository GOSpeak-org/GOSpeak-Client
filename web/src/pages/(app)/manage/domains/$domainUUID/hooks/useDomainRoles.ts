import { useState } from "react";
import { toast } from "@gospeak/components";
import {
	type DomainRole,
	createDomainRole,
	deleteDomainRole,
	listDomainRoles,
	updateDomainRolePermissions,
} from "@gospeak/api-client/domain";
import { domainStore } from "@/stores/domainStore";
import { apiErrorMessage } from "@gospeak/api-client";
import { runOptimistic } from "@/utils/optimistic";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

export function useDomainRoles(uuid: string) {
	const [roles, setRoles] = useState<DomainRole[]>([]);
	const [assignableCodes, setAssignableCodes] = useState<string[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);
	const [pendingDeleteRole, setPendingDeleteRole] = useState<string | null>(
		null,
	);

	async function refresh() {
		setLoading(true);
		setError("");
		try {
			const data = await listDomainRoles(uuid);
			setRoles(data.roles);
			setAssignableCodes(data.assignable);
		} catch (err) {
			setError(apiErrorMessage(err));
		} finally {
			setLoading(false);
		}
	}

	async function createRole(name: string, permissions: string[]) {
		setSaving(true);
		setError("");
		const previous = roles;
		try {
			await runOptimistic({
				snapshot: () => previous,
				apply: () =>
					setRoles((prev) =>
						prev.some((r) => r.name === name)
							? prev
							: [...prev, { name, is_system: false, permissions }],
					),
				restore: (snap) => setRoles(snap),
				request: () => createDomainRole(uuid, name, permissions),
				settle: refresh,
				onError: (err) => setError(toastActionError(err, t("创建角色失败"))),
				onSuccess: () =>
					toast.success(t("角色「{{name}}」已创建", { name: name })),
			});
		} finally {
			setSaving(false);
		}
	}

	async function updateRole(roleName: string, permissions: string[]) {
		setSaving(true);
		setError("");
		const previous = roles;
		try {
			await runOptimistic({
				snapshot: () => previous,
				apply: () =>
					setRoles((prev) =>
						prev.map((r) => (r.name === roleName ? { ...r, permissions } : r)),
					),
				restore: (snap) => setRoles(snap),
				request: () => updateDomainRolePermissions(uuid, roleName, permissions),
				settle: async () => {
					await refresh();
					try {
						await domainStore.loadMyPermissions(uuid);
					} catch {
						// 权限刷新失败不覆盖角色保存成功的结果
					}
				},
				onError: (err) =>
					setError(toastActionError(err, t("保存角色权限失败"))),
				onSuccess: () => toast.success(t("角色权限已保存")),
			});
		} finally {
			setSaving(false);
		}
	}

	// 删除角色会丢掉该角色的全部权限配置，先确认（原先点一下就删）
	function requestDelete(roleName: string) {
		setPendingDeleteRole(roleName);
	}

	async function confirmDelete() {
		const roleName = pendingDeleteRole;
		if (!roleName) return;
		setSaving(true);
		setError("");
		const previous = roles;
		try {
			await runOptimistic({
				snapshot: () => previous,
				apply: () =>
					setRoles((prev) => prev.filter((r) => r.name !== roleName)),
				restore: (snap) => setRoles(snap),
				request: () => deleteDomainRole(uuid, roleName),
				settle: refresh,
				onError: (err) => setError(toastActionError(err, t("删除角色失败"))),
				onSuccess: () => {
					toast.success(
						t("角色「{{roleName}}」已删除", { roleName: roleName }),
					);
					setPendingDeleteRole(null);
				},
			});
		} finally {
			setSaving(false);
		}
	}

	return {
		roles,
		assignableCodes,
		loading,
		error,
		saving,
		pendingDeleteRole,
		setPendingDeleteRole,
		refresh,
		createRole,
		updateRole,
		requestDelete,
		confirmDelete,
	};
}
