import type { RemoteVideoTrackLike } from "@gospeak/sfu-client/types";
import { LogOut, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ScreenShareView from "./ScreenShareView";
import { t } from "@gospeak/i18n";

interface ScreenSharePlayerProps {
	track: RemoteVideoTrackLike;
	/** 悬浮在画面左上角的共享者标签 */
	label: string;
	/** 退出观看/预览：给了就在控件层渲染退出按钮（全屏时也在，不用先退全屏） */
	onExit?: () => void;
	/** 退出按钮文案：退出共享 / 退出预览 */
	exitLabel?: string;
}

/**
 * 屏幕共享播放器：画面 + 自绘控件层（共享者标签 / 退出 / 全屏）。
 *
 * 全屏挂在**容器**上而不是 <video> 上：原生 video 全屏会把兄弟节点的自绘控件
 * 一起挡在屏幕外，容器全屏才能让控件层跟着进去。退出按钮也放在这一层，
 * 全屏观看时仍能一键退出共享。
 */
export default function ScreenSharePlayer({
	track,
	label,
	onExit,
	exitLabel,
}: ScreenSharePlayerProps) {
	const wrapRef = useRef<HTMLDivElement>(null);
	const [fullscreen, setFullscreen] = useState(false);

	useEffect(() => {
		const sync = () =>
			setFullscreen(document.fullscreenElement === wrapRef.current);
		document.addEventListener("fullscreenchange", sync);
		return () => document.removeEventListener("fullscreenchange", sync);
	}, []);

	const toggleFullscreen = () => {
		const el = wrapRef.current;
		if (!el) return;
		// 全屏 API 在部分内嵌环境与 jsdom 里不存在：能力缺失时按钮退化为无操作，
		// 不为它另建一套降级视图。
		const action =
			document.fullscreenElement === el
				? document.exitFullscreen?.()
				: el.requestFullscreen?.();
		void Promise.resolve(action).catch(() => {});
	};

	return (
		<div
			ref={wrapRef}
			className="bg-sunken relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-sm"
		>
			<ScreenShareView track={track} className="rounded-sm" />
			<span className="bg-popover border-border text-foreground pointer-events-none absolute top-2 left-2 rounded-sm border px-2 py-1 text-xs">
				{label}
			</span>
			{onExit && (
				<button
					type="button"
					className="bg-popover border-border text-foreground hover:bg-muted absolute top-2 right-2 flex cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs transition-colors"
					onClick={onExit}
				>
					<LogOut size={14} />
					<span>{exitLabel ?? t("退出共享")}</span>
				</button>
			)}
			<button
				type="button"
				className="bg-popover border-border text-foreground hover:bg-muted absolute right-2 bottom-2 flex size-8 cursor-pointer items-center justify-center rounded-sm border transition-colors"
				onClick={toggleFullscreen}
				aria-label={fullscreen ? t("退出全屏") : t("全屏观看")}
				title={fullscreen ? t("退出全屏") : t("全屏观看")}
			>
				{fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
			</button>
		</div>
	);
}
