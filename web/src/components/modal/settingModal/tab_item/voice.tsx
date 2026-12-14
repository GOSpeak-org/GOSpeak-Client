import { Slider } from "@gospeak/components";
import { useAudioDeviceStore } from "@/stores/audioDeviceStore";
import {
	useVoiceChatActions,
	useVoiceChatStore,
} from "@/stores/voiceChatStore";
import { Field, Page, Section, Toggle } from "./shared";
import type { SettingTabConfig } from "./types";
import { t } from "@gospeak/i18n";

export function VoicePanel() {
	const muteOnJoin = useAudioDeviceStore((s) => s.muteOnJoin);
	const notificationSounds = useAudioDeviceStore((s) => s.notificationSounds);
	const inputVolume = useVoiceChatStore((s) => s.inputVolume);
	const outputVolume = useVoiceChatStore((s) => s.outputVolume);
	const { setInputVolume, setOutputVolume } = useVoiceChatActions();

	return (
		<>
			<Section title={t("进房行为")}>
				<Toggle
					label={t("加入房间时静音麦克风")}
					desc={t("进房后默认不推流，可手动开麦")}
					checked={muteOnJoin}
					onChange={(v) => useAudioDeviceStore.getState().setMuteOnJoin(v)}
				/>
				<Toggle
					label={t("进出房提示音")}
					desc={t("自己与他人加入/离开时播放短提示音")}
					checked={notificationSounds}
					onChange={(v) =>
						useAudioDeviceStore.getState().setNotificationSounds(v)
					}
				/>
			</Section>

			<Section title={t("本机音量")}>
				<Field
					label={t("麦克风输入音量 · {{inputVolume}}%", {
						inputVolume: inputVolume,
					})}
				>
					<Slider
						value={[inputVolume]}
						max={100}
						step={1}
						onValueChange={(value) => setInputVolume(value[0] ?? 0)}
						aria-label={t("麦克风输入音量")}
					/>
				</Field>
				<Field
					label={t("扬声器输出音量 · {{outputVolume}}%", {
						outputVolume: outputVolume,
					})}
				>
					<Slider
						value={[outputVolume]}
						max={100}
						step={1}
						onValueChange={(value) => setOutputVolume(value[0] ?? 0)}
						aria-label={t("扬声器输出音量")}
					/>
				</Field>
			</Section>
		</>
	);
}

function VoiceForm() {
	return (
		<Page
			title={t("语音行为")}
			desc={t("进房默认状态、本机输入/输出音量与提示音。")}
		>
			<VoicePanel />
		</Page>
	);
}

const voice: SettingTabConfig = {
	id: "voice",
	label: t("语音"),
	icon: "volume",
	component: VoiceForm,
};

export default voice;
