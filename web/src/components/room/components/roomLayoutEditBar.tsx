import { ArrowUpDown } from "lucide-react";
import TooltipIconButton from "@/components/common/tooltipIconButton";
import { t } from "@gospeak/i18n";

export default function RoomLayoutEditBar({
	editing,
	onToggle,
}: {
	editing: boolean;
	onToggle: () => void;
}) {
	if (editing) {
		return (
			<button
				type="button"
				className="text-muted-foreground hover:bg-selected hover:text-foreground flex h-7 cursor-pointer items-center rounded-md px-2 text-xs transition-colors"
				onClick={onToggle}
			>
				{t("取消")}
			</button>
		);
	}
	return (
		<TooltipIconButton label={t("编辑布局与排序")} onClick={onToggle}>
			<ArrowUpDown size={16} />
		</TooltipIconButton>
	);
}
