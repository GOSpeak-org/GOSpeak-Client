import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
	const lockHandlers: ((v: boolean) => void)[] = [];
	return {
		isEnabled: vi.fn(async () => false),
		openExternal: vi.fn(async () => {}),
		getConfig: vi.fn(async () => null),
		getCloseAction: vi.fn(async () => "ask"),
		lockHandlers,
		getLocked: vi.fn(async () => true),
		onLockChange: vi.fn((handler: (v: boolean) => void) => {
			lockHandlers.push(handler);
			return () => {};
		}),
		setLocked: vi.fn(async () => {}),
	};
});

vi.mock("@gospeak/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform")>()),
	// 平台判定走 inDesktop()（构建期常量派生）；测试在 node 里跑桌面设置页组件，
	// 用的是浏览器语义。
	inDesktop: () => false,
	createBrowser: () => ({ openExternal: mocks.openExternal }),
	createDesktop: () => ({
		autostart: {
			isEnabled: mocks.isEnabled,
			enable: vi.fn(async () => {}),
			disable: vi.fn(async () => {}),
		},
		browser: { openExternal: mocks.openExternal },
		overlay: {
			getConfig: mocks.getConfig,
			setEnabled: vi.fn(async () => {}),
			setPolicy: vi.fn(async () => {}),
			setScale: vi.fn(async () => {}),
			setContentProtection: vi.fn(async () => {}),
			setOpacity: vi.fn(async () => {}),
			setHotkey: vi.fn(async () => {}),
			setLockHotkey: vi.fn(async () => {}),
			getLocked: mocks.getLocked,
			onLockChange: mocks.onLockChange,
			setLocked: mocks.setLocked,
		},
		appConfig: {
			getCloseAction: mocks.getCloseAction,
			setCloseAction: vi.fn(async () => {}),
		},
	}),
}));

vi.mock("@/components/common/serverUrlField", () => ({
	default: () => <div>服务器地址</div>,
}));

import desktopTab from "./desktop";

const DesktopForm = desktopTab.component;

beforeEach(() => {
	mocks.lockHandlers.length = 0;
	Object.defineProperty(navigator, "platform", {
		value: "MacIntel",
		configurable: true,
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("桌面应用设置 — 开机自启引导", () => {
	it("显示为状态与跳转引导，不含应用内开关", () => {
		render(<DesktopForm />);
		expect(screen.queryByRole("switch", { name: /开机自动启动/ })).toBeNull();
		expect(screen.getByText(/开机自动启动/)).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "去系统设置开启自启动" }),
		).toBeTruthy();
	});

	it("已开启时显示状态但仍提供跳转入口", async () => {
		mocks.isEnabled.mockResolvedValueOnce(true);
		render(<DesktopForm />);
		await waitFor(() => expect(screen.getByText("已开启")).toBeTruthy());
	});
});

describe("桌面应用设置 — 覆盖层位置锁定", () => {
	it("读取当前锁定状态并在切换时调用 setLocked", async () => {
		await act(async () => {
			render(<DesktopForm />);
		});
		const sw = screen.getByRole("switch", { name: "锁定覆盖层位置" });
		await waitFor(() => expect(sw.getAttribute("aria-checked")).toBe("true"));
		fireEvent.click(sw);
		await waitFor(() => expect(mocks.setLocked).toHaveBeenCalledWith(false));
		await waitFor(() => expect(sw.getAttribute("aria-checked")).toBe("false"));
	});

	it("快捷键触发的锁定变化同步到开关", async () => {
		await act(async () => {
			render(<DesktopForm />);
		});
		const sw = screen.getByRole("switch", { name: "锁定覆盖层位置" });
		await waitFor(() => expect(mocks.lockHandlers.length).toBe(1));
		act(() => {
			for (const handler of mocks.lockHandlers) handler(false);
		});
		await waitFor(() => expect(sw.getAttribute("aria-checked")).toBe("false"));
	});
});
