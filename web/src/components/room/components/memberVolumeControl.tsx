import { Slider } from "@gospeak/components";
import { Volume2, VolumeX } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "@gospeak/i18n";

export interface MemberVolumeControlProps {
	displayName: string;
	volume: number;
	isMuted: boolean;
	onVolumeChange: (volume: number) => void;
	onToggleMute: () => void;
	/**
	 * 自定义控件的插槽：卡片只负责决定「面板在哪弹」，面板里放什么由这里接管。
	 * 想换成旋钮 / 预设按钮 / 频谱指示，只动这一个文件或传入自己的节点即可。
	 */
	extra?: ReactNode;
}

/**
 * 单个远端成员的音量面板。
 *
 * 纯受控：不读 store、不写音频引擎，也不自带外壳（定位/边框/关闭由外层 Popover 负责）。
 * 写入仍由 MemberCard 的 useMemberAudioState 统一双写（store + 引擎），
 * 这样面板换实现也不会漏掉任何一处写入。
 */
export default function MemberVolumeControl({
	displayName,
	volume,
	isMuted,
	onVolumeChange,
	onToggleMute,
	extra,
}: MemberVolumeControlProps) {
	return (
		<div className="flex w-56 flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="text-foreground truncate text-xs font-semibold">
					{displayName}
				</span>
				<button
					type="button"
					className="text-muted-foreground hover:text-foreground flex shrink-0 cursor-pointer items-center gap-1 rounded-sm px-1 text-2xs transition-colors"
					onClick={onToggleMute}
					aria-label={isMuted ? t("取消静音") : t("静音")}
				>
					{isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
					<span>{isMuted ? t("已静音") : t("静音")}</span>
				</button>
			</div>

			<div className="flex items-center gap-2">
				<Slider
					value={[volume]}
					max={100}
					step={1}
					disabled={isMuted}
					className="flex-1"
					aria-label={t("{{displayName}} 音量", { displayName })}
					onValueChange={(value) => onVolumeChange(value[0] ?? 0)}
				/>
				<button
					type="button"
					className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer text-2xs tabular-nums transition-colors"
					onClick={() => onVolumeChange(100)}
					aria-label={t("{{displayName}} 音量 {{p0}}%，点击恢复到 100%", {
						displayName,
						p0: volume,
					})}
				>
					{volume}%
				</button>
			</div>

			{extra}
		</div>
	);
}
