import { useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import DomainIcon from "@/components/domain/DomainIcon";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { t } from "@gospeak/i18n";

/**
 * 发现域页左栏：替代原来的「状态概览」统计卡。
 * 不展示连接状态/全零统计，直接列出已加入的域作为快捷入口；
 * 0 域时只给一行轻量空态，把首屏注意力留给主区的建域 / 加入 / 公开域列表。
 */
export default function DiscoverSideDomains() {
	const navigate = useNavigate();
	const domains = useDomainStore((s) => s.myDomainDetails);
	const loading = useDomainStore((s) => s.loading);

	useEffect(() => {
		void domainStore.ensureMyDomainsLoaded().catch(() => {});
	}, []);

	return (
		<div className="flex h-full min-h-0 flex-col overflow-hidden">
			<div
				className={`${cardHeaderClass} px-3`}
				title={t("点击直达已加入的语音域")}
			>
				<h2>{t("我的域")}</h2>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
				{loading && domains.length === 0 ? (
					<div className="text-muted-foreground flex items-center gap-2 py-4 text-sm">
						<Loader2 className="size-4 animate-spin" />
						{t("正在加载我的域…")}
					</div>
				) : domains.length === 0 ? (
					<div className="text-faint-foreground border-border flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-4 py-6 text-center">
						<p className="text-sm font-medium">{t("还没有加入任何域")}</p>
						<p className="text-xs leading-relaxed">
							{t("在搜索框粘贴邀请码即可加入朋友的域。")}
						</p>
					</div>
				) : (
					<ul className="flex flex-col gap-1.5">
						{domains.map((domain) => (
							<li key={domain.uuid} className="min-w-0">
								<button
									type="button"
									className="hover:bg-muted flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors"
									onClick={() => {
										domainStore.setCurrentDomain(domain.uuid);
										void navigate({
											to: "/domain/$domainUUID",
											params: { domainUUID: domain.uuid },
										});
									}}
								>
									<DomainIcon
										name={domain.name}
										iconUrl={domain.icon_url}
										interactive={false}
									/>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-sm font-medium">
											{domain.name}
										</span>
										<span className="text-faint-foreground mt-0.5 block truncate text-xs">
											{t("{{rooms}} 个房间 · {{members}} 位成员", {
												rooms: domain.room_count,
												members: domain.member_count,
											})}
										</span>
									</span>
								</button>
							</li>
						))}
					</ul>
				)}
			</div>
		</div>
	);
}
