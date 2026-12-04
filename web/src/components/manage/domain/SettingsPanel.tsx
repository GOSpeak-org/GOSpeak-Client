import { ManageSection } from "@/components/manage/ManageShell";
import {
	type DomainSettingsFormProps,
	DomainSettingsForm,
} from "@/pages/(app)/manage/domains/$domainUUID/components/DomainSettingsForm";

export function SettingsPanel(props: DomainSettingsFormProps) {
	return (
		<ManageSection
			title="域设置"
			description="调整域名称、描述与公开状态"
			className="min-w-0"
		>
			<DomainSettingsForm {...props} />
		</ManageSection>
	);
}
