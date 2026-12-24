import { Button, Input, toast } from "@gospeak/components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { PlugZap, RefreshCcw } from "lucide-react";
import { useState } from "react";
import { apiClient } from "@gospeak/api-client";
import {
	ManageHeader,
	ManageLoading,
	ManagePage,
	ManageSection,
	ManageTag,
	manageTableHeadClass,
	manageTableRowClass,
} from "@/components/manage/ManageShell";
import { denyAccess } from "@/utils/accessDenied";
import { hasPermission } from "@/access/permissions";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/manage/plugins/")({
	beforeLoad: () => {
		if (!hasPermission("role:manage")) {
			denyAccess();
		}
	},
	component: PluginsPage,
	staticData: { title: t("插件") },
});

interface PluginItem {
	plugin_id: string;
	name?: string;
	source: string;
	version: string;
	enabled: boolean;
	route_path: string;
}

const pluginList = () =>
	apiClient.get<{ items: PluginItem[] }>({ url: "/api/v1/plugin/list" });

function PluginsPage() {
	const queryClient = useQueryClient();
	const [source, setSource] = useState("");
	const [ref, setRef] = useState("");
	const [installing, setInstalling] = useState(false);

	const { data, isLoading, error } = useQuery({
		queryKey: ["manage-plugins"],
		queryFn: pluginList,
	});

	const items = data?.items ?? [];

	const refresh = async () => {
		await queryClient.invalidateQueries({ queryKey: ["manage-plugins"] });
	};

	const install = async () => {
		if (!source.trim()) {
			toast.error(t("请填写插件来源（Git 仓库地址或 tarball 地址）"));
			return;
		}
		setInstalling(true);
		try {
			await apiClient.post({
				url: "/api/v1/plugin/install",
				data: { source: source.trim(), ref: ref.trim() },
			});
			toast.success(t("插件已安装"));
			setSource("");
			setRef("");
			await refresh();
		} catch (err) {
			toastActionError(err, t("安装失败"));
		} finally {
			setInstalling(false);
		}
	};

	const lifecycle = async (action: string, item: PluginItem) => {
		try {
			await apiClient.post({
				url: `/api/v1/plugin/${action}`,
				data: { plugin_id: item.plugin_id },
			});
			toast.success(t("操作成功"));
			await refresh();
		} catch (err) {
			toastActionError(err, t("操作失败"));
		}
	};

	return (
		<ManagePage>
			<ManageHeader
				icon={<PlugZap size={20} />}
				title={t("插件")}
				description={t("安装、升级与热重载插件")}
				actions={
					<button
						type="button"
						className="hover:bg-muted flex size-9 cursor-pointer items-center justify-center rounded-sm transition-colors disabled:pointer-events-none disabled:opacity-50"
						onClick={() => void refresh()}
						disabled={installing}
						title={t("重新加载")}
					>
						<RefreshCcw size={16} />
					</button>
				}
			/>

			<ManageSection title={t("安装插件")}>
				<div className="flex flex-col gap-3">
					<div className="flex flex-wrap items-center gap-2">
						<Input
							className="min-w-72 flex-1"
							placeholder={t("Git 仓库地址或 .tar.gz 地址")}
							value={source}
							onChange={(e) => setSource(e.target.value)}
						/>
						<Input
							className="w-36"
							placeholder={t("版本/ref（可选）")}
							value={ref}
							onChange={(e) => setRef(e.target.value)}
						/>
						<Button onClick={() => void install()} disabled={installing}>
							{installing ? t("安装中...") : t("安装")}
						</Button>
					</div>
					<p className="text-faint-foreground text-2xs">
						{t("插件拉取后即被完全信任，拥有宿主能力；请只安装可信来源。")}
					</p>
				</div>
			</ManageSection>

			<ManageSection title={t("插件列表")}>
				{isLoading ? (
					<ManageLoading />
				) : error ? (
					<div className="text-destructive py-4 text-sm">
						{t("插件列表加载失败，请刷新重试")}
					</div>
				) : items.length === 0 ? (
					<div className="text-faint-foreground py-8 text-center text-sm">
						{t("暂无已安装插件")}
					</div>
				) : (
					<table className="w-full min-w-max text-sm">
						<thead className={manageTableHeadClass}>
							<tr>
								<th className="px-2 py-2 text-left">{t("插件 ID")}</th>
								<th className="px-2 py-2 text-left">{t("来源")}</th>
								<th className="px-2 py-2 text-left">{t("版本")}</th>
								<th className="px-2 py-2 text-left">{t("状态")}</th>
								<th className="px-2 py-2 text-right">{t("操作")}</th>
							</tr>
						</thead>
						<tbody>
							{items.map((item) => (
								<tr key={item.plugin_id} className={manageTableRowClass}>
									<td className="px-2 py-2 font-medium">{item.plugin_id}</td>
									<td className="text-muted-foreground max-w-64 truncate px-2 py-2">
										{item.source}
									</td>
									<td className="px-2 py-2">{item.version || "-"}</td>
									<td className="px-2 py-2">
										<ManageTag>
											{item.enabled ? t("已启用") : t("已停用")}
										</ManageTag>
									</td>
									<td className="px-2 py-2 text-right whitespace-nowrap">
										<Button
											variant="ghost"
											size="xs"
											onClick={() => void lifecycle("upgrade", item)}
										>
											{t("升级")}
										</Button>
										<Button
											variant="ghost"
											size="xs"
											onClick={() => void lifecycle("reload", item)}
										>
											{t("重载")}
										</Button>
										<Button
											variant="ghost"
											size="xs"
											onClick={() =>
												void lifecycle(
													item.enabled ? "disable" : "enable",
													item,
												)
											}
										>
											{item.enabled ? t("停用") : t("启用")}
										</Button>
										<Button
											variant="ghost"
											size="xs"
											onClick={() => void lifecycle("uninstall", item)}
										>
											{t("卸载")}
										</Button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</ManageSection>
		</ManagePage>
	);
}
