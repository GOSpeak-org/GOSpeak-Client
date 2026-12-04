import { bridge, command } from "../bridge";
import { desktopEvents } from "../events";
import { isDesktop } from "../runtime";

export interface TrayMenuItem {
	id: string;
	label: string;
	/** Sepator entry when true; `id`/`label` ignored. */
	separator?: boolean;
	disabled?: boolean;
}

/**
 * 托盘面板要画的语音状态。页面是唯一的事实源：宿主只负责渲染，
 * 并把面板上的操作通过 `onAction` 回报，由页面写回自己的 store。
 * 字段与 desktop/tray.go 的 TrayVoiceState 一一对应。
 */
export interface TrayVoiceState {
	connected: boolean;
	roomName: string;
	inputMuted: boolean;
	outputMuted: boolean;
	/** 0-100 */
	inputVolume: number;
	/** 0-100 */
	outputVolume: number;
	/** 被服务端禁言时麦克风不可切换。 */
	speechRestricted: boolean;
	speechRestrictionReason: string;
}

/** 面板上发生的一次改动，由页面应用到自己的 store。 */
export type TrayAction =
	| { kind: "toggleInput" }
	| { kind: "toggleOutput" }
	| { kind: "setInputVolume"; value: number }
	| { kind: "setOutputVolume"; value: number };

/** System tray integration for the desktop client. */
export interface SystemTray {
	setTooltip(tooltip: string): Promise<void>;
	setMenu(items: TrayMenuItem[]): Promise<void>;
	/** 推送托盘面板要画的语音状态（页面是事实源）。 */
	setVoiceState(state: TrayVoiceState): Promise<void>;
	/** Fires with the `id` of the clicked menu item. */
	onMenuClick(handler: (id: string) => void): () => void;
	/** Fires when the user changes something in the tray panel. */
	onAction(handler: (action: TrayAction) => void): () => void;
	show(): Promise<void>;
	hide(): Promise<void>;
}

const noopUnsub = () => {};

const webFallback: SystemTray = {
	async setTooltip() {},
	async setMenu() {},
	async setVoiceState() {},
	onMenuClick() {
		return noopUnsub;
	},
	onAction() {
		return noopUnsub;
	},
	async show() {},
	async hide() {},
};

const native: SystemTray = {
	setTooltip: (tooltip) =>
		bridge.invoke(command("Tray", "SetTooltip"), tooltip),
	setMenu: (items) => bridge.invoke(command("Tray", "SetMenu"), items),
	setVoiceState: (state) =>
		bridge.invoke(command("Tray", "SetVoiceState"), state),
	onMenuClick: (handler) =>
		bridge.listen(desktopEvents.trayMenuClick, (p) => handler(p as string)),
	onAction: (handler) =>
		bridge.listen(desktopEvents.trayAction, (p) => handler(p as TrayAction)),
	show: () => bridge.invoke(command("Tray", "Show")),
	hide: () => bridge.invoke(command("Tray", "Hide")),
};

/** Returns native tray controls inside the desktop host, web fallback otherwise. */
export function createSystemTray(): SystemTray {
	return isDesktop() ? native : webFallback;
}
