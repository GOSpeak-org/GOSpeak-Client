// biome-ignore-all lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
import { Button, Skeleton, toast } from "@gospeak/components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Ban, UserCheck } from "lucide-react";
import { useState } from "react";
import { listUsers, updateUserRole } from "@gospeak/api-client/user";
import type { BackendUser } from "@gospeak/api-client/auth";
import {
	ManageEmpty,
	ManageHeader,
	ManagePage,
	ManageSection,
	ManageSkeletonTable,
	manageTableHeadClass,
	manageTableRowClass,
} from "@/components/manage/ManageShell";
import UserSearchSelect from "@/components/manage/UserSearchSelect";
import ConfirmModal from "@/components/common/ConfirmModal";
import {
	invalidateQueries,
	restoreQueries,
	runOptimistic,
	snapshotQueries,
	updateQueryData,
} from "@/utils/optimistic";
import { queryKeys } from "@/utils/queryKeys";
import { toastActionError } from "@/utils/toast";
import { denyAccess } from "@/utils/accessDenied";
import { hasPermission } from "@/access/permissions";
import { t } from "@gospeak/i18n";

const BAN_ROLE = "ban";
const USER_ROLE = "user";

/** 真实表头与骨架表头共用，列数不会漂移。 */
function BanTableHead() {
	return (
		<tr className={manageTableHeadClass}>
			<th className="px-3 py-2 text-left">ID</th>
			<th className="px-3 py-2 text-left">{t("用户名")}</th>
			<th className="px-3 py-2 text-left">{t("显示名")}</th>
			<th className="px-3 py-2 text-left">{t("操作")}</th>
		</tr>
	);
}

/** 占位行与真实行同为 4 列，进入同一张 table 的 tbody。 */
function BanSkeletonTable({ rows }: { rows: number }) {
	return (
		<ManageSkeletonTable
			label={t("正在加载封禁用户")}
			ariaLabel={t("正在加载封禁用户")}
			head={<BanTableHead />}
		>
			{Array.from({ length: rows }, (_, i) => (
				<tr key={i} className={manageTableRowClass}>
					<td className="text-muted-foreground px-3 py-2 font-mono text-xs">
						<Skeleton className="h-4 w-20" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-5 w-24" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-4 w-24" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-6 w-24" />
					</td>
				</tr>
			))}
		</ManageSkeletonTable>
	);
}

export const Route = createFileRoute("/(app)/manage/ban/")({
	beforeLoad: () => {
		if (!hasPermission("user:update")) {
			denyAccess();
		}
	},
	component: BanPage,
	staticData: {
		title: t("封禁管理"),
	},
});

