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
		<table className="w-full min-w-max text-sm">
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
									{muted ? (
										<ManageTag>
											<span className="inline-flex items-center gap-1">
												{mute?.permanent ? (
													<InfinityIcon size={12} />
												) : (
													<Clock size={12} />
												)}
												{mute?.permanent
													? t("永久")
													: formatRemaining(mute?.expires_at ?? null)}
											</span>
										</ManageTag>
									) : (
										<ManageTag>{t("正常")}</ManageTag>
									)}
								</td>
							)}
							<td className="px-3 py-2">
								<div className="flex items-center gap-1.5">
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
							</td>
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}
