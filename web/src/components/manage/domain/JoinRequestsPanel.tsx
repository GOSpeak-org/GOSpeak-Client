import {
	JoinRequestTable,
	type JoinRequestTableProps,
} from "@/components/manage/domain/JoinRequestTable";
import { ManageSection } from "@/components/manage/ManageShell";

export function JoinRequestsPanel({
	counts,
	...tableProps
}: JoinRequestTableProps) {
	return (
		<ManageSection
			title="加入申请"
			description={`${counts.pending ?? 0} 条待审核`}
			className="min-w-0"
		>
			<JoinRequestTable counts={counts} {...tableProps} />
		</ManageSection>
	);
}
