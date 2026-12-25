import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMobileAudioRoute } from "./useMobileAudioRoute";

const m = vi.hoisted(() => ({
	list: vi.fn(async () => [
		{ kind: "speaker", label: "扬声器" },
		{ kind: "bluetooth", label: "蓝牙耳机" },
	]),
	current: vi.fn(() => "speaker" as const),
	set: vi.fn(async (_kind: string) => {}),
	refresh: vi.fn(async () => {}),
	onRouteChange: vi.fn((_handler: (kind: string) => void) => () => {}),
}));

vi.mock("@gospeak/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform")>()),
	inMobile: () => true,
	createAudioRoute: () => ({
		list: m.list,
		current: m.current,
		set: m.set,
		refresh: m.refresh,
		onRouteChange: m.onRouteChange,
	}),
}));

beforeEach(() => {
	vi.clearAllMocks();
});

describe("useMobileAudioRoute", () => {
	it("ignores a refresh that resolves after unmount", async () => {
		let resolveRefresh!: () => void;
		m.refresh.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					resolveRefresh = resolve;
				}),
		);

		const { unmount } = renderHook(() => useMobileAudioRoute());
		expect(m.refresh).toHaveBeenCalledTimes(1);

		unmount();
		resolveRefresh();
		await new Promise((resolve) => setTimeout(resolve, 0));

		// 卸载后晚到的 refresh 不得回读原生状态（也就不会 setCurrent）
		expect(m.current).not.toHaveBeenCalled();
	});

	it("loads native routes on mount", async () => {
		const { result } = renderHook(() => useMobileAudioRoute());
		await waitFor(() => expect(result.current.options).toHaveLength(2));
		expect(result.current.options[1]?.label).toBe("蓝牙耳机");
		expect(result.current.current).toBe("speaker");
	});

	it("applies selection and reads back the current route", async () => {
		const { result } = renderHook(() => useMobileAudioRoute());
		await act(async () => {
			await result.current.select("bluetooth");
		});
		expect(m.set).toHaveBeenCalledWith("bluetooth");
		expect(m.refresh).toHaveBeenCalled();
		expect(result.current.current).toBe("speaker");
	});

	it("ignores a selection that finishes after unmount", async () => {
		let resolveSet!: () => void;
		m.set.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					resolveSet = resolve;
				}),
		);

		const { result, unmount } = renderHook(() => useMobileAudioRoute());
		await waitFor(() => expect(result.current.options).toHaveLength(2));
		m.current.mockClear();

		const selecting = result.current.select("bluetooth");
		unmount();
		resolveSet();
		await selecting;

		// 卸载后跨桥返回的 set/refresh 不得再回读原生状态、写 state
		expect(m.current).not.toHaveBeenCalled();
	});

	it("follows system route changes", async () => {
		let emit!: (kind: string) => void;
		m.onRouteChange.mockImplementationOnce(
			(handler: (kind: string) => void) => {
				emit = handler;
				return () => {};
			},
		);

		const { result } = renderHook(() => useMobileAudioRoute());
		await waitFor(() => expect(m.onRouteChange).toHaveBeenCalledTimes(1));

		act(() => emit("bluetooth"));

		expect(result.current.current).toBe("bluetooth");
	});

	it("unsubscribes from system route changes on unmount", async () => {
		const stopListening = vi.fn();
		m.onRouteChange.mockReturnValueOnce(stopListening);

		const { unmount } = renderHook(() => useMobileAudioRoute());
		await waitFor(() => expect(m.onRouteChange).toHaveBeenCalledTimes(1));

		unmount();

		expect(stopListening).toHaveBeenCalledTimes(1);
	});
});
