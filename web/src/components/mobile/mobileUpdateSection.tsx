import { Button } from "@gospeak/components";
import { useState } from "react";
import { checkMobileUpdate, type ClientUpdateInfo } from "@/utils/clientUpdate";
import { t } from "@/i18n";

type UpdateStatus =
	| "idle"
	| "checking"
	| "available"
	| "latest"
	| "incomparable"
	| "error";

/**
 * 移动端「检查更新」：只展示最新版本与发布说明，不下载、不安装。
 * 仅在 mobile 构建中挂载（见 about.tsx 的 __GOSPEAK_MOBILE__ 分支）。
 */
export function MobileUpdateSection() {
	const [status, setStatus] = useState<UpdateStatus>("idle");
	const [info, setInfo] = useState<ClientUpdateInfo | null>(null);
	const [error, setError] = useState("");

	const check = async () => {
		setStatus("checking");
		setError("");
		setInfo(null);
		try {
			const result = await checkMobileUpdate(__APP_VERSION__);
			setInfo(result);
			if (!result.comparable) setStatus("incomparable");
			else if (result.available) setStatus("available");
			else setStatus("latest");
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
			setStatus("error");
		}
	};

	return (
		<div className="flex flex-col gap-2">
			<div>
				<Button
					size="sm"
					variant="outline"
					disabled={status === "checking"}
					onClick={() => void check()}
				>
					{status === "checking" ? t("正在检查…") : t("检查更新")}
				</Button>
			</div>

			{status === "latest" && <p className="text-xs">{t("已是最新版本")}</p>}
			{status === "incomparable" && (
				<p className="text-muted-foreground text-xs">
					{t("当前版本无法比较，请前往发布页查看最新版本。")}
				</p>
			)}
			{status === "error" && (
				<p className="text-destructive text-xs" title={error}>
					{t("检查失败：")}
					{error}
				</p>
			)}

			{status === "available" && info && (
				<div className="border-border bg-muted/40 rounded-sm border px-3 py-2">
					<div className="text-sm">
						{t("发现新版本")}
						<span className="ml-2 font-medium">{info.latest}</span>
					</div>
					{info.notes ? (
						<div className="text-muted-foreground mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-xs">
							{info.notes}
						</div>
					) : null}
					{info.url && (
						<a
							href={info.url}
							target="_blank"
							rel="noreferrer"
							className="text-primary mt-2 inline-block text-xs hover:underline"
						>
							{t("前往发布页 ↗")}
						</a>
					)}
				</div>
			)}
		</div>
	);
}

export default MobileUpdateSection;
