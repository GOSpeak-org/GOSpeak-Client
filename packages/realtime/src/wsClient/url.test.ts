import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveWorkerUrl } from "./url";

describe("resolveWorkerUrl", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("returns the original worker URL when same-origin rewrite is off", () => {
		const url = "wss://worker.example/ws?worker=worker-1";
		expect(resolveWorkerUrl(url, false)).toBe(url);
	});

	it("rewrites to the current origin /wsworker forwarding path when on", () => {
		const target = "wss://worker.example/ws?worker=worker-1&token=a b";
		const result = resolveWorkerUrl(target, true);
		const parsed = new URL(result);

		expect(parsed.host).toBe(window.location.host);
		expect(parsed.pathname).toBe("/wsworker");
		expect(parsed.searchParams.get("target")).toBe(target);
		expect(parsed.protocol).toBe(
			window.location.protocol === "https:" ? "wss:" : "ws:",
		);
	});

	it("uses wss when the page is served over https", () => {
		vi.stubGlobal("window", {
			location: { protocol: "https:", host: "app.example" },
		});
		expect(resolveWorkerUrl("wss://worker.example/ws", true)).toBe(
			`wss://app.example/wsworker?target=${encodeURIComponent("wss://worker.example/ws")}`,
		);
	});

	it("returns the original URL outside a browser", () => {
		vi.stubGlobal("window", undefined);
		const url = "wss://worker.example/ws";
		expect(resolveWorkerUrl(url, true)).toBe(url);
	});
});
