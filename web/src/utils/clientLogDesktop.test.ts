import { afterEach, describe, expect, it, vi } from "vitest";
import { reportFatalToHost } from "./clientLogDesktop";

type HostBridge = {
	enqueue?: (entry: unknown) => void;
	reportFatal?: (reason: string, detail?: string) => void;
};

const installBridge = (bridge: HostBridge) => {
	Object.defineProperty(window, "__gospeakHostLog", {
		value: bridge,
		writable: true,
		configurable: true,
	});
};

const globalsRecord = window as unknown as Record<string, unknown>;

afterEach(() => {
	delete globalsRecord.__gospeakHostLog;
	delete globalsRecord.__gospeakReportFatal;
});

describe("reportFatalToHost", () => {
	it("forwards to __gospeakHostLog.reportFatal and succeeds when the host is ready", () => {
		const reportFatal = vi.fn();
		installBridge({ enqueue: vi.fn(), reportFatal });

		expect(reportFatalToHost("页面挂了", "白屏超过 10s")).toBe(true);
		expect(reportFatal).toHaveBeenCalledTimes(1);
		expect(reportFatal).toHaveBeenCalledWith("页面挂了", "白屏超过 10s");
	});

	it("returns false when the host bridge is not installed", () => {
		expect(globalsRecord.__gospeakHostLog).toBeUndefined();

		expect(reportFatalToHost("页面挂了")).toBe(false);
	});

	it("returns false when the bridge exists but has no reportFatal", () => {
		installBridge({ enqueue: vi.fn() });

		expect(reportFatalToHost("页面挂了")).toBe(false);
	});

	it("does not fall back to the bare __gospeakReportFatal hook removed from preload", () => {
		const bare = vi.fn();
		globalsRecord.__gospeakReportFatal = bare;

		expect(reportFatalToHost("页面挂了")).toBe(false);
		expect(bare).not.toHaveBeenCalled();
	});
});
