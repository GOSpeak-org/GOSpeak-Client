import {
	JoinRequestTable,
	type JoinRequestTableProps,
} from "@/components/manage/domain/JoinRequestTable";
import { ManageSection } from "@/components/manage/ManageShell";
import { t } from "@gospeak/i18n";

export function JoinRequestsPanel({
	counts,
	...tableProps
}: JoinRequestTableProps) {
	return (
		<ManageSection
			title={t("加入申请")}
			description={t("{{p0}} 条待审核", { p0: counts.pending ?? 0 })}
			className="min-w-0"
		>
			<JoinRequestTable counts={counts} {...tableProps} />
		</ManageSection>
	);
}
