import { useEffect } from "react";
import { createAppTheme, createSystemTray, inDesktop } from "@gospeak/desktop";
import type { TrayAction, TrayVoiceState } from "@gospeak/desktop";
import { setMasterMuted, setMasterVolume } from "@/handler_audio";
import { socketStore, useSocketStore } from "@/stores/socketStore";
import { useThemeStore } from "@/stores/themeStore";
import { useUserStore } from "@/stores/userStore";
import {
	useVoiceChatActions,
	useVoiceChatStore,
} from "@/stores/voiceChatStore";
import { resolveThemeTokens } from "@/utils/themeTokens";

/**
 * 托盘面板的双向桥。
 *
 * 页面是语音状态的唯一事实源：这个 hook 把 `voiceChatStore` / `socketStore`
 * 的状态推给宿主绘制，把面板上的操作回放到与主体组件同一批 action
 * （`setIsInputMute` + `emitMicState`、`setIsOutMute` + `setMasterMuted`），
 * 并把当前主题的 token 推给宿主，让原生面板与覆盖层 HUD 跟随换肤。
 *
 * 只挂在 (app) Layout，整个会话生命周期内不卸载；Web 构建里 inDesktop()
 * 为 false，整段逻辑被折叠掉。
 */
export function useTrayPanel() {
	// useVoiceChatActions 只是取 action 集合（内部无 state），按 hook 规则放在顶层。
	const actions = useVoiceChatActions();

	useEffect(() => {
		if (!inDesktop()) return;

		const tray = createSystemTray();
		const appTheme = createAppTheme();
		let disposed = false;

		const applyAction = (action: TrayAction) => {
			switch (action.kind) {
				case "toggleInput": {
					if (useSocketStore.getState().speechRestricted) return;
					const next = !useVoiceChatStore.getState().isInputMute;
					actions.setIsInputMute(next);
					const room = socketStore.currentRoom();
					const name = useUserStore.getState().user?.name;
					if (room && name) socketStore.emitMicState(room, next);
					return;
				}
				case "toggleOutput": {
					const next = !useVoiceChatStore.getState().isOutMute;
					actions.setIsOutMute(next);
					setMasterMuted(next);
					return;
				}
				case "setInputVolume":
					actions.setInputVolume(clampVolume(action.value));
					return;
				case "setOutputVolume": {
					const volume = clampVolume(action.value);
					actions.setOutputVolume(volume);
					setMasterVolume(volume / 100);
					return;
				}
			}
		};

		// 状态变了就推给宿主；这里只做去重，重绘节流由宿主自己负责。
		let lastKey = "";
		const push = () => {
			if (disposed) return;
			const voice = useVoiceChatStore.getState();
			const socket = useSocketStore.getState();
			const state: TrayVoiceState = {
				connected: socket.connected,
				roomName: socket.selectedRoomInfo?.name ?? socket.currentRoom ?? "",
				inputMuted: voice.isInputMute,
				outputMuted: voice.isOutMute,
				inputVolume: voice.inputVolume,
				outputVolume: voice.outputVolume,
				speechRestricted: socket.speechRestricted,
				speechRestrictionReason: socket.speechRestrictionInfo?.reason ?? "",
			};
			const key = JSON.stringify(state);
			if (key === lastKey) return;
			lastKey = key;
			void tray.setVoiceState(state).catch(() => {});
		};

		const unsubVoice = useVoiceChatStore.subscribe(push);
		const unsubSocket = useSocketStore.subscribe(push);
		const unsubAction = tray.onAction(applyAction);
		push();

		// 主题：跟随换肤推 token，宿主用它构造 ui.Theme（面板与覆盖层 HUD 共用）。
		// themeStore 的 subscribe 在 setState 时同步触发，而 <html data-theme>
		// 是在其后的 applyTheme 里写的：必须等这一轮调用栈结束再读，
		// 否则读到的是上一套主题的颜色。
		const pushTheme = () => {
			const tokens = resolveThemeTokens(useThemeStore.getState().isDark);
			if (tokens) void appTheme.setTokens(tokens).catch(() => {});
		};
		const scheduleTheme = () => {
			queueMicrotask(() => {
				if (!disposed) pushTheme();
			});
		};
		scheduleTheme();
		const unsubTheme = useThemeStore.subscribe(scheduleTheme);

		return () => {
			disposed = true;
			unsubVoice();
			unsubSocket();
			unsubAction();
			unsubTheme();
		};
		// actions 是模块级常量对象（useVoiceChatActions 恒返回同一个引用），
		// 放进依赖数组不会导致 effect 重跑，只是让 lint 能静态确认来源。
	}, [actions]);
}

function clampVolume(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.min(100, Math.round(value)));
}
