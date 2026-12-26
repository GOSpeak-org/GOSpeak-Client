// biome-ignore-all lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Button, Skeleton, toast } from "@gospeak/components";
import {
	Clock,
	Gavel,
	Infinity as InfinityIcon,
	UserCheck,
	UserX,
} from "lucide-react";
import { useState } from "react";
import {
	cancelMute,
	createMute,
	listMutes,
	type MuteRecord,
} from "@gospeak/api-client/mute";
import { listUsers } from "@gospeak/api-client/user";
import ConfirmModal from "@/components/common/ConfirmModal";
import MuteDurationPicker from "@/components/manage/MuteDurationPicker";
import {
	ManageEmpty,
	ManageHeader,
	ManagePage,
	ManageSection,
	ManageSkeletonTable,
	ManageTag,
	manageTableHeadClass,
	manageTableRowClass,
} from "@/components/manage/ManageShell";
import UserSearchSelect from "@/components/manage/UserSearchSelect";
import { formatRemaining } from "@/utils/format";
import {
	invalidateQueries,
	restoreQueries,
	runOptimistic,
	snapshotQueries,
	updateQueryData,
} from "@/utils/optimistic";
import { queryKeys } from "@/utils/queryKeys";
import { denyAccess } from "@/utils/accessDenied";
import { hasPermission } from "@/access/permissions";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

/** 真实表头与骨架表头共用，列数不会漂移。 */
function MutesTableHead() {
	return (
		<tr className={manageTableHeadClass}>
			<th className="px-3 py-2 text-left">{t("用户")}</th>
			<th className="px-3 py-2 text-left">{t("类型")}</th>
			<th className="px-3 py-2 text-left">{t("剩余时间")}</th>
			<th className="px-3 py-2 text-left">{t("原因")}</th>
			<th className="px-3 py-2 text-left">{t("操作者")}</th>
			<th className="px-3 py-2 text-left">{t("操作")}</th>
		</tr>
	);
}

function MutesSkeletonTable({ rows }: { rows: number }) {
	return (
		<ManageSkeletonTable
			label={t("正在加载禁言列表")}
			ariaLabel={t("正在加载禁言列表")}
			head={<MutesTableHead />}
		>
			{Array.from({ length: rows }, (_, i) => (
				<tr key={i} className={manageTableRowClass}>
					<td className="px-3 py-2">
						<Skeleton className="h-5 w-24" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-5 w-16" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-4 w-24" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-4 w-28" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-4 w-20" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-6 w-16" />
					</td>
				</tr>
			))}
		</ManageSkeletonTable>
	);
}

export const Route = createFileRoute("/(app)/manage/mute/")({
	beforeLoad: () => {
		if (!hasPermission("mute:manage")) {
			denyAccess();
		}
	},
	component: MutePage,
	staticData: {
		title: t("禁言"),
	},
});

