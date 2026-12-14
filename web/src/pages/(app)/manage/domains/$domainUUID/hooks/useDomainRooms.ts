import { useState } from "react";
import { toast } from "@gospeak/components";
import { useQuery } from "@tanstack/react-query";
import { type Domain, getRoomLayout } from "@gospeak/api-client/domain";
import {
	deleteRoom,
	listRooms,
	type RoomRecord,
} from "@gospeak/api-client/room";
import { apiErrorMessage } from "@gospeak/api-client";
import { runOptimistic } from "@/utils/optimistic";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

export const ROOM_PAGE_SIZE = 10;

export function useDomainRooms(uuid: string, domain?: Domain | null) {
	const [rooms, setRooms] = useState<RoomRecord[]>([]);
	const [total, setTotal] = useState(0);
	const [page, setPage] = useState(1);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState("");
	const [editingRoom, setEditingRoom] = useState<RoomRecord | null>(null);
	const [deletingRoom, setDeletingRoom] = useState<RoomRecord | null>(null);
	const [deleting, setDeleting] = useState(false);
	const [deleteError, setDeleteError] = useState("");
	const [createRoomOpen, setCreateRoomOpen] = useState(false);
	const totalPages = Math.max(1, Math.ceil(total / ROOM_PAGE_SIZE));

	const layoutQuery = useQuery({
		queryKey: ["room-layout", uuid],
		queryFn: () => getRoomLayout(uuid),
		enabled: !!domain,
	});

	// 刷新路径（刷新按钮 / onRefresh / onCreated）保留旧数据，走 refreshing 分支；
	// 切域必须显式清空并置 loading，见 resetForDomain。
	async function fetchRooms(targetPage: number) {
		setError("");
		if (rooms.length > 0) setRefreshing(true);
		else setLoading(true);
		try {
			const result = await listRooms(targetPage, ROOM_PAGE_SIZE, uuid);
			setRooms(result.rooms);
			setTotal(result.total);
			setPage(result.page);
		} catch (err) {
			setError(apiErrorMessage(err));
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}

	function resetForDomain() {
		setRooms([]);
		setTotal(0);
		setPage(1);
		setError("");
		setLoading(true);
	}

	async function confirmDeleteRoom() {
		const room = deletingRoom;
		if (!room) return;
		setDeleting(true);
		setDeleteError("");
		const previous = { rooms, total };
		try {
			await runOptimistic({
				snapshot: () => previous,
				apply: () => {
					setRooms((prev) => prev.filter((r) => r.id !== room.id));
					setTotal((prev) => Math.max(0, prev - 1));
				},
				restore: (snap) => {
					setRooms(snap.rooms);
					setTotal(snap.total);
				},
				request: () => deleteRoom(room.id),
				settle: () => fetchRooms(page),
				onError: (err) =>
					setDeleteError(toastActionError(err, t("删除房间失败"))),
				onSuccess: () => {
					setDeletingRoom(null);
					toast.success(t("房间已删除"));
				},
			});
		} finally {
			setDeleting(false);
		}
	}

	return {
		rooms,
		total,
		page,
		loading,
		refreshing,
		error,
		totalPages,
		editingRoom,
		setEditingRoom,
		deletingRoom,
		setDeletingRoom,
		setDeleteError,
		deleting,
		deleteError,
		createRoomOpen,
		setCreateRoomOpen,
		layoutQuery,
		fetchRooms,
		resetForDomain,
		confirmDeleteRoom,
	};
}
