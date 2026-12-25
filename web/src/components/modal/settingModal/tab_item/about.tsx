import { Button } from "@gospeak/components";
import {
	MOBILE_BUILD,
	createBrowser,
	createClientLog,
	inDesktop,
} from "@gospeak/platform";
import { useEffect, useState } from "react";
import { currentEntries } from "@gospeak/diagnostics";
import { exportLogFile } from "@gospeak/diagnostics/export";
import {
	clientUpdateSource,
	serverUpdateSource,
} from "@/components/update/sources";
import { UpdatePanel } from "@/components/update/updatePanel";
import { Page, Section } from "./shared";
import type { SettingTabConfig } from "./types";
import { t } from "@gospeak/i18n";

type ExportState =
	| { status: "idle" }
	| { status: "working" }
	| { status: "done"; file: string }
	| { status: "error"; message: string };

const REPO_URL = "https://github.com/GOSpeak-org/GOSpeak-Client";

/**
 * 关于/日志的可复用内容（不含 Page 壳），供桌面 tab 与移动端设置页共用。
 *
 * 版本与更新只有一处：客户端更新与服务端更新是两个独立分区，各自一个
 * 入口，共用一个 UpdatePanel。历史上这里曾同时存在「版本」卡片里的更新
 * 按钮与「软件更新」分区，两套版本号来源不同（前端构建版本 vs 宿主版本），
 * 同屏出现重复与「当前版本 未知」，已合并为单一事实源。
 *
 * 导出按钮在 Web 与桌面端共用同一个实现（exportLogFile），差异只在交付方式：
 * Web 走浏览器下载，桌面端由宿主接管下载并落到下载目录。
 */
export function AboutContent() {
	const [state, setState] = useState<ExportState>({ status: "idle" });
	const [count, setCount] = useState(0);
	const [logsPath, setLogsPath] = useState("");
	const [clientVersion, setClientVersion] = useState(__APP_VERSION__);
	const desktop = inDesktop();
	const browser = createBrowser();

	// 客户端更新源按运行环境固定：桌面 / 移动 / Web 各一个适配器，
	// 引用稳定，不会让 UpdatePanel 反复重新订阅。
	const [clientSource] = useState(clientUpdateSource);

	useEffect(() => {
		setCount(currentEntries().length);
		if (!desktop) return;
		void createClientLog()
			.logsPath()
			.then(setLogsPath)
			.catch(() => {});
	}, [desktop]);

	// 桌面端以宿主注入的版本为准：它才是 CheckRelease 用来比较的值。
	// 前端构建版本可能与宿主版本不一致，显示后者才能与「检查更新」自洽。
	useEffect(() => {
		let disposed = false;
		void clientSource
			.currentVersion()
			.then((v) => {
				if (!disposed && v) setClientVersion(v);
			})
			.catch(() => {});
		return () => {
			disposed = true;
		};
	}, [clientSource]);

	const runExport = async () => {
		setState({ status: "working" });
		try {
			const file = await exportLogFile(__APP_VERSION__);
			setState({ status: "done", file });
			setCount(currentEntries().length);
		} catch (e) {
			setState({
				status: "error",
				message: e instanceof Error ? e.message : String(e),
			});
		}
	};

	const reveal = async () => {
		try {
			await createClientLog().revealLogs();
		} catch {
			// 宿主不支持时静默；路径本身仍显示在界面上
		}
	};

	return (
		<>
			<Section title={t("版本")}>
				<div className="border-border bg-muted/40 flex flex-col gap-1 rounded-lg border p-4 text-sm">
					<div className="flex items-center justify-between gap-4">
						<span className="text-muted-foreground text-xs">
							{t("客户端版本")}
						</span>
						<span className="font-medium">{clientVersion}</span>
					</div>
					<div className="flex items-center justify-between gap-4">
						<span className="text-muted-foreground text-xs">
							{t("运行环境")}
						</span>
						<span className="font-medium">
							{desktop
								? t("桌面端")
								: MOBILE_BUILD
									? __GOSPEAK_IOS__
										? "iOS"
										: "Android"
									: t("浏览器")}
						</span>
					</div>
					<div className="flex items-center justify-between gap-4">
						<span className="text-muted-foreground text-xs">
							{t("项目地址")}
						</span>
						<a
							href={REPO_URL}
							target="_blank"
							rel="noreferrer"
							className="text-primary text-xs hover:underline"
							onClick={(e) => {
								if (!inDesktop()) return;
								e.preventDefault();
								void browser.openExternal(REPO_URL);
							}}
						>
							GitHub ↗
						</a>
					</div>
				</div>
			</Section>

			<Section title={t("客户端更新")}>
				<UpdatePanel source={clientSource} />
			</Section>

			<Section
				title={t("服务端更新")}
				desc={t("当前连接的服务端版本；检查会读取服务端发布记录。")}
			>
				<UpdatePanel source={serverUpdateSource} />
			</Section>

			<Section
				title={t("客户端日志")}
				desc={t(
					"记录前端错误与宿主日志（各保留最近若干条，7 天后自动过期）。导出为纯文本文件。",
				)}
			>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="sm"
						onClick={() => void runExport()}
						disabled={state.status === "working"}
					>
						{state.status === "working" ? t("正在导出…") : t("导出日志")}
					</Button>
					{desktop && (
						<Button size="sm" variant="outline" onClick={() => void reveal()}>
							{t("打开日志文件夹")}
						</Button>
					)}
				</div>

				{state.status === "done" && (
					<p className="text-xs">
						{desktop
							? t("已开始下载 {{p0}}，可在下载目录中找到。", { p0: state.file })
							: t("已下载 {{p0}}。", { p0: state.file })}
					</p>
				)}
				{state.status === "error" && (
					<p className="text-destructive text-xs" title={state.message}>
						{t("导出失败：")}
						{state.message}
					</p>
				)}

				<p className="text-muted-foreground text-xs">
					{t("当前已记录")}
					{count} {t("条")}
					{logsPath
						? t("；宿主日志目录：{{logsPath}}", { logsPath: logsPath })
						: ""}
				</p>
			</Section>
		</>
	);
}

function AboutForm() {
	return (
		<Page
			title={t("关于")}
			desc={t(
				"版本信息与客户端日志。遇到问题时导出日志文件附在反馈里，能显著加快定位。",
			)}
		>
			<AboutContent />
		</Page>
	);
}

const aboutTab: SettingTabConfig = {
	id: "about",
	label: t("关于"),
	icon: "info",
	component: AboutForm,
};

export default aboutTab;
