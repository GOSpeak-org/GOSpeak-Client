import { Skeleton } from "@gospeak/components";
import {
	manageTableHeadClass,
	manageTableRowClass,
} from "@/components/manage/ManageShell";
import { t } from "@gospeak/i18n";

/** 真实表头与骨架表头共用，列数随权限一致。 */
export function UsersTableHead({ canManageMute }: { canManageMute: boolean }) {
	return (
		<tr className={manageTableHeadClass}>
			<th className="w-16 px-3 py-2 text-left">ID</th>
			<th className="px-3 py-2 text-left">{t("用户名")}</th>
			<th className="px-3 py-2 text-left">{t("显示名")}</th>
			<th className="w-24 px-3 py-2 text-left">{t("角色")}</th>
			{canManageMute && (
				<th className="w-28 px-3 py-2 text-left">{t("禁言")}</th>
			)}
			<th className="w-48 px-3 py-2 text-left">{t("操作")}</th>
		</tr>
	);
}

export function UsersSkeletonTable({
	rows,
	canManageMute,
}: {
	rows: number;
	canManageMute: boolean;
}) {
	return (
		<div
			role="status"
			aria-live="polite"
			aria-busy="true"
			aria-label={t("正在加载用户")}
		>
			<span className="sr-only">{t("正在加载用户")}</span>
			<div className="hidden overflow-x-auto md:block">
				<table className="w-full min-w-max text-sm">
					<thead>
						<UsersTableHead canManageMute={canManageMute} />
					</thead>
					<tbody>
						{Array.from({ length: rows }, (_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
							<tr key={`skeleton-${i}`} className={manageTableRowClass}>
								<td className="px-3 py-2">
									<Skeleton className="h-4 w-12" />
								</td>
								<td className="px-3 py-2">
									<Skeleton className="h-5 w-24" />
								</td>
								<td className="px-3 py-2">
									<Skeleton className="h-5 w-24" />
								</td>
								<td className="px-3 py-2">
									<Skeleton className="h-5 w-16" />
								</td>
								{canManageMute && (
									<td className="px-3 py-2">
										<Skeleton className="h-5 w-14" />
									</td>
								)}
								<td className="px-3 py-2">
									<Skeleton className="h-8 w-32" />
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<ul
				data-slot="user-card-skeletons"
				className="flex flex-col gap-2 p-3 md:hidden"
			>
				{Array.from({ length: rows }, (_, i) => (
					<li
						// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位卡片，无业务主键
						key={`skeleton-card-${i}`}
						className="border-border bg-muted/30 rounded-lg border p-3"
					>
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0 flex-1">
								<Skeleton className="h-4 w-24" />
								<Skeleton className="mt-2 h-3 w-32" />
							</div>
							<Skeleton className="h-5 w-14" />
						</div>
						<div className="mt-3 flex items-center justify-between gap-2">
							<Skeleton className="h-5 w-14" />
							<Skeleton className="h-8 w-24" />
						</div>
					</li>
				))}
			</ul>
		</div>
	);
}

export function ActiveMutesTableHead() {
	return (
		<tr className={manageTableHeadClass}>
			<th className="px-3 py-2 text-left">{t("用户")}</th>
			<th className="w-20 px-3 py-2 text-left">{t("类型")}</th>
			<th className="w-32 px-3 py-2 text-left">{t("剩余时间")}</th>
			<th className="px-3 py-2 text-left">{t("原因")}</th>
			<th className="w-32 px-3 py-2 text-left">{t("操作者")}</th>
			<th className="w-24 px-3 py-2 text-left">{t("操作")}</th>
		</tr>
	);
}

export function ActiveMutesSkeletonTable({ rows }: { rows: number }) {
	return (
		<div
			role="status"
			aria-live="polite"
			aria-busy="true"
			className="overflow-x-auto"
			aria-label={t("正在加载活跃禁言")}
		>
			<span className="sr-only">{t("正在加载活跃禁言")}</span>
			<table className="w-full min-w-max text-sm">
				<thead>
					<ActiveMutesTableHead />
				</thead>
				<tbody>
					{Array.from({ length: rows }, (_, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
						<tr key={`skeleton-${i}`} className={manageTableRowClass}>
							<td className="px-3 py-2">
								<Skeleton className="h-5 w-24" />
							</td>
							<td className="px-3 py-2">
								<Skeleton className="h-5 w-14" />
							</td>
							<td className="px-3 py-2">
								<Skeleton className="h-5 w-24" />
							</td>
							<td className="px-3 py-2">
								<Skeleton className="h-5 w-28" />
							</td>
							<td className="px-3 py-2">
								<Skeleton className="h-5 w-20" />
							</td>
							<td className="px-3 py-2">
								<Skeleton className="h-7 w-16" />
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
