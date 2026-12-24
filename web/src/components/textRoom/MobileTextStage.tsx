import { Hash, Lock } from "lucide-react";
import { useState } from "react";
import PasswordModal from "@/components/room/components/passwordModal";
import { useDomainStore } from "@/stores/domainStore";
import { type RoomInfo, useSocketStore } from "@/stores/socketStore";
import { textRoomStore, useTextRoomStore } from "@/stores/textRoomStore";
import TextRoomPanel from "./TextRoomPanel";
import { t } from "@gospeak/i18n";

/**
 * 移动端房间舞台「文字」tab 的入口。
 *
 * 桌面端靠左栏文字频道列表选频道，手机上没有左栏：没选频道时不能只甩一句
 * 「从左侧选择一个文字频道」，这里直接列出当前域的文字频道让用户点进去。
 */
export default function MobileTextStage() {
	const textRoom = useTextRoomStore((s) => s.textRoom);
	const domainUUID = useDomainStore((s) => s.currentDomainUUID);
	const rooms = useSocketStore((s) => s.rooms);
	const [passwordRoom, setPasswordRoom] = useState<RoomInfo | null>(null);

	if (textRoom) return <TextRoomPanel />;

	const textRooms = rooms.filter(
		(room) =>
			room.type === "text" && (room.domain_uuid || "") === (domainUUID || ""),
	);

	const openRoom = (room: RoomInfo) => {
		if (room.has_password) {
			setPasswordRoom(room);
			return;
		}
		textRoomStore.joinTextRoom({
			uuid: room.uuid,
			name: room.name,
			domain_uuid: room.domain_uuid,
		});
	};

	return (
		<div className="bg-card flex h-full flex-col">
			<div className="text-muted-foreground px-4 pt-4 pb-1 text-xs font-semibold">
				{t("文字频道")}
			</div>
			{textRooms.length === 0 ? (
				<div className="text-faint-foreground flex flex-1 flex-col items-center justify-center gap-2 text-sm select-none">
					<Hash size={32} strokeWidth={1.5} />
					<span>{t("当前域还没有文字频道")}</span>
				</div>
			) : (
				<ul className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
					{textRooms.map((room) => (
						<li key={room.uuid || room.name}>
							<button
								type="button"
								onClick={() => openRoom(room)}
								className="hover:bg-muted active:bg-selected flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors"
							>
								<Hash size={16} className="text-muted-foreground shrink-0" />
								<span className="min-w-0 flex-1 truncate">{room.name}</span>
								{room.has_password && (
									<Lock size={14} className="text-muted-foreground shrink-0" />
								)}
							</button>
						</li>
					))}
				</ul>
			)}
			{passwordRoom && (
				<PasswordModal
					room={passwordRoom}
					onClose={() => setPasswordRoom(null)}
				/>
			)}
		</div>
	);
}
