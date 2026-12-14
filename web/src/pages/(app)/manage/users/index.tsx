import { toast } from "@gospeak/components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { BackendUser } from "@gospeak/api-client/auth";
import {
	cancelMute,
	createMute,
	listMutes,
	type MuteRecord,
} from "@gospeak/api-client/mute";
import {
	deleteUser,
	listUsers,
	updateUserRole,
} from "@gospeak/api-client/user";
import AsyncState from "@/components/common/AsyncState";
import { ErrorBoundary } from "@/components/common/errorBoundary";
import { ActiveMutesTable } from "@/components/manage/users/ActiveMutesTable";
import { QuickMuteForm } from "@/components/manage/users/QuickMuteForm";
import { UsersSearchBar } from "@/components/manage/users/TableControls";
import {
	ActiveMutesSkeletonTable,
	UsersSkeletonTable,
} from "@/components/manage/users/UsersSkeletons";
import { UsersConfirmModals } from "@/components/manage/users/UsersConfirmModals";
import { UsersTable } from "@/components/manage/users/UsersTable";
import { USER_PAGE_SIZE, roleLabel } from "@/components/manage/users/shared";
import {
	ManageHeader,
	ManagePage,
	ManagePagination,
	ManageSection,
} from "@/components/manage/ManageShell";
import { useUserStore } from "@/stores/userStore";
import { denyAccess } from "@/utils/accessDenied";
import {
	invalidateQueries,
	restoreQueries,
	runOptimistic,
	snapshotQueries,
	updateQueryData,
} from "@/utils/optimistic";
import { queryKeys } from "@/utils/queryKeys";
import { hasPermission } from "@/access/permissions";
import { toastActionError } from "@/utils/toast";
import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuickMuteForm } from "./hooks/-useQuickMuteForm";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/manage/users/")({
	beforeLoad: () => {
		if (!hasPermission("user:read")) {
			denyAccess();
		}
	},
	component: UsersPage,
	staticData: {
		title: t("用户管理"),
	},
});

