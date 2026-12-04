import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { socketStore, useSocketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import { useVoiceChatStore } from "@/stores/voiceChatStore";
import { toggleInputMute } from "./useInputMuteToggle";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

// 包一层 spy，验证快捷键入口复用的是共享命令，而不是自己再实现一遍。
vi.mock("./useInputMuteToggle", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./useInputMuteToggle")>();
	return { toggleInputMute: vi.fn(actual.toggleInputMute) };
});

function pressM(target: EventTarget = window, init: KeyboardEventInit = {}) {
	act(() => {
		target.dispatchEvent(
			new KeyboardEvent("keydown", { key: "m", bubbles: true, ...init }),
		);
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	useSocketStore.setState({ currentRoom: null, speechRestricted: false });
	useVoiceChatStore.setState({ isInputMute: false });
	useUserStore.setState({ user: { name: "admin" } } as never);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("useGlobalShortcuts", () => {
	it("语音房内按 M 依次切换静音并同步服务端", () => {
		useSocketStore.setState({ currentRoom: "room-1" });
		const order: string[] = [];
		const unsub = useVoiceChatStore.subscribe((s) => {
			if (s.isInputMute) order.push("state");
		});
		const emit = vi
			.spyOn(socketStore, "emitMicState")
			.mockImplementation(() => {
				order.push("emit");
			});
		renderHook(() => useGlobalShortcuts());

		pressM();

		expect(useVoiceChatStore.getState().isInputMute).toBe(true);
		expect(emit).toHaveBeenCalledWith("room-1", true);
		expect(order).toEqual(["state", "emit"]);
		expect(toggleInputMute).toHaveBeenCalledWith("room-1");
		unsub();
	});

	it("再次按 M 取消静音", () => {
		useSocketStore.setState({ currentRoom: "room-1" });
		useVoiceChatStore.setState({ isInputMute: true });
		const emit = vi
			.spyOn(socketStore, "emitMicState")
			.mockImplementation(() => {});
		renderHook(() => useGlobalShortcuts());

		pressM();

		expect(useVoiceChatStore.getState().isInputMute).toBe(false);
		expect(emit).toHaveBeenCalledWith("room-1", false);
	});

	it("不在语音房时按 M 不生效", () => {
		const emit = vi
			.spyOn(socketStore, "emitMicState")
			.mockImplementation(() => {});
		renderHook(() => useGlobalShortcuts());

		pressM();

		expect(useVoiceChatStore.getState().isInputMute).toBe(false);
		expect(emit).not.toHaveBeenCalled();
		expect(toggleInputMute).not.toHaveBeenCalled();
	});

	it("被禁言时按 M 不生效", () => {
		useSocketStore.setState({ currentRoom: "room-1", speechRestricted: true });
		const emit = vi
			.spyOn(socketStore, "emitMicState")
			.mockImplementation(() => {});
		renderHook(() => useGlobalShortcuts());

		pressM();

		expect(useVoiceChatStore.getState().isInputMute).toBe(false);
		expect(emit).not.toHaveBeenCalled();
	});

	it("输入框聚焦时不劫持 M", () => {
		useSocketStore.setState({ currentRoom: "room-1" });
		const emit = vi
			.spyOn(socketStore, "emitMicState")
			.mockImplementation(() => {});
		const input = document.createElement("input");
		document.body.appendChild(input);
		renderHook(() => useGlobalShortcuts());

		pressM(input);

		expect(useVoiceChatStore.getState().isInputMute).toBe(false);
		expect(emit).not.toHaveBeenCalled();
		input.remove();
	});

	it("复用已订阅的 currentRoom，不命令式重读房间", () => {
		useSocketStore.setState({ currentRoom: "room-1" });
		vi.spyOn(socketStore, "emitMicState").mockImplementation(() => {});
		const readRoom = vi.spyOn(socketStore, "currentRoom");
		renderHook(() => useGlobalShortcuts());
		readRoom.mockClear();

		pressM();

		expect(readRoom).not.toHaveBeenCalled();
	});
});
