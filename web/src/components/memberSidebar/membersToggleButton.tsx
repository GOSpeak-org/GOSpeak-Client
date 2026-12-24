import { Users } from "lucide-react";
import { iconButtonClass } from "@/layouts/common/iconButtonClass";
import { t } from "@gospeak/i18n";

/** 顶栏成员开关：宽屏切换常驻成员栏，紧凑模式开关右侧成员抽屉。 */
export default function MembersToggleButton({
	open,
	onToggle,
	controlsId,
}: {
	open: boolean;
	onToggle: () => void;
	controlsId?: string;
}) {
	return (
		<button
			type="button"
			className={iconButtonClass}
			data-active={open}
			onClick={onToggle}
			title={t("显示成员列表")}
			aria-label={t("显示成员列表")}
			aria-expanded={open}
			aria-controls={controlsId}
			data-members-toggle
		>
			<Users size={16} />
		</button>
	);
}
