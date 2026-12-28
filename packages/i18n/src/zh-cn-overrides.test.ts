import { describe, expect, it } from "vitest";
import enUS from "./locales/en-US.json";
import overrides from "./zh-cn-overrides.json";
import zhCN from "./locales/zh-CN.json";

describe("zh-CN 运行时语言包", () => {
	it("只保留与 key 不同的覆写条目，其余直接用中文 key", () => {
		const nonIdentity = Object.fromEntries(
			Object.entries(zhCN).filter(([key, value]) => value !== key),
		);
		expect(nonIdentity).toEqual(overrides);
	});

	it("en-US 与 zh-CN 的 key 一一对应", () => {
		expect(Object.keys(enUS).sort()).toEqual(Object.keys(zhCN).sort());
	});
});
