import type { BackendUser } from "@gospeak/api-client/auth";
import type { MuteRecord } from "@gospeak/api-client/mute";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@gospeak/components";
import {
	ManageTag,
	manageTableRowClass,
} from "@/components/manage/ManageShell";
import { formatRemaining } from "@/utils/format";
import {
	Clock,
	Gavel,
	Infinity as InfinityIcon,
	Trash,
	UserCheck,
} from "lucide-react";
import { UsersTableHead } from "./UsersSkeletons";
import { ROLES, iconBtnClass, roleLabel, selectClass } from "./shared";
import { t } from "@gospeak/i18n";

export interface UsersTableProps {
	users: BackendUser[];
	muteMap: Map<string, MuteRecord>;
	canManageMute: boolean;
	canUpdateUser: boolean;
	canDeleteUser: boolean;
	selfUUID: string | undefined;
	cancellingId: string | null;
	onRoleChange: (userUUID: string, newRole: string) => void;
	onMute: (userUUID: string) => void;
	onUnmute: (userUUID: string) => void;
	onDelete: (userUUID: string) => void;
}

function MuteStatus({ mute }: { mute?: MuteRecord }) {
	if (!mute) return <ManageTag>{t("正常")}</ManageTag>;
	return (
		<ManageTag>
			<span className="inline-flex items-center gap-1">
				{mute.permanent ? <InfinityIcon size={12} /> : <Clock size={12} />}
				{mute.permanent ? t("永久") : formatRemaining(mute.expires_at ?? null)}
			</span>
		</ManageTag>
	);
}

function UserActions({
	user,
	muted,
	isSelf,
	canManageMute,
	canUpdateUser,
	canDeleteUser,
	cancellingId,
	onRoleChange,
	onMute,
	onUnmute,
	onDelete,
}: {
	user: BackendUser;
	muted: boolean;
	isSelf: boolean;
	canManageMute: boolean;
	canUpdateUser: boolean;
	canDeleteUser: boolean;
	cancellingId: string | null;
	onRoleChange: (userUUID: string, newRole: string) => void;
	onMute: (userUUID: string) => void;
	onUnmute: (userUUID: string) => void;
	onDelete: (userUUID: string) => void;
}) {
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			{canUpdateUser && (
				<Select
					value={user.role}
					disabled={isSelf}
					onValueChange={(next) => onRoleChange(user.uuid, next)}
				>
					<SelectTrigger
						className={selectClass}
						aria-label={t("角色 {{p0}}", {
							p0: user.display_name || user.name,
						})}
					>
						<SelectValue placeholder="—" />
					</SelectTrigger>
					<SelectContent>
						{ROLES.map((r) => (
							<SelectItem key={r} value={r}>
								{roleLabel(r)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			)}
			{canManageMute &&
				(muted ? (
					<button
						type="button"
						className={iconBtnClass}
						title={t("解除禁言")}
						disabled={cancellingId === user.uuid}
						onClick={() => onUnmute(user.uuid)}
					>
						<UserCheck size={14} />
					</button>
				) : (
					<button
						type="button"
						className={iconBtnClass}
						title={t("禁言")}
						onClick={() => onMute(user.uuid)}
					>
						<Gavel size={14} />
					</button>
				))}
			{canDeleteUser && !isSelf && (
				<button
					type="button"
					className={iconBtnClass}
					title={t("删除用户")}
					onClick={() => onDelete(user.uuid)}
				>
					<Trash size={14} />
				</button>
			)}
		</div>
	);
}

export function UsersTable({
	users,
	muteMap,
	canManageMute,
	canUpdateUser,
	canDeleteUser,
	selfUUID,
	cancellingId,
	onRoleChange,
	onMute,
	onUnmute,
	onDelete,
}: UsersTableProps) {
	return (
		<>
			<table className="hidden w-full min-w-max text-sm md:table">
				<thead>
					<UsersTableHead canManageMute={canManageMute} />
				</thead>
				<tbody>
					{users.map((user) => {
						const mute = muteMap.get(user.uuid);
						const muted = !!mute;
						const isSelf = selfUUID === user.uuid;
						return (
							<tr
								key={user.uuid}
								className={`${manageTableRowClass} ${muted ? "bg-muted/40" : ""}`}
							>
								<td className="text-muted-foreground px-3 py-2 font-mono text-xs">
									{user.uuid.slice(0, 8)}
								</td>
								<td className="px-3 py-2">
									<div className="text-foreground font-medium">{user.name}</div>
								</td>
								<td className="text-muted-foreground px-3 py-2">
									{user.display_name || "—"}
								</td>
								<td className="px-3 py-2">
									<ManageTag>{roleLabel(user.role)}</ManageTag>
								</td>
								{canManageMute && (
									<td className="px-3 py-2">
										<MuteStatus mute={mute} />
									</td>
								)}
								<td className="px-3 py-2">
									<UserActions
										user={user}
										muted={muted}
										isSelf={isSelf}
										canManageMute={canManageMute}
										canUpdateUser={canUpdateUser}
										canDeleteUser={canDeleteUser}
										cancellingId={cancellingId}
										onRoleChange={onRoleChange}
										onMute={onMute}
										onUnmute={onUnmute}
										onDelete={onDelete}
									/>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
			<ul data-slot="user-cards" className="flex flex-col gap-2 p-3 md:hidden">
				{users.map((user) => {
					const mute = muteMap.get(user.uuid);
					const muted = !!mute;
					const isSelf = selfUUID === user.uuid;
					return (
						<li
							key={user.uuid}
							className={`border-border bg-muted/30 rounded-lg border p-3 ${muted ? "bg-muted/40" : ""}`}
						>
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<div className="text-foreground truncate text-sm font-medium">
										{user.name}
									</div>
									<div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
										<span className="truncate">{user.display_name || "—"}</span>
										<span className="text-faint-foreground font-mono">
											{user.uuid.slice(0, 8)}
										</span>
									</div>
								</div>
								{canManageMute && <MuteStatus mute={mute} />}
							</div>
							<div className="mt-3 flex flex-wrap items-center justify-between gap-2">
								<ManageTag>{roleLabel(user.role)}</ManageTag>
								<UserActions
									user={user}
									muted={muted}
									isSelf={isSelf}
									canManageMute={canManageMute}
									canUpdateUser={canUpdateUser}
									canDeleteUser={canDeleteUser}
									cancellingId={cancellingId}
									onRoleChange={onRoleChange}
									onMute={onMute}
									onUnmute={onUnmute}
									onDelete={onDelete}
								/>
							</div>
						</li>
					);
				})}
			</ul>
		</>
	);
}