export default function MutePage() {
	const queryClient = useQueryClient();
	const { data: mutes = [], isLoading: mutesLoading } = useQuery({
		queryKey: ["manage-mutes-page"],
		queryFn: listMutes,
	});
	const [userSearch, setUserSearch] = useState("");
	const [userQuery, setUserQuery] = useState("");
	const { data: usersData, isLoading: usersLoading } = useQuery({
		queryKey: ["manage-mute-user-search", userQuery],
		queryFn: () => listUsers(1, 50, true, userQuery || undefined),
	});
	const [userUUID, setUserUUID] = useState<string | "">("");
	const [duration, setDuration] = useState(3600);
	const [permanent, setPermanent] = useState(false);
	const [reason, setReason] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [confirmMute, setConfirmMute] = useState(false);
	const [muteError, setMuteError] = useState("");
	const [cancellingId, setCancellingId] = useState<string | null>(null);

	const userMap = new Map<string, string>(
		(usersData?.users ?? []).map((u) => [
			u.uuid,
			`${u.display_name} (${u.name})`,
		]),
	);

	// 用户页与禁言页各自维护一份禁言缓存，写操作需要同时更新、同时对账。
	const MUTE_KEYS = [
		["manage-mutes-page"],
		queryKeys.manageMutes.all(),
	] as const;
	const snapshot = () =>
		snapshotQueries(
			queryClient,
			MUTE_KEYS.map((queryKey) => ({ queryKey })),
		);
	const updateMutes = (updater: (prev: MuteRecord[]) => MuteRecord[]) => {
		for (const queryKey of MUTE_KEYS) {
			updateQueryData<MuteRecord[]>(queryClient, { queryKey }, updater);
		}
	};
	const reconcile = () =>
		invalidateQueries(
			queryClient,
			MUTE_KEYS.map((queryKey) => ({ queryKey })),
		);

	const handleMute = async () => {
		const uid = userUUID;
		if (!uid) return;
		if (!permanent && duration <= 0) {
			toast.warning(t("请选择有效的禁言时长"));
			return;
		}
		setMuteError("");
		setSubmitting(true);
		const now = new Date().toISOString();
		const optimisticRecord: MuteRecord = {
			id: 0,
			uuid: `optimistic-${uid}`,
			user_uuid: uid,
			muter_uuid: "",
			duration,
			permanent,
			expires_at: permanent
				? null
				: new Date(Date.now() + duration * 1000).toISOString(),
			reason,
			created_at: now,
			updated_at: now,
		};
		try {
			await runOptimistic({
				snapshot,
				apply: () =>
					updateMutes((prev) => [
						...prev.filter((m) => m.user_uuid !== uid),
						optimisticRecord,
					]),
				restore: (snap) => restoreQueries(queryClient, snap),
				request: () =>
					createMute({ user_uuid: uid, duration, permanent, reason }),
				settle: reconcile,
				onError: (error) =>
					setMuteError(toastActionError(error, t("禁言失败"))),
				onSuccess: () => {
					setConfirmMute(false);
					setUserUUID("");
					setDuration(3600);
					setPermanent(false);
					setReason("");
					toast.success(permanent ? t("已永久禁言该用户") : t("用户已被禁言"));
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
				snapshot,
				apply: () =>
					updateMutes((prev) => prev.filter((m) => m.user_uuid !== uid)),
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

	const iconBox =
		"border-border bg-card text-faint-foreground flex size-8 max-md:size-11 items-center justify-center rounded-lg border";

	return (
		<ManagePage>
			<ManageHeader
				icon={<Gavel size={20} />}
				title={t("禁言管理")}
				description={t("查看并管理当前有效禁言")}
			/>

			<ManageSection
				title={t("当前禁言列表")}
				description={t("{{p0}} 条", { p0: mutes?.length || 0 })}
				padded={false}
				actions={
					<span className={iconBox}>
						<UserX size={16} />
					</span>
				}
			>
				{mutesLoading ? (
					<MutesSkeletonTable rows={4} />
				) : (mutes?.length || 0) === 0 ? (
					<ManageEmpty>{t("暂无禁言记录")}</ManageEmpty>
				) : (
					<div className="overflow-x-auto">
						<table className="w-full min-w-max text-sm">
							<thead>
								<MutesTableHead />
							</thead>
							<tbody>
								{mutes.map((mute) => (
									<tr key={mute.user_uuid} className={manageTableRowClass}>
										<td className="px-3 py-2 font-semibold">
											{userMap.get(mute.user_uuid) || `#${mute.user_uuid}`}
										</td>
										<td className="px-3 py-2">
											<ManageTag>
												<span className="inline-flex items-center gap-1">
													{mute.permanent ? (
														<InfinityIcon size={12} />
													) : (
														<Clock size={12} />
													)}
													{mute.permanent ? t("永久") : t("定时")}
												</span>
											</ManageTag>
										</td>
										<td className="text-foreground px-3 py-2 font-mono text-xs">
											{mute.permanent
												? t("永久")
												: formatRemaining(mute.expires_at)}
										</td>
										<td className="text-foreground max-w-40 truncate px-3 py-2 text-xs">
											{mute.reason || "—"}
										</td>
										<td className="text-foreground px-3 py-2 text-xs">
											{userMap.get(mute.muter_uuid) || `#${mute.muter_uuid}`}
										</td>
										<td className="px-3 py-2">
											<button
												type="button"
												className="text-muted-foreground hover:bg-muted inline-flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1 max-md:min-h-11 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
												disabled={cancellingId === mute.user_uuid}
												onClick={() => void handleCancelMute(mute.user_uuid)}
											>
												<UserCheck size={14} />
												{t("解除")}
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
				title={t("添加禁言")}
				description={t("选择用户与时长后立即生效")}
				actions={
					<span className={iconBox}>
						<Gavel size={16} />
					</span>
				}
			>
				<div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(280px,340px)_minmax(220px,280px)_minmax(200px,260px)]">
					<UserSearchSelect
						id="mute-user"
						value={userUUID}
						onChange={(v) => setUserUUID(String(v))}
						users={usersData?.users || []}
						loading={usersLoading}
						disabled={submitting}
						searchValue={userSearch}
						onSearchInput={setUserSearch}
						onSearch={() => setUserQuery(userSearch.trim())}
					/>

					<div className="min-w-0">
						<div className="text-muted-foreground mb-1 py-1 text-xs font-medium">
							{t("禁言时长")}
						</div>
						<MuteDurationPicker
							permanent={permanent}
							duration={duration}
							onChange={(value) => {
								setPermanent(value.permanent);
								setDuration(value.duration);
							}}
						/>
					</div>

					<div>
						<label
							className="text-muted-foreground mb-1 block py-1 text-xs font-medium"
							htmlFor="mute-reason"
						>
							{t("原因")}
						</label>
						<input
							id="mute-reason"
							type="text"
							className="border-input bg-card text-foreground focus-visible:ring-ring placeholder:text-faint-foreground flex h-9 max-md:min-h-11 w-full rounded-sm border px-3 text-sm focus-visible:outline-none focus-visible:ring-2"
							placeholder={t("违规发言")}
							value={reason}
							onChange={(e) => setReason(e.currentTarget.value)}
						/>
					</div>
				</div>

				<div className="mt-4 flex justify-end">
					<Button
						type="button"
						variant="destructive"
						disabled={!userUUID || submitting}
						onClick={() => setConfirmMute(true)}
					>
						<Gavel size={16} />
						{t("确认禁言")}
					</Button>
				</div>
			</ManageSection>

			<ConfirmModal
				open={confirmMute}
				title={t("禁言用户")}
				message={
					<span>
						{t("确认对「")}
						{userMap.get(userUUID) ?? `#${userUUID.slice(0, 8)}`}」
						{permanent
							? t("永久禁言")
							: t("禁言 {{p0}} 分钟", {
									p0: Math.max(1, Math.round(duration / 60)),
								})}
						{t("？该用户在禁言期间无法发言，可在上方列表提前解除。")}
						{muteError && (
							<span className="text-destructive mt-2 block">{muteError}</span>
						)}
					</span>
				}
				confirmText={t("禁言")}
				loading={submitting}
				onClose={() => {
					setConfirmMute(false);
					setMuteError("");
				}}
				onConfirm={handleMute}
			/>
		</ManagePage>
	);
}
