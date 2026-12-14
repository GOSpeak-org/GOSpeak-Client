import type { ComponentProps } from "react";
import type { DomainRole } from "@gospeak/api-client/domain";
import DomainRolePanel from "@/components/manage/DomainRolePanel";
import { ManageSection } from "@/components/manage/ManageShell";
import { btnGhostXs } from "./shared";
import { t } from "@gospeak/i18n";

type RolePanelProps = ComponentProps<typeof DomainRolePanel>;

export interface RolesPanelProps {
	roles: DomainRole[];
	assignable: string[];
	loading: boolean;
	saving: boolean;
	error: string;
	onCreate: RolePanelProps["onCreate"];
	onUpdate: RolePanelProps["onUpdate"];
	onDelete: RolePanelProps["onDelete"];
	onRefresh: () => void;
}

export function RolesPanel({
	roles,
	assignable,
	loading,
	saving,
	error,
	onCreate,
	onUpdate,
	onDelete,
	onRefresh,
}: RolesPanelProps) {
	return (
		<ManageSection
			title={t("角色与权限")}
			description={t("配置域内角色的独立权限")}
			padded={false}
			className="min-w-0"
			actions={
				<button
					type="button"
					className={btnGhostXs}
					disabled={loading}
					onClick={onRefresh}
				>
					{t("刷新")}
				</button>
			}
		>
			<DomainRolePanel
				layout="panel"
				roles={roles}
				assignable={assignable}
				loading={loading}
				saving={saving}
				error={error}
				onCreate={onCreate}
				onUpdate={onUpdate}
				onDelete={onDelete}
			/>
		</ManageSection>
	);
}
