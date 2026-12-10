import type { DomainMember } from "@gospeak/api-client/domain";
import DomainMemberTable from "@/components/manage/domain/DomainMemberTable";
import { ManageSection } from "@/components/manage/ManageShell";
import { btnGhostXs } from "./shared";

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
			title="成员管理"
			description={`${members.length} 位成员`}
			className="min-w-0"
			padded={false}
			actions={
				<button
					type="button"
					className={btnGhostXs}
					disabled={loading || kicking}
					onClick={onRefresh}
				>
					刷新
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
