import { Mic, MicOff } from "lucide-react";
import { useState } from "react";
import { t } from "@gospeak/i18n";

interface PreviewMember {
	name: string;
	initial: string;
	speaking: boolean;
	muted: boolean;
}

// 固定示例成员，对齐 Go overlay_view.go 的 hudRow：发言者排前、静音者显示 MicOff。
const MEMBERS: PreviewMember[] = [
	{ name: t("阿星"), initial: t("星"), speaking: true, muted: false },
	{ name: t("小微"), initial: t("微"), speaking: false, muted: true },
	{ name: t("老王"), initial: t("王"), speaking: false, muted: false },
];

/**
 * 覆盖层 HUD 的内嵌实时预览。HUD 是宿主用 Go ui.View 绘制的，弹窗无法直接
 * 渲染真实覆盖层，这里用 DOM 复刻其视觉与参数响应，随设置变化即时更新。
 */
export function OverlayPreview({
	enabled,
	opacity,
	scale,
}: {
	enabled: boolean;
	opacity: number;
	scale: number;
}) {
	const [dark, setDark] = useState(true);
	const effectiveScale = scale === 0 ? 1 : scale;

	return (
		<div
			data-testid="overlay-preview"
			className={`border-border bg-card flex flex-col gap-2 rounded-sm border px-3 py-2 ${
				enabled ? "" : "opacity-40"
			}`}
		>
			<div className="flex items-center justify-between gap-2">
				<span className="text-muted-foreground text-xs">{t("效果预览")}</span>
				<button
					type="button"
					aria-label={t("切换背景")}
					className="text-muted-foreground hover:text-foreground cursor-pointer text-xs"
					onClick={() => setDark((d) => !d)}
				>
					{dark ? t("深色背景") : t("浅色背景")}
				</button>
			</div>

			<div
				data-testid="overlay-preview-stage"
				className={`flex min-h-24 items-center justify-center overflow-hidden rounded-sm ${
					dark ? "bg-[var(--background)]" : "bg-[var(--card)]"
				}`}
			>
				<div
					data-testid="overlay-preview-content"
					className="flex flex-col gap-1"
					style={{
						opacity: String(opacity),
						transform: `scale(${effectiveScale})`,
						transformOrigin: "center",
					}}
				>
					{MEMBERS.map((m) => (
						<div key={m.name} className="flex items-center gap-1.5">
							<span
								className={`flex size-4 shrink-0 items-center justify-center rounded-full border-2 text-2xs leading-none ${
									m.speaking ? "border-[var(--success)]" : "border-transparent"
								}`}
								style={{
									background: "var(--primary)",
									color: "var(--primary-foreground)",
								}}
							>
								{m.initial}
							</span>
							{m.muted ? (
								<MicOff
									data-testid="overlay-muted-icon"
									size={12}
									className="text-muted-foreground"
								/>
							) : (
								<Mic
									size={12}
									className={
										m.speaking ? "text-foreground" : "text-muted-foreground"
									}
								/>
							)}
							<span
								data-testid="overlay-member-name"
								className={`text-xs ${m.speaking ? "font-bold" : ""}`}
								style={{
									color: m.speaking
										? "var(--foreground)"
										: "var(--muted-foreground)",
									textShadow: "0 1px 3px var(--overlay-scrim)",
								}}
							>
								{m.name}
							</span>
						</div>
					))}
				</div>
			</div>

			{!enabled && (
				<p className="text-muted-foreground text-xs">
					{t("覆盖层已关闭，开启后显示实际效果")}
				</p>
			)}
		</div>
	);
}
