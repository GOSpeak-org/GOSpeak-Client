import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const build = vi.hoisted(() => ({ desktop: false, mobile: false }));

vi.mock("@gospeak/platform-core", () => ({
	get DESKTOP_BUILD() {
		return build.desktop;
	},
	get MOBILE_BUILD() {
		return build.mobile;
	},
}));

vi.mock("./apiClient", () => ({
	default: { get: vi.fn() },
}));

import apiClient from "./apiClient";
import { getWSEndpoint } from "./ws";

describe("getWSEndpoint", () => {
	beforeEach(() => {
		build.desktop = false;
		build.mobile = false;
		vi.mocked(apiClient.get).mockReset();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("passes domain_uuid for worker-aware reconnect", async () => {
		vi.mocked(apiClient.get).mockResolvedValue({
			url: "https://entry.example/ws?worker=worker-1",
		});

		const result = await getWSEndpoint("domain-a");

		expect(apiClient.get).toHaveBeenCalledWith(
			expect.objectContaining({
				url: "/api/v1/signal/ws-endpoint",
				params: { domain_uuid: "domain-a" },
			}),
		);
		expect(result).toEqual({
			url: "https://entry.example/ws?worker=worker-1",
		});
	});

	it("omits params when no domain is active", async () => {
		vi.mocked(apiClient.get).mockResolvedValue({});

		const result = await getWSEndpoint();

		expect(apiClient.get).toHaveBeenCalledWith(
			expect.objectContaining({
				url: "/api/v1/signal/ws-endpoint",
				params: undefined,
			}),
		);
		expect(result.url).toBeUndefined();
	});

	it("mobile build rewrites the worker URL to the same-origin /wsworker path", async () => {
		build.mobile = true;
		vi.mocked(apiClient.get).mockResolvedValue({
			url: "wss://worker.example/ws?worker=worker-1",
		});

		const result = await getWSEndpoint();
		const parsed = new URL(result.url ?? "");

		expect(parsed.host).toBe(window.location.host);
		expect(parsed.pathname).toBe("/wsworker");
		expect(parsed.searchParams.get("target")).toBe(
			"wss://worker.example/ws?worker=worker-1",
		);
	});

	it("desktop build rewrites only on the loopback release host", async () => {
		build.desktop = true;
		vi.mocked(apiClient.get).mockResolvedValue({
			url: "wss://worker.example/ws?worker=worker-1",
		});

		expect((await getWSEndpoint()).url).toBe(
			"wss://worker.example/ws?worker=worker-1",
		);

		vi.stubGlobal("window", {
			location: {
				protocol: "http:",
				host: "127.0.0.1:47900",
				hostname: "127.0.0.1",
			},
		});
		const loopback = await getWSEndpoint();

		expect(loopback.url).toBe(
			`ws://127.0.0.1:47900/wsworker?target=${encodeURIComponent("wss://worker.example/ws?worker=worker-1")}`,
		);
	});
});
