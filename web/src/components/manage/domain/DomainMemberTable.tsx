import { getAsyncViewStatus, isBusy } from "@/utils/asyncViewState";
import {
	Skeleton,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@gospeak/components";
import { RefreshCw, UserX } from "lucide-react";
import type { DomainMember } from "@gospeak/api-client/domain";
import { t } from "@gospeak/i18n";

export interface DomainMemberTableProps {
	members: DomainMember[];
	ownerUUID?: string;
	currentUserUUID?: string;
	canKick?: boolean;
	kickDisabled?: boolean;
	loading?: boolean;
	refreshing?: boolean;
	error?: string | null;
	roles?: string[];
	canChangeRole?: boolean;
	onChangeRole?: (userUUID: string, roleName: string) => void;
	onRefresh?: () => void;
	onKick: (userUUID: string) => void;
}

export function roleLabel(role: string) {
	switch (role) {
		case "owner":
			return t("拥有者");
		case "admin":
			return t("管理员");
		case "guest":
			return t("访客");
		default:
			return t("成员");
	}
}

export function canChangeMemberRole(
	member: Pick<DomainMember, "user_uuid" | "role_name">,
	ownerUUID: string | undefined,
	currentUserUUID: string | undefined,
	canChangeRole: boolean,
	roles?: string[],
): boolean {
	return (
		canChangeRole &&
		!!roles?.length &&
		member.user_uuid !== ownerUUID &&
		member.user_uuid !== currentUserUUID &&
		member.role_name !== "owner"
	);
}

export function memberDisplayName(member: DomainMember) {
	return member.display_name || member.name || member.user_uuid;
}

export function canKickMember(
	member: Pick<DomainMember, "user_uuid">,
	ownerUUID: string | undefined,
	currentUserUUID: string | undefined,
	canKick: boolean,
) {
	return (
		canKick &&
		!!ownerUUID &&
		member.user_uuid !== ownerUUID &&
		member.user_uuid !== currentUserUUID
	);
}

export type MemberTableStatus =
	import("@/utils/asyncViewState").AsyncViewStatus;
export const getMemberTableStatus = (
	members: DomainMember[],
	loading: boolean,
	error: string | null,
) => getAsyncViewStatus({ hasData: members.length > 0, loading, error });
export const isMemberTableBusy = isBusy;

export function formatDate(value?: string) {
	if (!value) return "-";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	return date.toLocaleString();
}

const btnGhostXs =
	"hover:bg-muted inline-flex h-7 max-md:min-h-11 cursor-pointer items-center gap-1 rounded-sm px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50";

export default function DomainMemberTable(props: DomainMemberTableProps) {
	const members = props.members ?? [];
	const loading = props.loading ?? false;
	const refreshing = props.refreshing ?? false;
	const error = props.error || null;
	const busy = isMemberTableBusy(loading, refreshing);
	const status = getMemberTableStatus(members, loading, error);

	return (
		<div className="min-w-0">
			<div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
				<div className="flex items-center gap-2">
					<h2 className="font-semibold">{t("成员管理")}</h2>
					<span className="bg-muted text-muted-foreground inline-flex items-center rounded-full px-2 py-0.5 text-xs">
						{members.length}
					</span>
				</div>
				<div className="flex items-center gap-2">
					{refreshing && members.length > 0 && (
						<span className="text-muted-foreground text-xs">{t("刷新中")}</span>
					)}
					<button
						type="button"
						className={btnGhostXs}
						disabled={busy}
						onClick={() => props.onRefresh?.()}
					>
						{busy ? (
							<span className="border-primary border-t-primary size-3 animate-spin rounded-full border-2" />
						) : (
							<RefreshCw size={14} />
						)}
						{t("刷新")}
					</button>
				</div>
			</div>

			<div className="overflow-x-auto">
				<table className="w-full text-sm" aria-busy={busy}>
					<thead>
						<tr className="border-border bg-muted/50 text-muted-foreground border-b text-xs font-semibold tracking-wide">
							<th className="px-3 py-2 text-left font-semibold">{t("用户")}</th>
							<th className="px-3 py-2 text-left font-semibold">{t("角色")}</th>
							<th className="px-3 py-2 text-left font-semibold">
								{t("加入时间")}
							</th>
							<th className="px-3 py-2 text-right font-semibold">
								{t("操作")}
							</th>
						</tr>
					</thead>
					<tbody>
						{status === "loading" &&
							Array.from({ length: 5 }).map((_, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
								<tr key={`sk-${i}`} className="border-border border-b">
									<td className="px-3 py-2">
										<div className="flex flex-col">
											<Skeleton className="h-5 w-24" />
											<Skeleton className="h-4 w-32" />
										</div>
									</td>
									<td className="px-3 py-2">
										<Skeleton className="h-8 w-16" />
									</td>
									<td className="px-3 py-2">
										<Skeleton className="h-4 w-28" />
									</td>
									<td className="px-3 py-2">
										<Skeleton className="ml-auto h-7 w-16" />
									</td>
								</tr>
							))}
						{members.map((member) => {
							const canKick = canKickMember(
								member,
								props.ownerUUID,
								props.currentUserUUID,
								props.canKick ?? false,
							);
							const canRole = canChangeMemberRole(
								member,
								props.ownerUUID,
								props.currentUserUUID,
								props.canChangeRole ?? false,
								props.roles,
							);
							return (
								<tr key={member.user_uuid} className="border-border border-b">
									<td className="min-w-0 max-w-[260px] px-3 py-2">
										<div className="min-w-0">
											<div className="truncate font-medium">
												{memberDisplayName(member)}
											</div>
											<div className="text-faint-foreground truncate text-xs">
												{member.name ? `@${member.name}` : member.user_uuid}
											</div>
										</div>
									</td>
									<td className="px-3 py-2">
										{canRole ? (
											<Select
												value={member.role_name ?? ""}
												onValueChange={(next) =>
													props.onChangeRole?.(member.user_uuid, next)
												}
											>
												<SelectTrigger
													className="h-8 max-md:min-h-11 w-auto gap-1 px-2 text-xs"
													aria-label={t("角色 {{p0}}", {
														p0: memberDisplayName(member),
													})}
												>
													<SelectValue placeholder={t("未分配")} />
												</SelectTrigger>
												<SelectContent>
													{(props.roles ?? []).map((role) => (
														<SelectItem key={role} value={role}>
															{role}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										) : (
											<span className="bg-muted text-muted-foreground inline-flex items-center rounded-full px-2 py-0.5 text-xs">
												{roleLabel(member.role_name)}
											</span>
										)}
									</td>
									<td className="text-muted-foreground px-3 py-2 text-xs whitespace-nowrap">
										{formatDate(member.joined_at)}
									</td>
									<td className="px-3 py-2 text-right">
										{canKick && (
											<button
												type="button"
												className="border-destructive/50 text-destructive hover:bg-destructive/10 inline-flex h-7 max-md:min-h-11 cursor-pointer items-center gap-1 rounded-sm border px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
												aria-label={t("踢出 {{p0}}", { p0: member.user_uuid })}
												disabled={props.kickDisabled}
												onClick={() => props.onKick(member.user_uuid)}
											>
												<UserX size={14} />
												{t("踢出")}
											</button>
										)}
									</td>
								</tr>
							);
						})}
						{status === "empty" && (
							<tr>
								<td
									colSpan={4}
									className="text-faint-foreground py-10 text-center text-sm"
								>
									{t("暂无成员")}
								</td>
							</tr>
						)}
					</tbody>
				</table>

				{status === "error" && (
					<div
						role="alert"
						className="border-border bg-card flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm"
					>
						<span className="text-destructive">
							{t("成员加载失败：")}
							{error}
						</span>
						{props.onRefresh && (
							<button
								type="button"
								className="border-border hover:bg-muted inline-flex h-8 max-md:min-h-11 cursor-pointer items-center rounded-sm border px-3 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
								disabled={busy}
								onClick={() => props.onRefresh?.()}
							>
								{t("重试")}
							</button>
						)}
					</div>
				)}
				{status === "ready-with-error" && (
					<div
						role="alert"
						className="border-border bg-card flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm"
					>
						<span className="text-destructive">
							{t("成员刷新失败，已保留现有数据")}
						</span>
						{props.onRefresh && (
							<button
								type="button"
								className="border-border hover:bg-muted inline-flex h-8 max-md:min-h-11 cursor-pointer items-center rounded-sm border px-3 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
								disabled={busy}
								onClick={() => props.onRefresh?.()}
							>
								{t("刷新")}
							</button>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
