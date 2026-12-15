import { Mic, MicOff } from "lucide-react";
import { type CSSProperties, useState } from "react";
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
 * 与 Go 侧 `hudText`（TextShadow + TextStroke 光晕）对齐：HUD 没有底板，
 * 文字靠描边光晕 + 投影在任意游戏画面上保持可读。paint-order 让描边画在
 * 字形下方，只有一半宽度外扩成光晕，不会吃掉笔画。
 */
const TEXT_HALO: CSSProperties = {
	textShadow: "0 1px 4px var(--overlay-scrim)",
	WebkitTextStroke: "1.5px var(--overlay-scrim)",
	paintOrder: "stroke fill",
};

/**
 * 覆盖层 HUD 的内嵌实时预览。HUD 是宿主用 Go ui.View 绘制的，弹窗无法直接
 * 渲染真实覆盖层，这里用 DOM 复刻其视觉与参数响应，随设置变化即时更新。
 * 无底板纯文字，排版对齐 Go 的 hudView：字距小标、房间行、双列成员行。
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
					className="flex flex-col"
					style={{
						width: 240,
						opacity: String(opacity),
						transform: `scale(${effectiveScale})`,
						transformOrigin: "center",
					}}
				>
					<div className="flex items-center">
						<span
							className="text-2xs font-bold tracking-widest"
							style={{ ...TEXT_HALO, color: "var(--primary)" }}
						>
							GOSPEAK
						</span>
						<span
							className="text-2xs ml-auto"
							style={{ ...TEXT_HALO, color: "var(--muted-foreground)" }}
						>
							{t("{{p0}} 人", { p0: MEMBERS.length })}
						</span>
					</div>
					<div className="mt-0.5 flex items-center gap-1.5">
						<span
							aria-hidden
							className="size-1.5 rounded-full"
							style={{ background: "var(--success)" }}
						/>
						<span
							className="text-sm font-semibold"
							style={{ ...TEXT_HALO, color: "var(--foreground)" }}
						>
							{t("开黑小队")}
						</span>
					</div>

					<div className="mt-1.5 flex flex-col">
						{MEMBERS.map((m) => (
							<div key={m.name} className="flex h-7 items-center gap-2">
								<span
									aria-hidden
									className="w-0.5 rounded-full"
									style={{
										height: 18,
										background: m.speaking ? "var(--success)" : "transparent",
									}}
								/>
								<span
									className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 text-2xs leading-none ${
										m.speaking
											? "border-[var(--success)]"
											: "border-transparent"
									}`}
									style={{
										background: "var(--primary)",
										color: "var(--primary-foreground)",
									}}
								>
									{m.initial}
								</span>
								<span
									data-testid="overlay-member-name"
									className={`text-sm ${m.speaking ? "font-bold" : ""}`}
									style={{
										...TEXT_HALO,
										color: m.speaking
											? "var(--foreground)"
											: "var(--muted-foreground)",
									}}
								>
									{m.name}
								</span>
								{m.muted ? (
									<MicOff
										data-testid="overlay-muted-icon"
										size={12}
										className="text-muted-foreground ml-auto"
									/>
								) : (
									<Mic
										size={12}
										className={`ml-auto ${
											m.speaking
												? "text-[var(--success)]"
												: "text-muted-foreground"
										}`}
									/>
								)}
							</div>
						))}
					</div>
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
