// biome-ignore-all lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
import { Button, Skeleton } from "@gospeak/components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { getDomain, myDomains } from "@gospeak/api-client/domain";
import { useState } from "react";
import AsyncState from "@/components/common/AsyncState";
import CreateDomainModal from "@/components/domain/CreateDomainModal";
import {
	ManageHeader,
	ManagePage,
	ManageSection,
	ManageSkeletonRegion,
} from "@/components/manage/ManageShell";
import { useHasPermission } from "@/access/permissions";
import { t } from "@gospeak/i18n";

/** 骨架行与真实域管理行同构：两行文字 + 管理按钮。 */
function DomainRowSkeletonRows({ rows }: { rows: number }) {
	return (
		<ManageSkeletonRegion className="divide-border divide-y">
			{Array.from({ length: rows }, (_, i) => (
				<div
					key={i}
					className="flex items-center justify-between gap-3 px-4 py-3"
				>
					<div className="min-w-0">
						<Skeleton className="h-5 w-24" />
						<Skeleton className="mt-1 h-4 w-40" />
					</div>
					<Skeleton className="h-9 w-16 rounded-sm" />
				</div>
			))}
		</ManageSkeletonRegion>
	);
}

export const Route = createFileRoute("/(app)/manage/domains/")({
	component: RouteComponent,
	staticData: { title: t("域管理") },
});

function RouteComponent() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	// 新建域入口按服务端下发的 domain:create 权限显隐（与发现域页同一口径）。
	const canCreateDomain = useHasPermission("domain:create");
	const [createOpen, setCreateOpen] = useState(false);
	const {
		data: uuids,
		isLoading: uuidsLoading,
		isError: uuidsError,
		refetch: refetchUUIDs,
	} = useQuery({
		queryKey: ["manage-domains-uuids"],
		queryFn: myDomains,
	});
	const {
		data: domains,
		isLoading: domainsLoading,
		isError: domainsError,
		refetch: refetchDomains,
	} = useQuery({
		queryKey: ["manage-domains-list", uuids?.join(",")],
		queryFn: async () => {
			const ids = uuids ?? [];
			const settled = await Promise.allSettled(ids.map((id) => getDomain(id)));
			const ok = settled.filter(
				(
					r,
				): r is PromiseFulfilledResult<Awaited<ReturnType<typeof getDomain>>> =>
					r.status === "fulfilled",
			);
			// 部分失败不能静默丢弃：让调用方知道列表不完整
			return {
				domains: ok.map((r) => r.value),
				failed: settled.length - ok.length,
			};
		},
		enabled: !!uuids,
	});

	const failedCount = domains?.failed ?? 0;

	return (
		<ManagePage>
			<ManageHeader
				title={t("域管理")}
				description={t("管理我加入的语音域")}
				actions={
					canCreateDomain ? (
						<Button size="sm" onClick={() => setCreateOpen(true)}>
							{t("新建域")}
						</Button>
					) : undefined
				}
			/>
			<ManageSection title={t("我的域")} padded={false}>
				<AsyncState
					loading={uuidsLoading || domainsLoading}
					loadingText={t("正在加载你的域…")}
					skeleton={<DomainRowSkeletonRows rows={4} />}
					error={
						uuidsError || domainsError
							? t("域列表加载失败，请检查网络后重试")
							: null
					}
					onRetry={() => {
						void refetchUUIDs();
						void refetchDomains();
					}}
					empty={!!domains && domains.domains.length === 0}
					emptyText={t("暂无域，去「发现域」创建或加入一个")}
					compact
				>
					{failedCount > 0 && (
						<div className="border-warning/30 bg-warning/10 text-warning mx-4 mt-3 rounded-sm border px-3 py-2 text-xs">
							{failedCount} {t("个域的信息加载失败，列表中未显示")}
						</div>
					)}
					{domains && domains.domains.length > 0 && (
						<div className="divide-border divide-y">
							{domains.domains.map((domain) => (
								<div
									key={domain.uuid}
									className="flex items-center justify-between gap-3 px-4 py-3"
								>
									<div className="min-w-0">
										<div className="truncate font-medium">{domain.name}</div>
										<div className="text-faint-foreground truncate text-xs">
											{domain.description || t("暂无描述")}
										</div>
									</div>
									<Link
										to="/manage/domains/$domainUUID"
										params={{ domainUUID: domain.uuid }}
										className="border-border hover:bg-muted inline-flex h-9 shrink-0 items-center rounded-sm border px-3 text-sm transition-colors"
									>
										{t("管理")}
									</Link>
								</div>
							))}
						</div>
					)}
				</AsyncState>
			</ManageSection>
			{canCreateDomain && (
				<CreateDomainModal
					open={createOpen}
					onClose={() => setCreateOpen(false)}
					onCreated={(domain) => {
						void queryClient.invalidateQueries({
							queryKey: ["manage-domains-uuids"],
						});
						navigate({
							to: "/domain/$domainUUID",
							params: { domainUUID: domain.uuid },
						});
					}}
				/>
			)}
		</ManagePage>
	);
}

export default RouteComponent;
