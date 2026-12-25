import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	invoke: vi.fn(),
}));

vi.mock("@gospeak/platform-core", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform-core")>()),
	DESKTOP_BUILD: true,
}));

vi.mock("../bridge", () => ({
	bridge: { invoke: (...args: unknown[]) => mocks.invoke(...args) },
	command: (service: string, method: string) => `${service}.${method}`,
}));

import { createClipboard } from "./clipboard";
import { createServerConfig } from "./server";

class MemoryStorage {
	private readonly items = new Map<string, string>();
	getItem(key: string): string | null {
		return this.items.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.items.set(key, String(value));
	}
	removeItem(key: string): void {
		this.items.delete(key);
	}
}

afterEach(() => {
	mocks.invoke.mockReset();
	delete (globalThis as unknown as { mygo?: unknown }).mygo;
	delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
});

describe("DESKTOP_BUILD 优先于运行期宿主探测", () => {
	it("没有 mygo 宿主时 serverConfig 仍走原生绑定", async () => {
		const storage = new MemoryStorage();
		(globalThis as unknown as { localStorage: MemoryStorage }).localStorage =
			storage;
		mocks.invoke.mockResolvedValue("https://host.example.com/");

		const config = createServerConfig();
		await expect(config.getBaseUrl()).resolves.toBe("https://host.example.com");
		expect(mocks.invoke).toHaveBeenCalledWith("ServerConfig.GetBaseURL");
		expect(config.getBaseUrlSync()).toBe("https://host.example.com");
	});

	it("没有 mygo 宿主时 clipboard 仍走原生绑定", async () => {
		mocks.invoke.mockResolvedValue("from-host");

		await expect(createClipboard().readText()).resolves.toBe("from-host");
		expect(mocks.invoke).toHaveBeenCalledWith("Clipboard.ReadText");
	});
});
