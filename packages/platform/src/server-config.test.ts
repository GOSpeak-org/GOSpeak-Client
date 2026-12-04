import { afterEach, describe, expect, it, vi } from "vitest";
import {
	SERVER_BASE_URL_KEY,
	assertBaseUrl,
	createWebServerConfig,
	normalizeBaseUrl,
} from "./server-config";

afterEach(() => {
	vi.unstubAllGlobals();
});

function installStorage() {
	const store = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			store.set(key, String(value));
		},
		removeItem: (key: string) => {
			store.delete(key);
		},
	});
	return store;
}

/** 与 proxyrules/proxyrules_test.go 的 TestNormalizeBaseURL 逐例对齐。 */
describe("normalizeBaseUrl / 与 Go NormalizeBaseURL 语义对齐", () => {
	const cases: [string, string, string][] = [
		["empty stays empty", "", ""],
		["blank stays empty", "   ", ""],
		[
			"no trailing slash",
			"https://gospeak.example.com",
			"https://gospeak.example.com",
		],
		[
			"one trailing slash",
			"https://gospeak.example.com/",
			"https://gospeak.example.com",
		],
		[
			"many trailing slashes",
			"https://gospeak.example.com////",
			"https://gospeak.example.com",
		],
		[
			"surrounding whitespace and slash",
			"  https://gospeak.example.com/  ",
			"https://gospeak.example.com",
		],
		[
			"explicit port",
			"https://gospeak.example.com:8443/",
			"https://gospeak.example.com:8443",
		],
		[
			"path prefix loses only its trailing slash",
			"https://gospeak.example.com/gospeak/",
			"https://gospeak.example.com/gospeak",
		],
		[
			"loopback with port",
			"http://127.0.0.1:8998/",
			"http://127.0.0.1:8998",
		],
		[
			"ipv6 loopback",
			"http://[::1]:8998/",
			"http://[::1]:8998",
		],
	];

	for (const [name, input, expected] of cases) {
		it(name, () => {
			expect(normalizeBaseUrl(input)).toBe(expected);
		});
	}
});

describe("assertBaseUrl", () => {
	it("accepts empty and absolute http(s) URLs", () => {
		expect(() => assertBaseUrl("")).not.toThrow();
		expect(() => assertBaseUrl("http://a.example")).not.toThrow();
		expect(() => assertBaseUrl("https://a.example/path?x=1")).not.toThrow();
	});

	const invalid: [string, string][] = [
		["relative path", "/api/v1"],
		["schemeless host", "example.com"],
		["invalid character", "http://exa mple.com"],
		["ftp", "ftp://files.example.com"],
		["javascript", "javascript:alert(1)"],
		["file", "file:///etc/passwd"],
		["data", "data:text/plain,hi"],
	];

	for (const [name, url] of invalid) {
		it(`rejects ${name}`, () => {
			expect(() => assertBaseUrl(url)).toThrow();
		});
	}
});

describe("createWebServerConfig / 浏览器降级", () => {
	it("normalizes on read and write, clears on empty", async () => {
		const store = installStorage();
		const config = createWebServerConfig();

		expect(config.getBaseUrlSync()).toBe("");
		expect(await config.getBaseUrl()).toBe("");

		await config.setBaseUrl("  https://voice.example.com///  ");
		expect(store.get(SERVER_BASE_URL_KEY)).toBe("https://voice.example.com");
		expect(config.getBaseUrlSync()).toBe("https://voice.example.com");
		expect(await config.getBaseUrl()).toBe("https://voice.example.com");

		await config.setBaseUrl("");
		expect(store.has(SERVER_BASE_URL_KEY)).toBe(false);
	});

	it("rejects invalid URLs before touching the mirror", async () => {
		const store = installStorage();
		store.set(SERVER_BASE_URL_KEY, "https://old.example");
		const config = createWebServerConfig();
		await expect(config.setBaseUrl("ftp://example.com")).rejects.toThrow();
		expect(store.get(SERVER_BASE_URL_KEY)).toBe("https://old.example");
	});

	it("is safe when localStorage is unavailable (SSR / private mode)", async () => {
		vi.stubGlobal("localStorage", undefined);
		const config = createWebServerConfig();
		expect(config.getBaseUrlSync()).toBe("");
		await expect(config.setBaseUrl("https://a.example")).resolves.toBeUndefined();
		expect(await config.getBaseUrl()).toBe("");
	});
});
