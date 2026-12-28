import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button, Skeleton } from "@gospeak/components";
import { Headphones, Plus } from "lucide-react";
import { type Domain, getDomain } from "@gospeak/api-client/domain";
import AsyncState from "@/components/common/AsyncState";
import DomainIcon from "@/components/domain/DomainIcon";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { t } from "@gospeak/i18n";

/** 骨架卡片与真实域卡片同构：12 格圆角域图标 + 两行文字 + 进入按钮。 */
function DomainCardSkeletonRows({ cards }: { cards: number }) {
	return (
		<div className="grid gap-2 md:grid-cols-2 xl:grid-cols-1">
			{Array.from({ length: cards }, (_, i) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
					key={i}
					className="border-border flex min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-3"
				>
					<Skeleton className="size-12 shrink-0 rounded-xl" />
					<div className="min-w-0 flex-1">
						<Skeleton className="h-5 w-24" />
						<Skeleton className="mt-0.5 h-4 w-32" />
					</div>
					<Skeleton className="h-9 w-16 rounded-sm" />
				</div>
			))}
		</div>
	);
}

interface DiscoverMyDomainsProps {
	/** 当前用户是否有 domain:create 权限：有权限才在空态给「新建域」入口 */
	canCreate?: boolean;
	onCreate?: () => void;
}

function DiscoverMyDomains({ canCreate, onCreate }: DiscoverMyDomainsProps) {
	const navigate = useNavigate();
	const myUUIDs = useDomainStore((s) => s.myDomainUUIDs);
	const myDomainDetails = useDomainStore((s) => s.myDomainDetails);
	const loading = useDomainStore((s) => s.loading);

	const { data, isLoading: domainsLoading } = useQuery({
		queryKey: ["my-domains-list", myUUIDs.join(",")],
		queryFn: async (): Promise<{ domains: Domain[]; failed: number }> => {
			const state = useDomainStore.getState();
			const detailByUUID = new Map(
				state.myDomainDetails.map((domain) => [domain.uuid, domain]),
			);
			const results = await Promise.allSettled(
				myUUIDs.map(async (uuid) => {
					// myDomainDetails 是批量接口 loadMyDomains 已拿到的详情；
					// 复用它，避免每个 uuid 再发一次 getDomain 的 N+1。
					const cached = state.domainCache[uuid] ?? detailByUUID.get(uuid);
					if (cached) return cached;
					return getDomain(uuid);
				}),
			);
			const ok = results.filter(
				(r): r is PromiseFulfilledResult<Domain> => r.status === "fulfilled",
			);
			// 失败的域不能静默丢弃：否则"全部失败"时整块区域什么都不显示
			return {
				domains: ok.map((r) => r.value),
				failed: results.length - ok.length,
			};
		},
	});

	// 有快照详情就先渲染卡片，后台加载/刷新不再用骨架遮住已有内容
	const domains = data?.domains ?? myDomainDetails;
	const failedCount = data?.failed ?? 0;
	const hasDomains = myUUIDs.length > 0 && domains.length > 0;

	const openDomain = (domain: Domain) => {
		domainStore.setCurrentDomain(domain.uuid);
		void navigate({
			to: "/domain/$domainUUID",
			params: { domainUUID: domain.uuid },
		});
	};

	return (
		<div className="p-4 md:p-5">
			<AsyncState
				compact
				loading={
					!hasDomains && (loading || domainsLoading) && myUUIDs.length > 0
				}
				loadingText={t("正在加载我的域…")}
				skeleton={<DomainCardSkeletonRows cards={2} />}
				empty={!loading && !domainsLoading && myUUIDs.length === 0}
				emptyText={
					<span className="flex flex-col items-center gap-2 text-center">
						<span className="text-muted-foreground text-sm font-medium">
							{t("还没有加入任何域")}
						</span>
						<span className="text-faint-foreground max-w-md text-xs leading-relaxed">
							{canCreate
								? t(
										"在搜索框粘贴邀请码加入朋友的域，或点击「新建域」创建自己的语音空间。",
									)
								: t(
										"在搜索框粘贴邀请码加入朋友的域；需要创建自己的域时，请联系管理员授予创建域权限。",
									)}
						</span>
						{canCreate && (
							<Button size="sm" onClick={onCreate}>
								<Plus size={14} />
								{t("新建域")}
							</Button>
						)}
					</span>
				}
			>
				{failedCount > 0 && (
					<p className="text-warning mb-2 text-xs">
						{failedCount} {t("个域加载失败，未显示在列表中")}
					</p>
				)}
				{domains.length === 0 && failedCount > 0 && (
					<p className="text-faint-foreground text-sm">
						{t("已加入的域暂时都无法加载，请稍后刷新重试")}
					</p>
				)}
				{domains.length > 0 && (
					<div className="grid gap-2 md:grid-cols-2 xl:grid-cols-1">
						{domains.map((domain) => (
							<div
								key={domain.uuid}
								className="border-border hover:border-primary/30 hover:bg-muted/70 flex min-w-0 items-center gap-3 rounded-lg border bg-card px-3 py-3 transition-colors"
							>
								<DomainIcon
									name={domain.name}
									iconUrl={domain.icon_url}
									interactive={false}
								/>
								<div className="min-w-0 flex-1">
									<div className="truncate text-sm font-medium">
										{domain.name}
									</div>
									<div className="text-faint-foreground mt-0.5 truncate text-xs">
										{domain.description || t("暂无描述")}
									</div>
								</div>
								<button
									type="button"
									className="border-border hover:bg-muted inline-flex h-9 max-md:min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border px-3 text-sm transition-colors"
									onClick={() => openDomain(domain)}
								>
									<Headphones size={14} />
									{t("进入")}
								</button>
							</div>
						))}
					</div>
				)}
			</AsyncState>
		</div>
	);
}

export default DiscoverMyDomains;
