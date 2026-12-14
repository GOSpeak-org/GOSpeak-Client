import { Mic, MicOff } from "lucide-react";
import AudioControl from "./audioControl";
import { t } from "@gospeak/i18n";

interface MicControlProps {
	name?: string;
	className?: string;
	volume: number;
	isMute: boolean;
	onChange: (volume: number) => void;
	onCheck: (isMute: boolean) => void;
	/** 禁用时开关不可点击（如被服务端禁言），鼠标悬停提示 reason。 */
	disabled?: boolean;
	disabledTip?: string;
}

export default function MicControl({ name, ...props }: MicControlProps) {
	return (
		<AudioControl
			name={name || "input"}
			MutedIcon={MicOff}
			UnmutedIcon={Mic}
			muteLabel={t("麦克风静音")}
			unmuteLabel={t("取消麦克风静音")}
			volumeLabel={t("麦克风音量")}
			{...props}
		/>
	);
}