export function UsersPage() {
	const queryClient = useQueryClient();
	const canUpdateUser = hasPermission("user:update");
	const canDeleteUser = hasPermission("user:delete");
	const canManageMute = hasPermission("mute:manage");
	const selfUUID = useUserStore((s) => s.user?.uuid);

	const [userPage, setUserPage] = useState(1);
	const [userPageSize, setUserPageSize] = useState<number>(USER_PAGE_SIZE);
	const [userSearchInput, setUserSearchInput] = useState("");
	const [userKeyword, setUserKeyword] = useState("");
	const [confirmMute, setConfirmMute] = useState(false);
	const [muteError, setMuteError] = useState("");
	const [pendingBanUser, setPendingBanUser] = useState<BackendUser | null>(
		null,
	);
	const [banningRole, setBanningRole] = useState(false);
	const [banRoleError, setBanRoleError] = useState("");
	const quickMute = useQuickMuteForm();
	const [submitting, setSubmitting] = useState(false);
	const [cancellingId, setCancellingId] = useState<string | null>(null);
	const [deletingUser, setDeletingUser] = useState<BackendUser | null>(null);
	const [deleting, setDeleting] = useState(false);
	const [deletingError, setDeletingError] = useState("");

	const { data: usersData, isLoading: usersLoading } = useQuery({
		queryKey: queryKeys.manageUsers.list(userPage, userPageSize, userKeyword),
		queryFn: () =>
			listUsers(userPage, userPageSize, true, userKeyword || undefined),
	});

	const { data: mutes = [], isLoading: mutesLoading } = useQuery({
		queryKey: queryKeys.manageMutes.list(canManageMute),
		queryFn: () =>
			canManageMute ? listMutes() : Promise.resolve([] as MuteRecord[]),
	});

	const userTotal = usersData?.total ?? 0;
	const userTotalPages = Math.max(1, Math.ceil(userTotal / userPageSize));

	useEffect(() => {
		if (userPage > userTotalPages) setUserPage(Math.max(1, userTotalPages));
	}, [userPage, userTotalPages]);

	const muteMap = new Map<string, MuteRecord>();
	for (const mute of mutes) {
		muteMap.set(mute.user_uuid, mute);
	}

	const USERS_KEY = queryKeys.manageUsers.all();
	const MUTES_KEY = queryKeys.manageMutes.all();
	const reconcile = () =>
		invalidateQueries(queryClient, [
			{ queryKey: USERS_KEY },
			{ queryKey: MUTES_KEY },
		]);
	type UserList = { users: BackendUser[]; total: number };

	const users = (usersData?.users || []).filter((u) => !u.is_bot);
	const userMap = new Map<string, string>(
		users.map((u) => [u.uuid, u.display_name || u.name]),
	);

	const runRoleChange = async (
		userUUID: string,
		newRole: string,
		onError?: (message: string) => void,
		onSuccess?: () => void,
	) => {
		if (!canUpdateUser) return;
		await runOptimistic({
			snapshot: () => snapshotQueries(queryClient, [{ queryKey: USERS_KEY }]),
			apply: () =>
				updateQueryData<UserList>(
					queryClient,
					{ queryKey: USERS_KEY },
					(prev) => ({
						...prev,
						users: prev.users.map((u) =>
							u.uuid === userUUID ? { ...u, role: newRole } : u,
						),
					}),
				),
			restore: (snap) => restoreQueries(queryClient, snap),
			request: () => updateUserRole(userUUID, newRole),
			settle: reconcile,
			onError: (error) => {
				const message = toastActionError(error, t("修改角色失败"));
				onError?.(message);
			},
			onSuccess: () => {
				toast.success(t("角色已改为{{p0}}", { p0: roleLabel(newRole) }));
				onSuccess?.();
			},
		});
	};

	const handleRoleChange = (userUUID: string, newRole: string) => {
		if (!canUpdateUser) return;
		// 封禁与封禁页是同一高危操作，统一走确认弹窗而不是下拉框静默生效。
		if (newRole === "ban") {
			const target = usersData?.users?.find((u) => u.uuid === userUUID);
			setBanRoleError("");
			setPendingBanUser(target ?? ({ uuid: userUUID } as BackendUser));
			return;
		}
		void runRoleChange(userUUID, newRole);
	};

	const confirmBanRole = async () => {
		const target = pendingBanUser;
		if (!target) return;
		setBanningRole(true);
		try {
			await runRoleChange(target.uuid, "ban", setBanRoleError, () =>
				setPendingBanUser(null),
			);
		} finally {
			setBanningRole(false);
		}
	};

	const handleDeleteUser = async (userUUID: string) => {
		if (!canDeleteUser) return;
		// 统一走 ConfirmModal（原 window.confirm 与全站样式割裂，且不能显示对象名）
		const target = usersData?.users?.find((u) => u.uuid === userUUID);
		setDeletingError("");
		setDeletingUser(target ?? ({ uuid: userUUID } as BackendUser));
	};

	const confirmDeleteUser = async () => {
		const target = deletingUser;
		if (!target) return;
		setDeletingError("");
		setDeleting(true);
		try {
			await runOptimistic({
				snapshot: () =>
					snapshotQueries(queryClient, [
						{ queryKey: USERS_KEY },
						{ queryKey: MUTES_KEY },
					]),
				apply: () =>
					updateQueryData<UserList>(
						queryClient,
						{ queryKey: USERS_KEY },
						(prev) => ({
							users: prev.users.filter((u) => u.uuid !== target.uuid),
							total: Math.max(0, prev.total - 1),
						}),
					),
				restore: (snap) => restoreQueries(queryClient, snap),
				request: () => deleteUser(target.uuid),
				settle: reconcile,
				onError: (error) =>
					setDeletingError(toastActionError(error, t("删除用户失败"))),
				onSuccess: () => {
					toast.success(t("用户已删除"));
					setDeletingUser(null);
				},
			});
		} finally {
			setDeleting(false);
		}
	};

	const handleMute = async () => {
		const {
			userId: uid,
			duration: muteDuration,
			permanent: mutePerm,
			reason: muteReason,
		} = quickMute.value;
		if (!uid) return;
		if (!mutePerm && muteDuration <= 0) return;
		setMuteError("");
		setSubmitting(true);
		const now = new Date().toISOString();
		const optimisticRecord: MuteRecord = {
			id: 0,
			uuid: `optimistic-${uid}`,
			user_uuid: uid,
			muter_uuid: "",
			duration: muteDuration,
			permanent: mutePerm,
			expires_at: mutePerm
				? null
				: new Date(Date.now() + muteDuration * 1000).toISOString(),
			reason: muteReason,
			created_at: now,
			updated_at: now,
		};
		try {
			await runOptimistic({
				snapshot: () => snapshotQueries(queryClient, [{ queryKey: MUTES_KEY }]),
				apply: () =>
					updateQueryData<MuteRecord[]>(
						queryClient,
						{ queryKey: MUTES_KEY },
						(prev) => [
							...prev.filter((m) => m.user_uuid !== uid),
							optimisticRecord,
						],
					),
				restore: (snap) => restoreQueries(queryClient, snap),
				request: () =>
					createMute({
						user_uuid: uid,
						duration: muteDuration,
						permanent: mutePerm,
						reason: muteReason,
					}),
				settle: reconcile,
				onError: (error) =>
					setMuteError(toastActionError(error, t("禁言失败"))),
				onSuccess: () => {
					setConfirmMute(false);
					quickMute.reset();
					toast.success(mutePerm ? t("已永久禁言该用户") : t("用户已被禁言"));
				},
			});
		} finally {
			setSubmitting(false);
		}
	};

	const handleCancelMute = async (uid: string) => {
		setCancellingId(uid);
		try {
			await runOptimistic({
				snapshot: () => snapshotQueries(queryClient, [{ queryKey: MUTES_KEY }]),
				apply: () =>
					updateQueryData<MuteRecord[]>(
						queryClient,
						{ queryKey: MUTES_KEY },
						(prev) => prev.filter((m) => m.user_uuid !== uid),
					),
				restore: (snap) => restoreQueries(queryClient, snap),
				request: () => cancelMute(uid),
				settle: reconcile,
				onError: (error) => toastActionError(error, t("解除禁言失败")),
				onSuccess: () => toast.success(t("已解除禁言")),
			});
		} finally {
			setCancellingId(null);
		}
	};

	return (
		<ManagePage>
			<ManageHeader
				icon={<Users size={20} />}
				title={t("用户管理")}
				description={t("查看用户、调整角色，并快速处理禁言")}
			/>

			<ErrorBoundary name="users-list" resetKeys={[userKeyword, userPage]}>
				<ManageSection
					title={t("用户列表")}
					description={t("共 {{userTotal}} 人", { userTotal: userTotal })}
					padded={false}
				>
					<UsersSearchBar
						value={userSearchInput}
						page={userPage}
						totalPages={userTotalPages}
						onValueChange={setUserSearchInput}
						onSubmit={() => {
							setUserPage(1);
							setUserKeyword(userSearchInput.trim());
						}}
					/>
					<div className="overflow-x-auto">
						<AsyncState
							loading={usersLoading}
							loadingText={t("正在加载用户…")}
							skeleton={
								<UsersSkeletonTable rows={8} canManageMute={canManageMute} />
							}
							empty={users.length === 0}
							emptyText={t("暂无用户")}
							className="border-border bg-muted/40 m-4 rounded-lg border border-dashed py-10 text-center text-sm"
						>
							<UsersTable
								users={users}
								muteMap={muteMap}
								canManageMute={canManageMute}
								canUpdateUser={canUpdateUser}
								canDeleteUser={canDeleteUser}
								selfUUID={selfUUID}
								cancellingId={cancellingId}
								onRoleChange={(userUUID, newRole) => {
									void handleRoleChange(userUUID, newRole);
								}}
								onMute={(userUUID) =>
									quickMute.change({
										userId: userUUID,
										permanent: false,
										duration: 3600,
									})
								}
								onUnmute={(userUUID) => void handleCancelMute(userUUID)}
								onDelete={(userUUID) => void handleDeleteUser(userUUID)}
							/>
						</AsyncState>
					</div>
					<ManagePagination
						page={userPage}
						totalPages={userTotalPages}
						total={userTotal}
						totalUnit={t("人")}
						pageSize={userPageSize}
						onPageSizeChange={(size) => {
							setUserPage(1);
							setUserPageSize(size);
						}}
						onPageChange={setUserPage}
					/>
				</ManageSection>
			</ErrorBoundary>

			{canManageMute && (
				<>
					<QuickMuteForm
						users={users}
						userMap={userMap}
						value={quickMute.value}
						submitting={submitting}
						onChange={quickMute.change}
						onConfirm={() => setConfirmMute(true)}
					/>

					<ErrorBoundary
						name="users-active-mutes"
						resetKeys={[userKeyword, userPage]}
					>
						<ManageSection
							title={t("活跃禁言")}
							description={t("{{p0}} 条", { p0: mutes.length || 0 })}
							padded={false}
						>
							<AsyncState
								loading={mutesLoading}
								loadingText={t("正在加载禁言…")}
								skeleton={<ActiveMutesSkeletonTable rows={4} />}
								empty={mutes.length === 0}
								emptyText={t("暂无活跃禁言")}
								className="border-border bg-muted/40 m-4 rounded-lg border border-dashed py-10 text-center text-sm"
							>
								<ActiveMutesTable
									mutes={mutes}
									userMap={userMap}
									cancellingId={cancellingId}
									onCancel={(userUUID) => void handleCancelMute(userUUID)}
								/>
							</AsyncState>
						</ManageSection>
					</ErrorBoundary>
				</>
			)}

			<UsersConfirmModals
				deleteModal={{
					target: deletingUser,
					error: deletingError,
					loading: deleting,
					onClose: () => {
						setDeletingUser(null);
						setDeletingError("");
					},
					onConfirm: confirmDeleteUser,
				}}
				muteModal={{
					open: confirmMute,
					userId: quickMute.value.userId,
					userMap,
					permanent: quickMute.value.permanent,
					duration: quickMute.value.duration,
					error: muteError,
					loading: submitting,
					onClose: () => {
						setConfirmMute(false);
						setMuteError("");
					},
					onConfirm: handleMute,
				}}
				banModal={{
					target: pendingBanUser,
					error: banRoleError,
					loading: banningRole,
					onClose: () => {
						setPendingBanUser(null);
						setBanRoleError("");
					},
					onConfirm: confirmBanRole,
				}}
			/>
		</ManagePage>
	);
}
