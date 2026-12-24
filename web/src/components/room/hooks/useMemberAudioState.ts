import { useEffect } from "react";
import { setMutedByIdentity, setVolumeByIdentity } from "@gospeak/voice";
import {
	useVoiceChatActions,
	useVoiceChatStore,
} from "@/stores/voiceChatStore";

/**
 * 成员音量/静音状态。store 与音频引擎各存一份，所有写入都在这里同时落两处 ——
 * 之前两条入口各抄一遍 setMemberMute + setMutedByIdentity，漏写就等于静音不生效。
 *
 * selector 只返回原始值：若写成 `otherMemberState[id] ?? { ... }`，
 * 每次渲染都会产生新对象，useSyncExternalStore 判定快照变化 →
 * 无限重渲染（React: Maximum update depth exceeded）。
 */
export function useMemberAudioState(identity: string) {
	const volume = useVoiceChatStore(
		(s) => s.otherMemberState[identity]?.outputVolume ?? 100,
	);
	const isMuted = useVoiceChatStore(
		(s) => s.otherMemberState[identity]?.isMute ?? false,
	);
	const { setMemberOutputVolume, setMemberMute } = useVoiceChatActions();

	useEffect(() => {
		setVolumeByIdentity(identity, volume / 100);
		setMutedByIdentity(identity, isMuted);
	}, [identity, volume, isMuted]);

	return {
		volume,
		isMuted,
		setMuted: (muted: boolean) => {
			setMemberMute(identity, muted);
			setMutedByIdentity(identity, muted);
		},
		setVolume: (value: number) => {
			setMemberOutputVolume(identity, value);
			setVolumeByIdentity(identity, value / 100);
		},
	};
}
