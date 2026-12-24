import { Button, Skeleton } from "@gospeak/components";
import { Ban, Copy, History, Share2 } from "lucide-react";
import { type DomainInvite, inviteStatus } from "@gospeak/api-client/invite";
import { t } from "@gospeak/i18n";

const STATUS_LABEL: Record<ReturnType<typeof inviteStatus>, string> = {
	active: t("生效中"),
	expired: t("已过期"),
	exhausted: t("已用完"),
	disabled: t("已禁用"),
};

function usageText(invite: DomainInvite): string {
	const used = `${invite.used_count}`;
	return invite.max_uses > 0
		? `${used} / ${invite.max_uses}`
		: t("{{used}} / 不限", { used: used });
}

function expiryText(invite: DomainInvite): string {
	if (!invite.expires_at) return t("永久");
	return new Date(invite.expires_at).toLocaleString("zh-CN");
}

/** 占位行复用真实邀请码表的 6 列与单元格样式。 */
function SkeletonRows({ rows }: { rows: number }) {
	return (
		<>
			{Array.from({ length: rows }, (_, i) => (
				<tr
					// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
					key={`skeleton-${i}`}
					className="border-border border-b last:border-0"
				>
					<td className="py-2">
						<Skeleton className="h-5 w-20" />
					</td>
					<td className="py-2">
						<Skeleton className="h-4 w-24" />
					</td>
					<td className="py-2">
						<Skeleton className="h-4 w-28" />
					</td>
					<td className="py-2">
						<Skeleton className="h-4 w-14" />
					</td>
					<td className="py-2">
						<Skeleton className="h-4 w-12" />
					</td>
					<td className="py-2 text-right">
						<Skeleton className="ml-auto h-8 w-24" />
					</td>
				</tr>
			))}
		</>
	);
}

export default function InviteCodeTable({
	invites,
	loading,
	onDisable,
	onShowRedemptions,
	onCopyLink,
	onShare,
}: {
	invites: DomainInvite[];
	loading?: boolean;
	onDisable: (inviteID: number) => void;
	onShowRedemptions: (invite: DomainInvite) => void;
	/** 直接把完整邀请链接写入剪贴板（一键复制） */
	onCopyLink?: (invite: DomainInvite) => void;
	/** 打开分享弹窗（二维码 / 完整链接 / 深链） */
	onShare?: (invite: DomainInvite) => void;
}) {
	if (!loading && invites.length === 0) {
		return <p className="text-faint-foreground text-sm">{t("还没有邀请码")}</p>;
	}
	return (
		<div
			role={loading ? "status" : undefined}
			aria-live={loading ? "polite" : undefined}
			aria-busy={loading || undefined}
		>
			{loading && <span className="sr-only">{t("正在加载邀请码")}</span>}
			<table className="w-full text-sm" aria-busy={loading}>
				<thead>
					<tr className="text-muted-foreground border-border border-b text-left text-xs">
						<th className="py-2">{t("备注")}</th>
						<th className="py-2">{t("邀请码")}</th>
						<th className="py-2">{t("有效期")}</th>
						<th className="py-2">{t("已用 / 上限")}</th>
						<th className="py-2">{t("状态")}</th>
						<th className="py-2 text-right">{t("操作")}</th>
					</tr>
				</thead>
				<tbody>
					{loading ? (
						<SkeletonRows rows={4} />
					) : (
						invites.map((invite) => {
							const status = inviteStatus(invite);
							return (
								<tr
									key={invite.id}
									className="border-border border-b last:border-0"
								>
									<td className="py-2">{invite.label || "—"}</td>
									<td className="py-2">
										<code className="text-xs break-all">{invite.code}</code>
									</td>
									<td className="py-2 text-xs">{expiryText(invite)}</td>
									<td className="py-2 text-xs">{usageText(invite)}</td>
									<td className="py-2 text-xs">{STATUS_LABEL[status]}</td>
									<td className="py-2 text-right">
										<div className="inline-flex gap-1">
											{onCopyLink && (
												<Button
													variant="ghost"
													size="sm"
													aria-label={t("复制邀请链接")}
													title={t("复制邀请链接")}
													onClick={() => onCopyLink(invite)}
												>
													<Copy size={14} />
												</Button>
											)}
											{onShare && (
												<Button
													variant="ghost"
													size="sm"
													aria-label={t("分享邀请")}
													title={t("分享邀请")}
													onClick={() => onShare(invite)}
												>
													<Share2 size={14} />
												</Button>
											)}
											<Button
												variant="ghost"
												size="sm"
												aria-label={t("查看使用记录")}
												onClick={() => onShowRedemptions(invite)}
											>
												<History size={14} />
											</Button>
											{status !== "disabled" && (
												<Button
													variant="ghost"
													size="sm"
													onClick={() => onDisable(invite.id)}
												>
													<Ban size={14} />
													{t("禁用")}
												</Button>
											)}
										</div>
									</td>
								</tr>
							);
						})
					)}
				</tbody>
			</table>
		</div>
	);
}
