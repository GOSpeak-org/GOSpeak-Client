import type { DomainMember } from "@gospeak/api-client/domain";
import DomainMemberTable from "@/components/manage/domain/DomainMemberTable";
import { ManageSection } from "@/components/manage/ManageShell";
import { btnGhostXs } from "./shared";
import { t } from "@gospeak/i18n";

export interface MembersPanelProps {
	members: DomainMember[];
	ownerUUID?: string;
	currentUserUUID?: string;
	canKick: boolean;
	canChangeRole: boolean;
	kicking: boolean;
	loading: boolean;
	error: string;
	roles: string[];
	onChangeRole: (userUUID: string, roleName: string) => void;
	onRefresh: () => void;
	onKick: (userUUID: string) => void;
}

export function MembersPanel({
	members,
	ownerUUID,
	currentUserUUID,
	canKick,
	canChangeRole,
	kicking,
	loading,
	error,
	roles,
	onChangeRole,
	onRefresh,
	onKick,
}: MembersPanelProps) {
	return (
		<ManageSection
			title={t("成员管理")}
			description={t("{{p0}} 位成员", { p0: members.length })}
			className="min-w-0"
			padded={false}
			actions={
				<button
					type="button"
					className={btnGhostXs}
					disabled={loading || kicking}
					onClick={onRefresh}
				>
					{t("刷新")}
				</button>
			}
		>
			<DomainMemberTable
				members={members}
				ownerUUID={ownerUUID}
				currentUserUUID={currentUserUUID}
				canKick={canKick}
				kickDisabled={kicking}
				loading={loading && members.length === 0}
				refreshing={(loading || kicking) && members.length > 0}
				error={error}
				roles={roles}
				canChangeRole={canChangeRole}
				onChangeRole={onChangeRole}
				onRefresh={onRefresh}
				onKick={onKick}
			/>
		</ManageSection>
	);
}
