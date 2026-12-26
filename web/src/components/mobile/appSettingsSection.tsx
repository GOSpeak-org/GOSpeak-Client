import { createPush } from "@gospeak/platform";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { AboutContent } from "@/components/modal/settingModal/tab_item/about";
import { t } from "@gospeak/i18n";

/**
 * 移动端「应用设置」区块：关于/版本/日志 + 系统权限引导。
 *
 * 系统级能力只显示状态 + 跳转系统设置，不做应用内开关：
 * - 通知权限：checkPermissions() 读系统权限，未授予给跳转引导；
 * - 自启动：iOS 无此概念，__GOSPEAK_IOS__ 构建里整块剔除；Android 给应用详情页引导。
 */
function NotificationPermissionGuide() {
	const [state, setState] = useState<
		"granted" | "denied" | "prompt" | "prompt-with-rationale" | "loading"
	>("loading");

	useEffect(() => {
		let disposed = false;
		void createPush()
			.checkPermissions()
			.then((permission) => {
				if (!disposed) setState(permission);
			})
			.catch(() => {
				if (!disposed) setState("denied");
			});
		return () => {
			disposed = true;
		};
	}, []);

	return (
		<div className="border-border flex flex-col gap-2 border-t py-4">
			<h3 className="text-sm font-semibold">{t("通知权限")}</h3>
			<p className="text-muted-foreground text-xs">
				{state === "loading"
					? t("正在读取系统通知权限…")
					: state === "granted"
						? t("系统通知权限：已开启")
						: t("系统通知权限：未开启")}
			</p>
			{state !== "loading" && state !== "granted" && (
				<button
					type="button"
					className="border-border bg-card hover:bg-muted cursor-pointer rounded-sm border px-3 py-2 max-md:min-h-11 text-sm"
					aria-label={t("去系统设置开启通知权限")}
					onClick={() => {
						window.location.href = "app-settings:";
					}}
				>
					{t("去系统设置开启")}
				</button>
			)}
		</div>
	);
}

function AutoStartGuide() {
	return (
		<div className="border-border flex flex-col gap-2 border-t py-4">
			<h3 className="text-sm font-semibold">{t("自启动")}</h3>
			<p className="text-muted-foreground text-xs">
				{t(
					"Android 可在系统设置中允许 GOSpeak 开机自启，以便重启后自动恢复语音房间。",
				)}
			</p>
			<button
				type="button"
				className="border-border bg-card hover:bg-muted cursor-pointer rounded-sm border px-3 py-2 max-md:min-h-11 text-sm"
				aria-label={t("去系统设置开启自启动")}
				onClick={() => {
					window.location.href = "app-settings:";
				}}
			>
				{t("去系统设置开启")}
			</button>
		</div>
	);
}

export default function AppSettingsSection() {
	return (
		<details className="bg-card border-border group rounded-xl border shadow-sm">
			<summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold select-none [&::-webkit-details-marker]:hidden">
				<span>{t("应用设置")}</span>
				<ChevronDown
					size={16}
					className="text-muted-foreground shrink-0 transition-transform group-open:rotate-180"
				/>
			</summary>
			<div className="border-border border-t p-4">
				<AboutContent />
				<NotificationPermissionGuide />
				{!__GOSPEAK_IOS__ && <AutoStartGuide />}
			</div>
		</details>
	);
}