export default function BanPage() {
	const queryClient = useQueryClient();
	const [userSearch, setUserSearch] = useState("");
	const [userQuery, setUserQuery] = useState("");
	const { data: usersData, isLoading } = useQuery({
		queryKey: ["manage-ban-user-search", userQuery],
		queryFn: () => listUsers(1, 50, true, userQuery || undefined),
	});
	const [targetUUID, setTargetUUID] = useState<string | "">("");
	const [banning, setBanning] = useState(false);
	const [confirmBan, setConfirmBan] = useState(false);
	const [banError, setBanError] = useState("");
	const [unbanningUUID, setUnbanningUUID] = useState<string | null>(null);

	const allUsers = usersData?.users || [];
	const bannedUsers = allUsers.filter((u) => u.role === BAN_ROLE);
	const normalUsers = allUsers.filter((u) => u.role !== BAN_ROLE);
	const targetUser = normalUsers.find((u) => u.uuid === targetUUID);

	type UserList = { users: BackendUser[]; total: number };
	const BAN_SEARCH_KEY = ["manage-ban-user-search"] as const;
	const USERS_KEY = queryKeys.manageUsers.all();
	const snapshot = () =>
		snapshotQueries(queryClient, [
			{ queryKey: BAN_SEARCH_KEY },
			{ queryKey: USERS_KEY },
		]);
	const setRole = (uuid: string, role: string) => {
		for (const key of [BAN_SEARCH_KEY, USERS_KEY]) {
			updateQueryData<UserList>(queryClient, { queryKey: key }, (prev) => ({
				...prev,
				users: prev.users.map((u) => (u.uuid === uuid ? { ...u, role } : u)),
			}));
		}
	};
	const reconcile = () =>
		invalidateQueries(queryClient, [
			{ queryKey: BAN_SEARCH_KEY },
			{ queryKey: USERS_KEY },
		]);

	const handleBan = async () => {
		const uuid = targetUUID;
		if (!uuid) return;
		setBanError("");
		setBanning(true);
		try {
			await runOptimistic({
				snapshot,
				apply: () => setRole(uuid, BAN_ROLE),
				restore: (snap) => restoreQueries(queryClient, snap),
				request: () => updateUserRole(uuid, BAN_ROLE),
				settle: reconcile,
				onError: (error) => setBanError(toastActionError(error, t("封禁失败"))),
				onSuccess: () => {
					setConfirmBan(false);
					setTargetUUID("");
					toast.success(t("用户已封禁"));
				},
			});
		} finally {
			setBanning(false);
		}
	};

	const handleUnban = async (uuid: string) => {
		setUnbanningUUID(uuid);
		try {
			await runOptimistic({
				snapshot,
				apply: () => setRole(uuid, USER_ROLE),
				restore: (snap) => restoreQueries(queryClient, snap),
				request: () => updateUserRole(uuid, USER_ROLE),
				settle: reconcile,
				onError: (error) => toastActionError(error, t("解除封禁失败")),
				onSuccess: () => toast.success(t("已解除封禁")),
			});
		} finally {
			setUnbanningUUID(null);
		}
	};

	return (
		<ManagePage>
			<ManageHeader
				icon={<Ban size={20} />}
				title={t("封禁管理")}
				description={t("封禁后用户无法登录与访问")}
			/>

			<ManageSection
				title={t("已封禁用户")}
				description={t("{{p0}} 人", { p0: bannedUsers.length })}
				padded={false}
			>
				{isLoading ? (
					<BanSkeletonTable rows={4} />
				) : bannedUsers.length === 0 ? (
					<ManageEmpty>{t("暂无封禁用户")}</ManageEmpty>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full min-w-max text-sm">
							<thead>
								<BanTableHead />
							</thead>
							<tbody>
								{bannedUsers.map((user) => (
									<tr key={user.uuid} className={manageTableRowClass}>
										<td className="text-muted-foreground px-3 py-2 font-mono text-xs">
											{user.uuid.slice(0, 8)}
										</td>
										<td className="px-3 py-2 font-semibold">{user.name}</td>
										<td className="text-foreground px-3 py-2">
											{user.display_name || "—"}
										</td>
										<td className="px-3 py-2">
											<button
												type="button"
												className="text-muted-foreground hover:bg-muted inline-flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
												disabled={unbanningUUID === user.uuid}
												onClick={() => void handleUnban(user.uuid)}
											>
												<UserCheck size={14} />
												{t("解除封禁")}
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</ManageSection>

			<ManageSection
				title={t("添加封禁")}
				description={t("将用户角色设为 ban")}
			>
				<div className="flex flex-wrap items-end gap-3">
					<UserSearchSelect
						id="ban-user"
						value={targetUUID}
						onChange={(v) => setTargetUUID(String(v))}
						users={normalUsers}
						loading={isLoading}
						disabled={banning}
						searchValue={userSearch}
						onSearchInput={setUserSearch}
						onSearch={() => setUserQuery(userSearch.trim())}
					/>
					<Button
						type="button"
						variant="destructive"
						disabled={!targetUUID || banning}
						onClick={() => setConfirmBan(true)}
					>
						<Ban size={16} />
						{t("确认封禁")}
					</Button>
				</div>
			</ManageSection>

			<ConfirmModal
				open={confirmBan}
				title={t("封禁用户")}
				message={
					<span>
						{t("确认封禁「")}
						{targetUser?.display_name ||
							targetUser?.name ||
							`#${targetUUID.slice(0, 8)}`}
						{t("」？封禁后该用户无法登录与访问，可在上方列表解除。")}
						{banError && (
							<span className="text-destructive mt-2 block">{banError}</span>
						)}
					</span>
				}
				confirmText={t("封禁")}
				loading={banning}
				onClose={() => {
					setConfirmBan(false);
					setBanError("");
				}}
				onConfirm={handleBan}
			/>
		</ManagePage>
	);
}
