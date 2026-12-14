import type { SFUClient } from "@gospeak/sfu-client/types";
import { toast } from "@gospeak/components";
import { useEffect, useRef } from "react";
import { syncInputDevice, syncPlayback } from "@gospeak/voice";
import { useAudioDeviceStore } from "@/stores/audioDeviceStore";
import { useSocketStore } from "@/stores/socketStore";
import {
	useVoiceChatActions,
	useVoiceChatStore,
} from "@/stores/voiceChatStore";
import { t } from "@gospeak/i18n";

// mic 发布条件：未本地静音 且 未被服务端禁言。任一不满足即停止发布。
function micShouldPublish() {
	return (
		!useVoiceChatStore.getState().isInputMute &&
		!useSocketStore.getState().speechRestricted
	);
}

/**
 * 把 store 里的音频偏好声明式地镜像到 `handler_audio`。
 *
 * 所有「已下发值 vs 期望值」的对账都在 `handler_audio` 内部完成，这里只负责
 * 在任意一项变化时把整份快照推下去——组件侧不持有 baseline ref。
 */
export function useRoomAudioBridge(client: SFUClient | null, joined: boolean) {
	const outputVolume = useVoiceChatStore((s) => s.outputVolume);
	const isOutMute = useVoiceChatStore((s) => s.isOutMute);
	const isInputMute = useVoiceChatStore((s) => s.isInputMute);
	const speechRestricted = useSocketStore((s) => s.speechRestricted);
	const muteOnJoin = useAudioDeviceStore((s) => s.muteOnJoin);
	const selectedAudioOutput = useAudioDeviceStore((s) => s.selectedAudioOutput);
	const selectedAudioInput = useAudioDeviceStore((s) => s.selectedAudioInput);
	const { setIsInputMute } = useVoiceChatActions();

	// 输出偏好 + 输入设备：一条同步，内部按已下发值对账，重复调用是 no-op
	useEffect(() => {
		if (!client || !joined) return;
		syncPlayback({
			volume: outputVolume / 100,
			muted: isOutMute,
			outputDeviceId: selectedAudioOutput,
		});
		syncInputDevice(selectedAudioInput);
	}, [
		client,
		joined,
		outputVolume,
		isOutMute,
		selectedAudioOutput,
		selectedAudioInput,
	]);

	// 麦克风发布：开麦可能因为权限被拒而失败，必须让用户知道「我没在说话」
	// biome-ignore lint/correctness/useExhaustiveDependencies: isInputMute/speechRestricted 为有意触发器（静音态变化即同步推流开关）
	useEffect(() => {
		if (!client || !joined) return;
		void client.setMicEnabled(micShouldPublish()).catch((err: unknown) => {
			console.warn("[voice] setMicEnabled failed:", err);
			if (micShouldPublish()) {
				toast.error(t("无法开启麦克风，请在浏览器地址栏允许麦克风权限后重试"));
			}
		});
	}, [client, joined, isInputMute, speechRestricted]);

	// 加入时按偏好静音：每个新会话只应用一次
	const muteOnJoinApplied = useRef<SFUClient | null>(null);
	useEffect(() => {
		if (!client || !joined || !muteOnJoin) return;
		if (muteOnJoinApplied.current === client) return;
		muteOnJoinApplied.current = client;
		setIsInputMute(true);
	}, [client, joined, muteOnJoin, setIsInputMute]);
}
