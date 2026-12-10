import type { DomainMember } from "@gospeak/api-client/domain";
import type { RoomRecord } from "@gospeak/api-client/room";
import ConfirmModal from "@/components/common/ConfirmModal";
import { memberDisplayName } from "@/components/manage/domain/DomainMemberTable";

export interface DomainConfirmModalsProps {
	kickTarget: DomainMember | null;
	kickError: string;
	kicking: boolean;
	onCloseKick: () => void;
	onConfirmKick: () => void;
	deletingRoom: RoomRecord | null;
	deleteError: string;
	deleting: boolean;
	onCloseDeleteRoom: () => void;
	onConfirmDeleteRoom: () => void;
	pendingDeleteRole: string | null;
	roleSaving: boolean;
	onCloseDeleteRole: () => void;
	onConfirmDeleteRole: () => void;
}

export function DomainConfirmModals({
	kickTarget,
	kickError,
	kicking,
	onCloseKick,
	onConfirmKick,
	deletingRoom,
	deleteError,
	deleting,
	onCloseDeleteRoom,
	onConfirmDeleteRoom,
	pendingDeleteRole,
	roleSaving,
	onCloseDeleteRole,
	onConfirmDeleteRole,
}: DomainConfirmModalsProps) {
	return (
		<>
			<ConfirmModal
				open={!!kickTarget}
				title="移出成员"
				message={
					<span>
						确认将 {kickTarget ? memberDisplayName(kickTarget) : "该成员"}{" "}
						移出域？
						{kickError && (
							<span className="text-destructive mt-2 block">{kickError}</span>
						)}
					</span>
				}
				confirmText="移出"
				loading={kicking}
				onClose={onCloseKick}
				onConfirm={onConfirmKick}
			/>
			<ConfirmModal
				open={!!deletingRoom}
				title="删除房间"
				message={
					<span>
						确认删除房间 {deletingRoom?.name || "该房间"}？删除后不可恢复。
						{deleteError && (
							<span className="text-destructive mt-2 block">{deleteError}</span>
						)}
					</span>
				}
				confirmText="删除"
				loading={deleting}
				onClose={onCloseDeleteRoom}
				onConfirm={onConfirmDeleteRoom}
			/>
			<ConfirmModal
				open={!!pendingDeleteRole}
				title="删除角色"
				message={
					<span>
						确认删除角色「{pendingDeleteRole}」？该角色已配置的权限会一并移除。
					</span>
				}
				confirmText="删除"
				loading={roleSaving}
				onClose={onCloseDeleteRole}
				onConfirm={onConfirmDeleteRole}
			/>
		</>
	);
}
