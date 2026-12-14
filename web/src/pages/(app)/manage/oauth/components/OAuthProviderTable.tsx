// biome-ignore-all lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
import { Skeleton } from "@gospeak/components";
import { Pencil, Trash2 } from "lucide-react";
import type { OAuthProvider } from "@gospeak/api-client/oauth";
import {
	ManageEmpty,
	ManageSection,
	ManageSkeletonRegion,
	ManageSkeletonTable,
	ManageTag,
	manageTableHeadClass,
	manageTableRowClass,
} from "@/components/manage/ManageShell";
import ProviderIcon from "@/components/oauth/ProviderIcon";
import { NATIVE_PROVIDERS } from "./presets";
import { t } from "@gospeak/i18n";

export interface OAuthProviderTableProps {
	loading: boolean;
	providers: OAuthProvider[];
	deletingId: number | null;
	onEdit: (p: OAuthProvider) => void;
	onDelete: (p: OAuthProvider) => void;
}

/** 占位行复用真实表格的 tr/td 与列宽，加载完成时列数不会塌陷。 */
function SkeletonRows({ rows }: { rows: number }) {
	return (
		<>
			{Array.from({ length: rows }, (_, i) => (
				<tr key={i} className={manageTableRowClass}>
					<td className="px-3 py-2">
						<Skeleton className="h-5 w-20" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-5 w-24" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-5 w-12" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-4 w-32" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="h-4 w-12" />
					</td>
					<td className="px-3 py-2">
						<Skeleton className="ml-auto size-11" />
					</td>
				</tr>
			))}
		</>
	);
}

/** 真实表头与骨架表头共用，列数不会漂移。 */
function OAuthTableHead() {
	return (
		<tr className={manageTableHeadClass}>
			<th className="px-3 py-2 text-left">{t("名称")}</th>
			<th className="px-3 py-2 text-left">{t("显示名称")}</th>
			<th className="px-3 py-2 text-left">{t("类型")}</th>
			<th className="px-3 py-2 text-left">{t("回调 URL")}</th>
			<th className="px-3 py-2 text-left">{t("状态")}</th>
			<th className="px-3 py-2 text-left">{t("操作")}</th>
		</tr>
	);
}

export default function OAuthProviderTable({
	loading,
	providers,
	deletingId,
	onEdit,
	onDelete,
}: OAuthProviderTableProps) {
	const isNative = (providerName: string) => NATIVE_PROVIDERS.has(providerName);

	const iconBtn =
		"hover:bg-muted inline-flex size-11 min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-sm transition-colors disabled:pointer-events-none disabled:opacity-50";

	return (
		<ManageSection title={t("已配置提供商")} padded={false}>
			{!loading && providers.length === 0 ? (
				<ManageEmpty>
					{t("暂无 OAuth 提供商配置，点击「添加」开始配置")}
				</ManageEmpty>
			) : loading ? (
				<ManageSkeletonTable
					label={t("正在加载 OAuth 提供商")}
					head={<OAuthTableHead />}
				>
					<SkeletonRows rows={4} />
				</ManageSkeletonTable>
			) : (
				<ManageSkeletonRegion className="overflow-x-auto">
					<table className="w-full min-w-max text-sm">
						<thead>
							<OAuthTableHead />
						</thead>
						<tbody>
							{providers.map((p) => (
								<tr key={p.id} className={manageTableRowClass}>
									<td className="px-3 py-2 font-medium">
										<div className="flex items-center gap-2">
											<ProviderIcon name={p.name} size={16} />
											<span className="font-mono">{p.name}</span>
										</div>
									</td>
									<td className="px-3 py-2">{p.display_name || "-"}</td>
									<td className="px-3 py-2">
										{isNative(p.name) ? (
											<ManageTag>{t("内置")}</ManageTag>
										) : (
											<ManageTag>{t("通用")}</ManageTag>
										)}
									</td>
									<td className="text-muted-foreground max-w-48 truncate px-3 py-2 text-xs">
										{p.redirect_url || "-"}
									</td>
									<td className="px-3 py-2">
										{p.enabled ? (
											<ManageTag>{t("启用")}</ManageTag>
										) : (
											<ManageTag>{t("已禁用")}</ManageTag>
										)}
									</td>
									<td className="px-3 py-2">
										<div className="flex gap-1">
											<button
												type="button"
												className={iconBtn}
												aria-label={t("编辑 {{p0}}", {
													p0: p.display_name || p.name,
												})}
												onClick={() => onEdit(p)}
											>
												<Pencil size={14} />
											</button>
											<button
												type="button"
												className={`${iconBtn} text-muted-foreground`}
												aria-label={t("删除 {{p0}}", {
													p0: p.display_name || p.name,
												})}
												disabled={deletingId === p.id}
												onClick={() => onDelete(p)}
											>
												{deletingId === p.id ? (
													<span className="border-primary border-t-primary size-3.5 animate-spin rounded-full border-2" />
												) : (
													<Trash2 size={14} />
												)}
											</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</ManageSkeletonRegion>
			)}
		</ManageSection>
	);
}
