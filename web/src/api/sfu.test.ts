import { describe, expect, it, vi } from "vitest";

vi.mock("@/api/apiClient", () => ({ default: { post: vi.fn() } }));

import { DEFAULT_SFU_PROVIDER } from "@gospeak/sfu-client";
import { resolveSFUProvider } from "./sfu";

describe("resolveSFUProvider", () => {
	it("接受白名单内的 provider", () => {
		expect(resolveSFUProvider({ provider: "livekit" })).toBe("livekit");
	});

	it("缺失 provider 时回退默认值", () => {
		expect(resolveSFUProvider({})).toBe(DEFAULT_SFU_PROVIDER);
		expect(resolveSFUProvider({ provider: undefined })).toBe(
			DEFAULT_SFU_PROVIDER,
		);
		expect(resolveSFUProvider({ provider: null })).toBe(DEFAULT_SFU_PROVIDER);
	});

	it("未知或畸形的 provider 值回退默认值", () => {
		// provider 来自网络响应：任意未知字符串都不能直接交给适配器
		expect(resolveSFUProvider({ provider: "janus" })).toBe(
			DEFAULT_SFU_PROVIDER,
		);
		expect(resolveSFUProvider({ provider: " livekit" })).toBe(
			DEFAULT_SFU_PROVIDER,
		);
		expect(resolveSFUProvider({ provider: "" })).toBe(DEFAULT_SFU_PROVIDER);
		expect(resolveSFUProvider({ provider: 1 })).toBe(DEFAULT_SFU_PROVIDER);
		expect(resolveSFUProvider({ provider: { name: "livekit" } })).toBe(
			DEFAULT_SFU_PROVIDER,
		);
	});
});
