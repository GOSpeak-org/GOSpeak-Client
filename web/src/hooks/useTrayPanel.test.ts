import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrayAction, TrayVoiceState } from "@gospeak/platform";

/**
 * 托盘面板接力的行为边界：页面是事实源 —— 状态推给宿主，宿主回报的操作
 * 回放到与主体组件同一批 action。
 */

const trayMock = vi.hoisted(() => {
	const actionHandlers: ((action: unknown) => void)[] = [];
	const setVoiceState = vi.fn((_state: unknown) => Promise.resolve());
	return {
		actionHandlers,
		instance: {
			setTooltip: vi.fn(() => Promise.resolve()),
			setMenu: vi.fn(() => Promise.resolve()),
			setVoiceState,
			onMenuClick: vi.fn(() => () => {}),
			onAction: vi.fn((handler: (action: unknown) => void) => {
				actionHandlers.push(handler);
				return () => {};
			}),
			show: vi.fn(() => Promise.resolve()),
			hide: vi.fn(() => Promise.resolve()),
		},
	};
});

const appThemeMock = vi.hoisted(() => ({
	setTokens: vi.fn((_tokens: unknown) => Promise.resolve()),
}));

vi.mock("@gospeak/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform")>()),
	inDesktop: () => true,
	createSystemTray: () => trayMock.instance,
	createAppTheme: () => appThemeMock,
}));

vi.mock("@gospeak/voice", () => ({
	setMasterMuted: vi.fn(),
	setMasterVolume: vi.fn(),
}));

vi.mock("@/utils/themeTokens", () => ({
	resolveThemeTokens: (dark: boolean) => ({ dark }),
}));

import { setMasterMuted, setMasterVolume } from "@gospeak/voice";
import { socketStore, useSocketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import {
	useVoiceChatActions,
	useVoiceChatStore,
} from "@/stores/voiceChatStore";
import { toggleInputMute } from "./useInputMuteToggle";
import { useTrayPanel } from "./useTrayPanel";

// 包一层 spy，验证托盘入口复用的是与快捷键相同的共享命令。
vi.mock("./useInputMuteToggle", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./useInputMuteToggle")>();
	return { toggleInputMute: vi.fn(actual.toggleInputMute) };
});

/** 最近一次推给宿主的语音状态。 */
function lastPushedState(): TrayVoiceState {
	const calls = trayMock.instance.setVoiceState.mock.calls;
	expect(calls.length).toBeGreaterThan(0);
	return calls[calls.length - 1]?.[0] as TrayVoiceState;
}

/** 宿主回报面板操作的回调。 */
function panelHandler(): (action: TrayAction) => void {
	const handler = trayMock.actionHandlers[0];
	expect(handler).toBeDefined();
	return handler as (action: TrayAction) => void;
}

/** 主题 token 在 applyTheme 之后的一个微任务里推送。 */
const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	vi.clearAllMocks();
	trayMock.actionHandlers.length = 0;
	trayMock.instance.setVoiceState.mockClear();
	trayMock.instance.onAction.mockClear();
	appThemeMock.setTokens.mockClear();
	useVoiceChatStore.setState({ isInputMute: false, isOutMute: false });
	useSocketStore.setState({ speechRestricted: false });
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

function mount() {
	return renderHook(() => useTrayPanel());
}

describe("useTrayPanel", () => {
	it("挂载即推送当前语音状态与主题 token", async () => {
		const { unmount } = mount();
		const state = lastPushedState();
		expect(state.inputMuted).toBe(false);
		expect(state.outputMuted).toBe(false);
		expect(state.speechRestricted).toBe(false);
		await nextTick();
		expect(appThemeMock.setTokens).toHaveBeenCalled();
		unmount();
	});

	it("麦克风静音变化会重新推送状态", () => {
		const { unmount } = mount();
		trayMock.instance.setVoiceState.mockClear();

		useVoiceChatActions().setIsInputMute(true);

		expect(trayMock.instance.setVoiceState).toHaveBeenCalledTimes(1);
		expect(lastPushedState().inputMuted).toBe(true);
		unmount();
	});

	it("面板的静音操作回放到 voiceChatStore 与主输出", () => {
		const { unmount } = mount();
		const handler = panelHandler();

		handler({ kind: "toggleOutput" });
		expect(useVoiceChatStore.getState().isOutMute).toBe(true);
		expect(setMasterMuted).toHaveBeenCalledWith(true);

		handler({ kind: "setOutputVolume", value: 40 });
		expect(useVoiceChatStore.getState().outputVolume).toBe(40);
		expect(setMasterVolume).toHaveBeenCalledWith(0.4);
		unmount();
	});

	it("被禁言时忽略麦克风切换", () => {
		useSocketStore.setState({ speechRestricted: true });
		const { unmount } = mount();

		panelHandler()({ kind: "toggleInput" });

		expect(useVoiceChatStore.getState().isInputMute).toBe(false);
		expect(toggleInputMute).toHaveBeenCalledWith();
		unmount();
	});

	it("在语音房里切换麦克风会同步给服务端", () => {
		const emitMicState = vi
			.spyOn(socketStore, "emitMicState")
			.mockImplementation(() => {});
		vi.spyOn(socketStore, "currentRoom").mockReturnValue("room-1");
		useUserStore.setState({ user: { name: "admin" } } as never);

		const { unmount } = mount();
		panelHandler()({ kind: "toggleInput" });

		expect(emitMicState).toHaveBeenCalledWith("room-1", true);
		expect(toggleInputMute).toHaveBeenCalledWith();
		unmount();
	});
});
