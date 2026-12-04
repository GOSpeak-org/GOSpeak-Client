import { socketStore, useSocketStore } from "@/stores/socketStore";
import VoiceChatStore, { useVoiceChatStore } from "@/stores/voiceChatStore";
import { useUserStore } from "@/stores/userStore";

/**
 * 静音切换的唯一命令：全局快捷键与托盘面板共用这一条路径。
 * 顺序固定为「读禁言 → 翻转 isInputMute → 同步信令」；返回是否真的执行，
 * 让调用方据此决定是否消费按键。
 *
 * 已订阅房间的入口把当前房间传进来，避免命令内部再命令式重读一次；
 * 托盘入口没有订阅房间时留空，由命令读取 store 当前值。
 */
export function toggleInputMute(room?: string | null): boolean {
	if (useSocketStore.getState().speechRestricted) return false;

	const next = !useVoiceChatStore.getState().isInputMute;
	VoiceChatStore.setIsInputMute(next);

	const targetRoom = room ?? socketStore.currentRoom();
	const name = useUserStore.getState().user?.name;
	if (targetRoom && name) socketStore.emitMicState(targetRoom, next);
	return true;
}
