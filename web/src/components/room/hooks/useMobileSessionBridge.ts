/**
 * 移动原生能力与语音会话的桥接。
 *
 * 放在 VoiceSessionProvider 而非 useVoiceSession：后者是锁定的会话编排器，
 * 只负责 join/leave 与 SFU 媒体；本桥接属于宿主层接入，且 Provider 不随主舞台
 * 切换卸载，订阅得以常驻。
 */
import {
	createMobile,
	inMobile,
	type MediaAction,
} from "@gospeak/mobile-capabilities";
import { useCallback, useEffect, useMemo } from "react";
import { resumeAudio } from "@gospeak/voice";
import { connect, onRoomKicked } from "@/socket/lifecycle";
import { socketStore } from "@/stores/socketStore";
import {
	useVoiceChatActions,
	useVoiceChatStore,
} from "@/stores/voiceChatStore";

import type { VoicePhase } from "../session/voiceSessionTypes";
import { t } from "@gospeak/i18n";

interface MobileSessionBridgeInput {
	isJoined: boolean;
	currentRoom: string | null;
	phase: VoicePhase;
	handleManualLeave: () => void | Promise<void>;
}

export function useMobileSessionBridge({
	isJoined,
	currentRoom,
	phase,
	handleManualLeave,
}: MobileSessionBridgeInput): void {
	const mobile = useMemo(() => createMobile(), []);
	const { setIsInputMute } = useVoiceChatActions();
	const isInputMute = useVoiceChatStore((s) => s.isInputMute);

	// AVAudioSession 切到 playAndRecord / MODE_IN_COMMUNICATION 会中断 WebAudio
	// 音频图：原生会话激活后必须再解锁一次，否则切前台后整场静音。
	const activateAudioSession = useCallback(async () => {
		await mobile.audioSession.activate();
		await resumeAudio();
	}, [mobile]);

	// 只跟随加入态：切房不重建音频会话，避免锁屏播放被打断
	useEffect(() => {
		if (!inMobile()) return;
		if (!isJoined) return;
		void activateAudioSession();
		return () => {
			void mobile.audioSession.deactivate();
		};
	}, [mobile, isJoined, activateAudioSession]);

	useEffect(() => {
		if (!inMobile()) return;
		const { mediaControl } = mobile;
		if (!isJoined || !currentRoom) return;
		void mediaControl.setMetadata({
			title: currentRoom,
			subtitle: t("GOSpeak 语音房间"),
			muted: isInputMute,
		});
		return () => {
			void mediaControl.clear();
		};
	}, [mobile, isJoined, currentRoom, isInputMute]);

	useEffect(() => {
		if (!inMobile()) return;
		const { mediaControl } = mobile;
		return mediaControl.onAction((action: MediaAction) => {
			switch (action) {
				case "mute":
					setIsInputMute(true);
					break;
				case "unmute":
					setIsInputMute(false);
					break;
				case "hangup":
					handleManualLeave();
					break;
			}
		});
	}, [mobile, setIsInputMute, handleManualLeave]);

	useEffect(() => {
		if (!inMobile()) return;
		const { lifecycle } = mobile;
		return lifecycle.onStateChange((state) => {
			if (state !== "active") return;
			if (!socketStore.connected()) connect();
			if (socketStore.selectedRoomInfo()) void activateAudioSession();
		});
	}, [mobile, activateAudioSession]);

	useEffect(() => {
		if (!inMobile() || !isJoined) return;
		void mobile.localNotification.requestPermission();
	}, [mobile, isJoined]);

	useEffect(() => {
		if (!inMobile()) return;
		const { localNotification } = mobile;
		return onRoomKicked(() => {
			void localNotification.notify({
				id: 2001,
				title: "GOSpeak",
				body: t("你已被移出房间"),
			});
		});
	}, [mobile]);

	useEffect(() => {
		if (!inMobile() || phase !== "failed") return;
		void mobile.localNotification.notify({
			id: 2002,
			title: t("语音连接已断开"),
			body: t("返回房间可重新连接"),
		});
	}, [mobile, phase]);
}
