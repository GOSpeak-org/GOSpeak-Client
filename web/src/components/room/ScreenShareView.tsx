import type { RemoteVideoTrackLike } from "@gospeak/sfu-client/types";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

/**
 * 把 provider 的视频 track 附到一个 <video> 上。
 * 屏幕共享本身不带音频（音频走独立的 audio track），所以默认静音播放。
 *
 * 容器铺满舞台，视频用 object-contain 在正中按原始比例缩放，不裁剪也不留黑边。
 * 这里刻意不渲染 <video controls>：原生控件条会盖住画面底部、与悬浮的退出/切换
 * 按钮抢位置，且是另一套视觉。控件由 ScreenSharePlayer 自绘。
 * forwardRef 暴露 <video> 本身。
 */
const ScreenShareView = forwardRef<
	HTMLVideoElement,
	{
		track: RemoteVideoTrackLike;
		className?: string;
		onClick?: () => void;
	}
>(({ track, className, onClick }, ref) => {
	const videoRef = useRef<HTMLVideoElement>(null);
	useImperativeHandle(ref, () => videoRef.current as HTMLVideoElement, []);

	useEffect(() => {
		const el = videoRef.current;
		if (!el) return;
		track.attach(el);

		const play = () => {
			void el.play().catch(() => {});
		};

		el.addEventListener("loadedmetadata", play);
		play();
		return () => {
			el.removeEventListener("loadedmetadata", play);
			track.detach(el);
		};
	}, [track]);

	return (
		<div
			className={`relative flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden ${className ?? ""}`}
		>
			<video
				ref={videoRef}
				autoPlay
				playsInline
				muted
				className="block h-full w-full object-contain"
				onClick={onClick}
			/>
		</div>
	);
});

ScreenShareView.displayName = "ScreenShareView";

export default ScreenShareView;
