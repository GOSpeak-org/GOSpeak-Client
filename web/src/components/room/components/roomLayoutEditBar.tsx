import { Button } from "@gospeak/components";
import { ArrowUpDown, Check } from "lucide-react";
import { t } from "@gospeak/i18n";

export default function RoomLayoutEditBar({
	editing,
	saving,
	onToggle,
	onSave,
}: {
	editing: boolean;
	saving: boolean;
	onToggle: () => void;
	onSave: () => void;
}) {
	return (
		<div className="flex items-center gap-0.5">
			<Button
				type="button"
				size="xs"
				variant={editing ? "outline" : "ghost"}
				aria-label={editing ? t("退出编辑布局") : t("编辑布局与排序")}
				aria-pressed={editing}
				onClick={onToggle}
			>
				<ArrowUpDown size={14} />
			</Button>
			{editing && (
				<Button
					type="button"
					size="xs"
					disabled={saving}
					aria-label={t("保存布局")}
					onClick={onSave}
				>
					<Check size={14} />
				</Button>
			)}
		</div>
	);
}
