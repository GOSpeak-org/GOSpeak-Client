import { Button, toast } from "@gospeak/components";
import { useQuery } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
	type DomainDetail,
	getMyDomainsDetailed,
} from "@gospeak/api-client/domain";
import {
	createInvite,
	type DomainInvite,
	disableInvite,
	listInvites,
} from "@gospeak/api-client/invite";
import { useKeepAliveActive } from "@/components/common/keepAliveOutlet";
import DomainIcon from "@/components/domain/DomainIcon";
import ConfirmModal from "@/components/common/ConfirmModal";
import InviteCodeCreateModal from "@/components/domain/InviteCodeCreateModal";
import InviteCodeTable from "@/components/domain/InviteCodeTable";
import InviteRedemptionsPanel from "@/components/domain/InviteRedemptionsPanel";
import InviteShareModal from "@/components/domain/InviteShareModal";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { hasDomainPermission } from "@/access/domainPermissions";
import { domainInviteUrl } from "@/utils/domainInvite";
import { usePublicBaseUrl } from "@/utils/publicBaseUrl";
import { toastActionError } from "@/utils/toast";
import { createClipboard } from "@gospeak/desktop";
import { t } from "@gospeak/i18n";

const clipboard = createClipboard();

export default function InviteCodeManager() {
	const isActive = useKeepAliveActive();
	const publicBase = usePublicBaseUrl();
	const myDomainUUIDs = useDomainStore((s) => s.myDomainUUIDs);
	const [activeDomain, setActiveDomain] = useState<string | undefined>();
	const [invites, setInvites] = useState<DomainInvite[]>([]);
	const [loadingInvites, setLoadingInvites] = useState(false);
	const [createOpen, setCreateOpen] = useState(false);
	const [shareInvite, setShareInvite] = useState<DomainInvite | null>(null);
	const [redemptionsInvite, setRedemptionsInvite] =
		useState<DomainInvite | null>(null);
	const [disableTarget, setDisableTarget] = useState<DomainInvite | null>(null);
	const [disabling, setDisabling] = useState(false);

	useEffect(() => {
		void domainStore.loadMyDomains().catch(() => {});
	}, []);

	const { data: allDomains, isLoading: domainsLoading } = useQuery({
		queryKey: ["my-domains-detailed-invite", myDomainUUIDs.join(",")],
		queryFn: getMyDomainsDetailed,
		enabled: isActive,
	});
	// 邀请码写操作要求 domain:invite:manage（见后端 invite_handler）。
	// 只把用户真正能管理的域列入选择器，避免展示必然 403 的操作。
	const domains = (allDomains ?? []).filter((d) =>
		hasDomainPermission(d.uuid, "domain:invite:manage"),
	);

	useEffect(() => {
		if (!activeDomain && domains && domains.length > 0) {
			setActiveDomain(domains[0].uuid);
		}
	}, [activeDomain, domains]);

	useEffect(() => {
		if (!activeDomain || !isActive) return;
		let cancelled = false;
		setLoadingInvites(true);
		void listInvites(activeDomain)
			.then((list) => {
				if (!cancelled) setInvites(list);
			})
			.catch((error) => {
				if (!cancelled) toastActionError(error, t("加载邀请码失败"));
			})
			.finally(() => {
				if (!cancelled) setLoadingInvites(false);
			});
		return () => {
			cancelled = true;
		};
	}, [activeDomain, isActive]);

	async function refreshInvites() {
		if (!activeDomain) return;
		try {
			setInvites(await listInvites(activeDomain));
		} catch (error) {
			toastActionError(error, t("刷新邀请码失败"));
		}
	}

	async function handleCreate(params: {
		label: string;
		expiresInHours: number;
		maxUses: number;
	}) {
		if (
			!activeDomain ||
			!hasDomainPermission(activeDomain, "domain:invite:manage")
		)
			return;
		try {
			const created = await createInvite({
				domain_uuid: activeDomain,
				label: params.label,
				expires_in_hours: params.expiresInHours,
				max_uses: params.maxUses,
			});
			toast.success(t("邀请码已创建"));
			await refreshInvites();
			// 创建成功后立刻打开发分享弹窗：完整链接 + 一键复制，不用再去表格里找。
			if (created) setShareInvite(created);
		} catch (error) {
			toastActionError(error, t("创建邀请码失败"));
		}
	}

	async function handleCopyLink(invite: DomainInvite) {
		const url = domainInviteUrl(invite.code, publicBase);
		try {
			await clipboard.writeText(url);
			toast.success(t("邀请链接已复制"));
		} catch {
			toast.error(t("复制失败，请手动复制邀请链接"));
		}
	}

	async function handleDisable(inviteID: number) {
		if (
			!activeDomain ||
			!hasDomainPermission(activeDomain, "domain:invite:manage")
		)
			return;
		setDisabling(true);
		try {
			await disableInvite(activeDomain, inviteID);
			toast.success(t("邀请码已禁用"));
			setDisableTarget(null);
			await refreshInvites();
		} catch (error) {
			toastActionError(error, t("禁用邀请码失败"));
		} finally {
			setDisabling(false);
		}
	}

	if (domainsLoading) {
		return <p className="text-muted-foreground text-sm">{t("加载域列表…")}</p>;
	}

	if (domains.length === 0) {
		return (
			<div className="text-faint-foreground flex flex-col items-center justify-center gap-2 py-8">
				<Link2 size={24} />
				<p className="text-sm">
					{t("你没有可管理邀请码的域，需要域邀请管理权限。")}
				</p>
			</div>
		);
	}

	const current: DomainDetail | undefined = domains.find(
		(d) => d.uuid === activeDomain,
	);
	const shareUrl = shareInvite
		? domainInviteUrl(shareInvite.code, publicBase)
		: "";

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap gap-2">
					{domains.map((d) => (
						<button
							key={d.uuid}
							type="button"
							onClick={() => setActiveDomain(d.uuid)}
							className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
								d.uuid === activeDomain
									? "border-primary bg-selected"
									: "border-border hover:bg-muted"
							}`}
						>
							<DomainIcon
								name={d.name}
								iconUrl={d.icon_url}
								interactive={false}
							/>
							{d.name}
						</button>
					))}
				</div>
				<Button size="sm" onClick={() => setCreateOpen(true)}>
					{t("新建邀请码")}
				</Button>
			</div>

			{current && (
				<div className="flex gap-4">
					<div className="min-w-0 flex-1">
						<InviteCodeTable
							invites={invites}
							loading={loadingInvites}
							onDisable={(id) => {
								// 禁用不可恢复（界面没有重新启用入口）：先弹确认再执行
								const target = invites.find((invite) => invite.id === id);
								if (target) setDisableTarget(target);
								else void handleDisable(id);
							}}
							onShowRedemptions={(invite) => setRedemptionsInvite(invite)}
							onCopyLink={(invite) => void handleCopyLink(invite)}
							onShare={(invite) => setShareInvite(invite)}
						/>
					</div>
					{redemptionsInvite && (
						<InviteRedemptionsPanel
							domainUUID={current.uuid}
							invite={redemptionsInvite}
							onClose={() => setRedemptionsInvite(null)}
						/>
					)}
				</div>
			)}

			<InviteCodeCreateModal
				open={createOpen}
				onClose={() => setCreateOpen(false)}
				onCreate={handleCreate}
			/>

			{shareInvite && (
				<InviteShareModal
					open={!!shareInvite}
					inviteUrl={shareUrl}
					onClose={() => setShareInvite(null)}
				/>
			)}

			<ConfirmModal
				open={!!disableTarget}
				title={t("禁用邀请码")}
				message={
					<span>
						{t("确认禁用邀请码「{{p0}}」？", {
							p0: disableTarget?.label || disableTarget?.code || "",
						})}
						{t("已分享出去的链接会立即失效，且禁用后无法在界面上重新启用。")}
					</span>
				}
				confirmText={t("确认禁用")}
				confirmVariant="destructive"
				loading={disabling}
				onClose={() => setDisableTarget(null)}
				onConfirm={async () => {
					if (disableTarget) await handleDisable(disableTarget.id);
				}}
			/>
		</div>
	);
}
