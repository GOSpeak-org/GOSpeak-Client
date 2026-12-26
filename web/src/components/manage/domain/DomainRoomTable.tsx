import { Skeleton } from "@gospeak/components";
import { Pencil, Trash2 } from "lucide-react";
import type { RoomRecord } from "@gospeak/api-client/room";
import { ManagePagination } from "@/components/manage/ManageShell";
import { canManageRoom } from "@/access/roomPermissions";
import { formatDate } from "./DomainMemberTable";
import { getAsyncViewStatus, isBusy } from "@/utils/asyncViewState";
import { t } from "@gospeak/i18n";

// 兼容既有 import：状态类型与推导函数从通用模块转发。
export type RoomTableStatus = import("@/utils/asyncViewState").AsyncViewStatus;
export const getRoomTableStatus = (
	rooms: RoomRecord[],
	loading: boolean,
	error: string | null,
) => getAsyncViewStatus({ hasData: rooms.length > 0, loading, error });
export const isRoomTableBusy = isBusy;

export function roomTypeLabel(type?: "text" | "voice") {
	return type === "text" ? t("文字") : t("语音");
}

export function canManageRoomAction(
	room: Pick<RoomRecord, "created_by" | "name" | "domain_uuid">,
	permission: "room:update" | "room:delete",
) {
	return canManageRoom(room, permission);
}

export interface DomainRoomTableProps {
	rooms: RoomRecord[];
	loading?: boolean;
	refreshing?: boolean;
	error?: string | null;
	page: number;
	totalPages: number;
	onPageChange: (page: number) => void;
	onRefresh?: () => void;
	onEdit: (room: RoomRecord) => void;
	onDelete: (room: RoomRecord) => void;
}

export default function DomainRoomTable(props: DomainRoomTableProps) {
	const rooms = props.rooms ?? [];
	const loading = props.loading ?? false;
	const refreshing = props.refreshing ?? false;
	const error = props.error || null;
	const busy = isRoomTableBusy(loading, refreshing);
	const status = getRoomTableStatus(rooms, loading, error);

	const btnSm =
		"border-border hover:bg-muted inline-flex h-8 max-md:min-h-11 cursor-pointer items-center gap-1 rounded-sm border px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50";

	return (
		<div className="min-w-0">
			<div className="overflow-x-auto">
				<table className="w-full text-sm" aria-busy={busy}>
					<thead>
						<tr className="border-border border-b">
							<th className="px-3 py-2 text-left">{t("名称")}</th>
							<th className="px-3 py-2 text-left">{t("类型")}</th>
							<th className="px-3 py-2 text-left">{t("创建者")}</th>
							<th className="px-3 py-2 text-left">{t("人数上限")}</th>
							<th className="px-3 py-2 text-left">{t("创建时间")}</th>
							<th className="px-3 py-2 text-right">{t("操作")}</th>
						</tr>
					</thead>
					<tbody>
						{status === "loading" &&
							Array.from({ length: 5 }).map((_, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
								<tr key={`sk-${i}`} className="border-border border-b">
									{Array.from({ length: 6 }).map((__, c) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架单元格，无业务主键
										<td key={`cell-${c}`} className="px-3 py-2">
											<Skeleton
												className={
													c === 0
														? "h-5 w-20"
														: c === 5
															? "ml-auto h-8 max-md:min-h-11 w-16"
															: "h-4 w-20"
												}
											/>
										</td>
									))}
								</tr>
							))}
						{rooms.map((room) => {
							const canEdit = canManageRoomAction(room, "room:update");
							const canDelete = canManageRoomAction(room, "room:delete");
							const showActions = canEdit || canDelete;
							return (
								<tr key={room.id} className="border-border border-b">
									<td className="min-w-0 max-w-[260px] px-3 py-2">
										<div className="truncate font-medium">
											{room.type === "text" ? "# " : ""}
											{room.name}
										</div>
									</td>
									<td className="px-3 py-2">
										<span className="bg-muted text-muted-foreground inline-flex items-center rounded-full px-2 py-0.5 text-xs">
											{roomTypeLabel(room.type)}
										</span>
									</td>
									<td className="text-muted-foreground px-3 py-2 text-xs">
										{room.created_by || "-"}
									</td>
									<td className="px-3 py-2 text-xs">{room.limit}</td>
									<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap">
										{formatDate(room.created_at)}
									</td>
									<td className="px-3 py-2 text-right">
										{showActions && (
											<div className="flex items-center justify-end gap-1">
												{canEdit && (
													<button
														type="button"
														className={btnSm}
														aria-label={t("编辑 {{p0}}", { p0: room.name })}
														onClick={() => props.onEdit(room)}
													>
														<Pencil size={14} />
														{t("编辑")}
													</button>
												)}
												{canDelete && (
													<button
														type="button"
														className="border-destructive/50 text-destructive hover:bg-destructive/10 inline-flex h-8 max-md:min-h-11 cursor-pointer items-center gap-1 rounded-sm border px-2 text-xs transition-colors"
														aria-label={t("删除 {{p0}}", { p0: room.name })}
														onClick={() => props.onDelete(room)}
													>
														<Trash2 size={14} />
														{t("删除")}
													</button>
												)}
											</div>
										)}
									</td>
								</tr>
							);
						})}
						{status === "empty" && (
							<tr>
								<td
									colSpan={6}
									className="text-faint-foreground py-10 text-center text-sm"
								>
									{t("暂无房间")}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>

			{status === "error" && (
				<div
					role="alert"
					className="border-border bg-card flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm"
				>
					<span className="text-destructive">
						{t("房间加载失败：")}
						{error}
					</span>
					{props.onRefresh && (
						<button
							type="button"
							className={btnSm}
							disabled={busy}
							onClick={() => props.onRefresh?.()}
						>
							{t("重试")}
						</button>
					)}
				</div>
			)}
			{status === "ready-with-error" && (
				<div
					role="alert"
					className="border-border bg-card flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm"
				>
					<span className="text-destructive">
						{t("房间刷新失败，已保留现有数据")}
					</span>
					{props.onRefresh && (
						<button
							type="button"
							className={btnSm}
							disabled={busy}
							onClick={() => props.onRefresh?.()}
						>
							{t("刷新")}
						</button>
					)}
				</div>
			)}

			<ManagePagination
				page={props.page}
				totalPages={props.totalPages}
				onPageChange={props.onPageChange}
			/>
		</div>
	);
}
