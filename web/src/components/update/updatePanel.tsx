import { Button } from "@gospeak/components";
import { useEffect, useState } from "react";
import { t } from "@gospeak/i18n";
import type { UpdateCheckResult, UpdateSource } from "./types";

type Phase =
	| "idle"
	| "checking"
	| "latest"
	| "incomparable"
	/** 有新版本但当前平台没有匹配安装包。 */
	| "noasset"
	/** 有新版本，正在下载安装包（仅支持安装的源）。 */
	| "downloading"
	/** 安装包已落盘（仅支持安装的源）。 */
	| "installed"
	/** 有新版本，但该源只展示、不下载（移动端 / Web）。 */
	| "available"
	| "error";

interface Props {
	/** 适配器：决定数据从哪来、是否支持下载安装。 */
	source: UpdateSource;
	/** 区块说明文案（客户端 / 服务端各自不同）。 */
	description?: string;
}

/**
 * 统一的更新面板：桌面端、移动端、Web 与服务端更新共用同一套状态机与展示。
 *
 * 三端差异只允许体现在 UpdateSource 的能力上（是否支持下载安装、是否走
 * 宿主打开链接），不允许再复制一份按钮与提示文案——历史上关于页的客户端
 * 更新块与移动端 mobileUpdateSection 就是两份平行实现，同屏出现过重复。
 */
export function UpdatePanel({ source, description }: Props) {
	const [phase, setPhase] = useState<Phase>("idle");
	const [current, setCurrent] = useState("");
	const [result, setResult] = useState<UpdateCheckResult | null>(null);
	const [progress, setProgress] = useState(0);
	const [savedFile, setSavedFile] = useState("");
	const [error, setError] = useState("");

	const canInstall = typeof source.install === "function";

	useEffect(() => {
		let disposed = false;
		void source
			.currentVersion()
			.then((v) => {
				if (!disposed) setCurrent(v);
			})
			.catch(() => {});
		return () => {
			disposed = true;
		};
	}, [source]);

	useEffect(() => {
		if (!source.onProgress) return;
		return source.onProgress(setProgress);
	}, [source]);

	const run = async () => {
		setPhase("checking");
		setError("");
		setResult(null);
		setSavedFile("");
		try {
			const info = await source.check(current);
			setCurrent(info.current || current);
			setResult(info);
			if (!info.comparable) {
				setPhase("incomparable");
				return;
			}
			if (!info.available) {
				setPhase("latest");
				return;
			}
			if (!canInstall) {
				setPhase("available");
				return;
			}
			if (!info.assetUrl) {
				setPhase("noasset");
				return;
			}
			setPhase("downloading");
			setProgress(0);
			const file = await source.install?.(info);
			setSavedFile(file ?? info.assetName ?? "");
			setPhase("installed");
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
			setPhase("error");
		}
	};

	const openRelease = async () => {
		try {
			if (source.openReleasePage) {
				await source.openReleasePage();
				return;
			}
			if (result?.url) window.open(result.url, "_blank", "noreferrer");
		} catch {
			// 宿主不支持时静默：发布页链接仍展示在面板里
		}
	};

	const busy = phase === "checking" || phase === "downloading";
	const showNewVersion =
		result?.available === true &&
		(phase === "available" || phase === "downloading" || phase === "installed");

	return (
		<div className="flex flex-col gap-2">
			{description ? (
				<p className="text-muted-foreground text-xs">{description}</p>
			) : null}

			<div className="flex flex-wrap items-center gap-2">
				<Button
					size="sm"
					variant="outline"
					disabled={busy}
					onClick={() => void run()}
				>
					{phase === "checking" ? t("正在检查…") : t("检查更新")}
				</Button>
				{result?.url &&
				(phase === "available" || phase === "error" || phase === "noasset") ? (
					<Button
						size="sm"
						variant="outline"
						onClick={() => void openRelease()}
					>
						{t("前往发布页")}
					</Button>
				) : null}
			</div>

			{phase === "latest" && (
				<p className="text-xs">
					{t("已是最新版本")}
					{current ? `（${current}）` : ""}
				</p>
			)}
			{phase === "incomparable" && (
				<p className="text-muted-foreground text-xs">
					{t("当前版本无法比较，请前往发布页查看最新版本。")}
				</p>
			)}
			{phase === "noasset" && (
				<p className="text-xs">
					{t("发现新版本")}
					{result?.latest}
					{t("，但当前平台暂无匹配安装包，请前往发布页手动下载。")}
				</p>
			)}
			{phase === "error" && (
				<p className="text-destructive text-xs" title={error}>
					{t("检查/下载失败：")}
					{error}
				</p>
			)}
			{phase === "installed" && (
				<p className="text-xs">
					{t("已下载到 ~/Downloads/")}
					{savedFile}
				</p>
			)}

			{showNewVersion && result ? (
				<div className="border-border bg-muted/40 rounded-sm border px-3 py-2">
					<div className="text-sm">
						{t("发现新版本")}
						<span className="ml-2 font-medium">{result.latest}</span>
					</div>
					{result.notes ? (
						<div className="text-muted-foreground mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-xs">
							{result.notes}
						</div>
					) : null}
					{!canInstall && result.url ? (
						<a
							href={result.url}
							target="_blank"
							rel="noreferrer"
							className="text-primary mt-2 inline-block text-xs hover:underline"
						>
							{t("前往发布页 ↗")}
						</a>
					) : null}
				</div>
			) : null}

			{phase === "downloading" && (
				<>
					<div className="bg-border h-1.5 w-full overflow-hidden rounded-sm">
						<div
							className="bg-primary h-full transition-[width]"
							style={{ width: `${Math.round(progress * 100)}%` }}
						/>
					</div>
					<p className="text-muted-foreground text-xs">
						{t("正在下载")}
						{result?.assetName ?? ""}… {Math.round(progress * 100)}%
					</p>
				</>
			)}
		</div>
	);
}

export default UpdatePanel;
