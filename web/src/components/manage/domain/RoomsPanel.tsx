import type { RoomRecord } from "@gospeak/api-client/room";
import DomainRoomTable from "@/components/manage/domain/DomainRoomTable";
import { ManageSection } from "@/components/manage/ManageShell";
import { CirclePlus } from "lucide-react";
import { btnGhostXs } from "./shared";
import { t } from "@gospeak/i18n";

export interface RoomsPanelProps {
	rooms: RoomRecord[];
	total: number;
	page: number;
	totalPages: number;
	loading: boolean;
	refreshing: boolean;
	error: string;
	canManageRooms: boolean;
	onPageChange: (page: number) => void;
	onRefresh: () => void;
	onEdit: (room: RoomRecord) => void;
	onDelete: (room: RoomRecord) => void;
	onCreate: () => void;
}

export function RoomsPanel({
	rooms,
	total,
	page,
	totalPages,
	loading,
	refreshing,
	error,
	canManageRooms,
	onPageChange,
	onRefresh,
	onEdit,
	onDelete,
	onCreate,
}: RoomsPanelProps) {
	return (
		<ManageSection
			title={t("房间管理")}
			description={t("{{total}} 个房间", { total: total })}
			padded={false}
			actions={
				<>
					<button
						type="button"
						className={btnGhostXs}
						disabled={loading || refreshing}
						onClick={onRefresh}
					>
						{t("刷新")}
					</button>
					{canManageRooms && (
						<button
							type="button"
							className="bg-primary text-primary-foreground hover:opacity-90 inline-flex h-7 max-md:min-h-11 cursor-pointer items-center gap-1 rounded-sm px-2 text-xs transition-opacity"
							onClick={onCreate}
						>
							<CirclePlus size={14} />
							{t("新建房间")}
						</button>
					)}
				</>
			}
		>
			<DomainRoomTable
				rooms={rooms}
				loading={loading}
				refreshing={refreshing}
				error={error}
				page={page}
				totalPages={totalPages}
				onPageChange={onPageChange}
				onRefresh={onRefresh}
				onEdit={onEdit}
				onDelete={onDelete}
			/>
		</ManageSection>
	);
}
