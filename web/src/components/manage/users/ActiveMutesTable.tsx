import type { MuteRecord } from "@gospeak/api-client/mute";
import {
	ManageTag,
	manageTableHeadClass,
	manageTableRowClass,
} from "@/components/manage/ManageShell";
import { formatRemaining } from "@/utils/format";
import { useVirtualizer } from "@tanstack/react-virtual";
import { UserCheck } from "lucide-react";
import { useRef } from "react";
import { ActiveMutesTableHead } from "./UsersSkeletons";
import { t } from "@gospeak/i18n";

export interface ActiveMutesTableProps {
	mutes: MuteRecord[];
	userMap: Map<string, string>;
	cancellingId: string | null;
	onCancel: (userUUID: string) => void;
}

/** 固定行高，避免虚拟滚动时逐行测量。 */
const MUTE_ROW_HEIGHT = 36;

/**
 * 活跃禁言列表：listMutes 接口无分页，条数可能很大。
 * 用虚拟滚动只渲染可视窗口内的行；表头 sticky，解除操作保持原样。
 */
export function ActiveMutesTable({
	mutes,
	userMap,
	cancellingId,
	onCancel,
}: ActiveMutesTableProps) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const virtualizer = useVirtualizer({
		count: mutes.length,
		getScrollElement: () => scrollRef.current,
		estimateSize: () => MUTE_ROW_HEIGHT,
		getItemKey: (index) => mutes[index]?.user_uuid ?? index,
		overscan: 8,
	});
	const virtualRows = virtualizer.getVirtualItems();
	const paddingTop = virtualRows.length ? virtualRows[0].start : 0;
	const paddingBottom = virtualRows.length
		? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
		: 0;

	return (
		<div ref={scrollRef} className="max-h-[360px] overflow-auto">
			<table className="w-full min-w-max text-sm">
				<thead className={`${manageTableHeadClass} bg-card sticky top-0 z-10`}>
					<ActiveMutesTableHead />
				</thead>
				<tbody>
					{paddingTop > 0 && (
						<tr style={{ height: paddingTop }}>
							<td colSpan={6} />
						</tr>
					)}
					{virtualRows.map((row) => {
						const mute = mutes[row.index];
						if (!mute) return null;
						return (
							<tr
								key={row.key}
								className={manageTableRowClass}
								style={{ height: MUTE_ROW_HEIGHT }}
							>
								<td className="px-3 py-2 font-medium">
									{userMap.get(mute.user_uuid) || `#${mute.user_uuid}`}
								</td>
								<td className="px-3 py-2">
									<ManageTag>
										{mute.permanent ? t("永久") : t("定时")}
									</ManageTag>
								</td>
								<td className="text-muted-foreground px-3 py-2 text-sm">
									{mute.permanent
										? "—"
										: formatRemaining(mute.expires_at ?? null)}
								</td>
								<td className="text-muted-foreground max-w-48 truncate px-3 py-2 text-sm">
									{mute.reason || "—"}
								</td>
								<td className="text-muted-foreground px-3 py-2 text-sm">
									{userMap.get(mute.muter_uuid) || `#${mute.muter_uuid}`}
								</td>
								<td className="px-3 py-2">
									<button
										type="button"
										className="text-muted-foreground hover:bg-muted inline-flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1 max-md:min-h-11 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
										disabled={cancellingId === mute.user_uuid}
										onClick={() => onCancel(mute.user_uuid)}
									>
										<UserCheck size={14} />
										{t("解除")}
									</button>
								</td>
							</tr>
						);
					})}
					{paddingBottom > 0 && (
						<tr style={{ height: paddingBottom }}>
							<td colSpan={6} />
						</tr>
					)}
				</tbody>
			</table>
		</div>
	);
}
