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
}));

vi.mock("@gospeak/mobile-capabilities", () => ({
	inMobile: () => true,
	createAudioRoute: () => ({
		list: m.list,
		current: m.current,
		set: m.set,
		refresh: m.refresh,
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
});
