import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const desktop = vi.hoisted(() => ({
	inDesktop: vi.fn(() => true),
	getBaseUrl: vi.fn(async () => "https://api.example"),
	snapshot: vi.fn(async (): Promise<ClientLogEntry[]> => []),
}));

vi.mock("@gospeak/platform", () => ({
	inDesktop: desktop.inDesktop,
	createClientLog: () => ({ snapshot: desktop.snapshot }),
	createServerConfig: () => ({ getBaseUrl: desktop.getBaseUrl }),
}));

vi.mock("./clientLog", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./clientLog")>();
	return { ...actual, downloadText: vi.fn() };
});

import {
	type ClientLogEntry,
	clearLogs,
	downloadText,
	formatTs,
	indexedDbSink,
} from "./clientLog";
import { buildExportText, exportLogFile } from "./exportLog";

const hostEntry = {
	id: "host-1",
	ts: 1_700_000_000_000,
	level: "warn" as const,
	scope: "host",
	message: "host-marker",
};

beforeEach(async () => {
	await clearLogs();
	desktop.inDesktop.mockReturnValue(true);
	desktop.getBaseUrl.mockResolvedValue("https://api.example");
	desktop.snapshot.mockResolvedValue([hostEntry]);
});

afterEach(() => {
	vi.clearAllMocks();
});

describe("buildExportText", () => {
	it("使用注入的版本，并合并前端日志、宿主日志与服务器地址", async () => {
		await indexedDbSink.append({
			id: "client-1",
			ts: 1_700_000_000_001,
			level: "error",
			scope: "socket",
			message: "client-marker",
		});
		const text = await buildExportText("9.9.9");

		expect(text).toContain("版本: 9.9.9");
		expect(text).toContain("运行环境: desktop");
		expect(text).toContain("服务器: https://api.example");
		expect(text).toContain("client-marker");
		expect(text).toContain("host-marker");
		// 时间范围取前端与宿主合并后的最早时间，证明宿主条目参与了合并
		expect(text).toContain(`时间范围: ${formatTs(hostEntry.ts)}`);
	});

	it("浏览器环境不读取宿主日志，服务器地址不可用时留空", async () => {
		desktop.inDesktop.mockReturnValue(false);
		desktop.getBaseUrl.mockRejectedValue(new Error("host unavailable"));

		const text = await buildExportText("1.0.0");

		expect(text).toContain("运行环境: web");
		expect(text).toContain("(未配置)");
		expect(desktop.snapshot).not.toHaveBeenCalled();
	});
});

describe("exportLogFile", () => {
	it("以注入版本生成报告并触发下载，返回文件名", async () => {
		const name = await exportLogFile("2.0.0");

		expect(name).toMatch(/^gospeak-log-\d{8}-\d{6}\.txt$/);
		expect(downloadText).toHaveBeenCalledTimes(1);
		const [text, fileName] = vi.mocked(downloadText).mock.calls[0];
		expect(text).toContain("版本: 2.0.0");
		expect(fileName).toBe(name);
	});
});
