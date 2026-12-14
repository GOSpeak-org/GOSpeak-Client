import { ManageSection } from "@/components/manage/ManageShell";
import {
	type DomainSettingsFormProps,
	DomainSettingsForm,
} from "./DomainSettingsForm";
import { t } from "@gospeak/i18n";

export function SettingsPanel(props: DomainSettingsFormProps) {
	return (
		<ManageSection
			title={t("域设置")}
			description={t("调整域名称、描述与公开状态")}
			className="min-w-0"
		>
			<DomainSettingsForm {...props} />
		</ManageSection>
	);
}
