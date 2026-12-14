import type { RoomLayoutView } from "@gospeak/api-client/domain";
import DomainRoomLayoutPanel from "@/components/manage/DomainRoomLayoutPanel";
import { ManageSection } from "@/components/manage/ManageShell";
import { apiErrorMessage } from "@gospeak/api-client";
import { t } from "@gospeak/i18n";

export interface RoomLayoutPanelProps {
	domainUUID: string;
	layout?: RoomLayoutView;
	isError: boolean;
	error: unknown;
	onSaved: () => void;
}

export function RoomLayoutPanel({
	domainUUID,
	layout,
	isError,
	error,
	onSaved,
}: RoomLayoutPanelProps) {
	return (
		<ManageSection
			title={t("分组与排序")}
			description={t("自定义房间在侧边栏的分组与显示顺序")}
			className="min-w-0"
		>
			{layout ? (
				<DomainRoomLayoutPanel
					domainUUID={domainUUID}
					layout={layout}
					onSaved={onSaved}
				/>
			) : (
				<div className="text-muted-foreground px-3 py-4 text-xs">
					{isError ? apiErrorMessage(error) : t("正在加载分组布局...")}
				</div>
			)}
		</ManageSection>
	);
}
