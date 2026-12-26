import { PhoneOff, Volume2 } from "lucide-react";
import { cn } from "@gospeak/components";
import MemberVolumePopover from "./components/memberVolumePopover";
import ScreenShareButton from "./ScreenShareButton";
import { useVoiceSessionContext } from "./VoiceSessionProvider";
import { t } from "@gospeak/i18n";

/**
 * 胶囊容器的连续曲率圆角（squircle，K=2，与侧栏按钮同档）。
 *
 * 尺寸仍由 rounded-full 决定（9999px 按高度收紧成半圆），这里只把端头曲线从圆弧换成超椭圆：
 * border-radius 画的圆弧在直边交界处曲率突变，corner-shape 让曲率从 0 连续增长，端头过渡更饱满。
 * corner-shape 目前只有 Chromium 与 Safari 27.3+ 支持，其余浏览器自动退回普通圆角。
 * 写成内联 style 是为了和同元素的 rounded-full 并存（tailwind-merge 不处理样式对象）。
 */
const PILL_SQUIRCLE = { cornerShape: "superellipse(2)" } as const;

/**
 * 语音舞台底部的悬浮控制胶囊：房间级动作（共享 / 断开）。
 *
 * 不含「成员」：成员列表开关归顶栏 ChannelHeader，同一屏只留一个入口。
 *
 * 麦克风与输出设备仍留在左下 UserBar —— 那里是全局音频入口，搬进房间视图会让
 * 同一个开关在页面其他位置失效。
 *
 * 「看别人的共享」时仍然渲染（贴右），否则那一刻屏幕上就只剩「退出共享」，
 * 想停掉自己的共享或直接断开都得先退出观看。
 *
 * 观看共享时额外挂一个「共享者音量」：此时成员卡被压成缩略档，卡上的音量入口
 * 又小又远，在胶囊里给一份就近的。
 */
export default function StageControlBar({
	side = "center",
	volumeTarget,
}: {
	/** center：随成员卡成组居中并吸底；right：观看共享时绝对定位贴右下，避让底部的切换条 */
	side?: "center" | "right";
	/** 观看他人共享时传入共享者，胶囊里多一个音量入口 */
	volumeTarget?: { identity: string; displayName: string };
}) {
	const { handleManualLeave } = useVoiceSessionContext();

	const pillBtn =
		"text-foreground hover:bg-muted flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors";

	return (
		<div
			style={PILL_SQUIRCLE}
			className={cn(
				"bg-popover border-border z-10 flex items-center gap-1 rounded-full border p-1.5",
				side === "center"
					? "sticky bottom-2 mx-auto"
					: "absolute right-3 bottom-4",
			)}
		>
			<ScreenShareButton
				className={cn(
					pillBtn,
					"data-[active=true]:bg-selected data-[active=true]:text-primary",
				)}
			/>
			{volumeTarget && (
				<MemberVolumePopover
					identity={volumeTarget.identity}
					displayName={volumeTarget.displayName}
					trigger={
						<button
							type="button"
							className={pillBtn}
							aria-label={t("调整 {{displayName}} 的音量", {
								displayName: volumeTarget.displayName,
							})}
						>
							<Volume2 size={20} />
						</button>
					}
				/>
			)}
			<span className="bg-border mx-1 h-6 w-px shrink-0" />
			<button
				type="button"
				className="bg-destructive text-destructive-foreground hover:opacity-90 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity"
				onClick={() => void handleManualLeave()}
				title={t("断开连接")}
				aria-label={t("断开连接")}
			>
				<PhoneOff size={20} />
			</button>
		</div>
	);
}
