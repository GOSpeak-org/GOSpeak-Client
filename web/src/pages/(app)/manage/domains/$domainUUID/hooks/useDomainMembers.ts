import { useState } from "react";
import { toast } from "@gospeak/components";
import {
	type DomainMember,
	kickDomainMember,
	updateDomainMemberRole,
} from "@gospeak/api-client/domain";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { runOptimistic } from "@/utils/optimistic";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

export function useDomainMembers(uuid: string) {
	const memberCache = useDomainStore((s) => s.memberCache);
	const memberLoadingMap = useDomainStore((s) => s.memberLoading);
	const memberErrorMap = useDomainStore((s) => s.memberErrors);
	const members = memberCache[uuid] ?? [];
	const loading = memberLoadingMap[uuid] ?? !memberCache[uuid];
	const error = memberErrorMap[uuid] ?? "";
	const [kickTarget, setKickTarget] = useState<DomainMember | null>(null);
	const [kicking, setKicking] = useState(false);
	const [kickError, setKickError] = useState("");

	// 本页列表数据来自 zustand / useState（不在 React Query 缓存里），
	// 因此乐观更新直接对状态容器走「快照 → 改 → 失败回滚 → 与服务端对账」。
	const memberSnapshot = () => useDomainStore.getState().memberCache[uuid];
	const writeMembers = (value: DomainMember[] | undefined) =>
		domainStore.setMemberCache(uuid, value);
	const reconcileMembers = () =>
		domainStore.loadMembers(uuid).catch(() => {
			toast.warning(t("操作已生效，但成员列表刷新失败"));
		});

	async function changeRole(userUUID: string, roleName: string) {
		await runOptimistic({
			snapshot: memberSnapshot,
			apply: () =>
				writeMembers(
					(memberSnapshot() ?? []).map((m) =>
						m.user_uuid === userUUID ? { ...m, role_name: roleName } : m,
					),
				),
			restore: writeMembers,
			request: () => updateDomainMemberRole(uuid, userUUID, roleName),
			settle: reconcileMembers,
			onError: (err) => toastActionError(err, t("成员角色更新失败")),
			onSuccess: () => toast.success(t("成员角色已更新")),
		});
	}

	function requestKick(target: DomainMember | null) {
		if (!target) return;
		setKickError("");
		setKickTarget(target);
	}

	async function confirmKick() {
		const target = kickTarget;
		if (!target) return;
		setKicking(true);
		setKickError("");
		try {
			await runOptimistic({
				snapshot: memberSnapshot,
				apply: () =>
					writeMembers(
						(memberSnapshot() ?? []).filter(
							(m) => m.user_uuid !== target.user_uuid,
						),
					),
				restore: writeMembers,
				request: () => kickDomainMember(uuid, target.user_uuid),
				settle: reconcileMembers,
				onError: (err) =>
					setKickError(toastActionError(err, t("移出成员失败"))),
				onSuccess: () => {
					setKickTarget(null);
					toast.success(t("成员已移出域"));
				},
			});
		} finally {
			setKicking(false);
		}
	}

	function closeKick() {
		setKickTarget(null);
		setKickError("");
	}

	return {
		members,
		loading,
		error,
		refresh: () => domainStore.loadMembers(uuid).catch(() => {}),
		changeRole,
		kickTarget,
		kicking,
		kickError,
		requestKick,
		confirmKick,
		closeKick,
	};
}
