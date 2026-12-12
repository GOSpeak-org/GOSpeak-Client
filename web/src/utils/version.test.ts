import { describe, expect, it } from "vitest";
import {
	compareVersion,
	parseVersion,
	safeHttpUrl,
	truncateNotes,
} from "./version";

/**
 * 版本工具是客户端 / 服务端更新共用的唯一实现：这里覆盖的规则就是
 * 「检查更新」的判定依据，改这里等于改所有端的更新判定。
 */
describe("parseVersion", () => {
	it("解析三段版本号，容忍前导 v 与空白", () => {
		expect(parseVersion("1.2.3")).toEqual({ core: [1, 2, 3], pre: "" });
		expect(parseVersion(" v1.2.3 ")).toEqual({ core: [1, 2, 3], pre: "" });
		expect(parseVersion("1.2.3-rc.1")).toEqual({
			core: [1, 2, 3],
			pre: "rc.1",
		});
	});

	it("不足三段或非数字返回 null", () => {
		expect(parseVersion("dev")).toBeNull();
		expect(parseVersion("1.2")).toBeNull();
		expect(parseVersion("1.2.x")).toBeNull();
		expect(parseVersion("")).toBeNull();
	});
});

describe("compareVersion", () => {
	it("按数字段比较", () => {
		expect(compareVersion("1.2.4", "1.2.3")).toBe(1);
		expect(compareVersion("1.2.3", "1.2.4")).toBe(-1);
		expect(compareVersion("1.2.3", "1.2.3")).toBe(0);
	});

	it("正式版高于同版本预发布", () => {
		expect(compareVersion("1.2.3", "1.2.3-rc.1")).toBe(1);
		expect(compareVersion("1.2.3-rc.1", "1.2.3")).toBe(-1);
	});

	it("任一不可解析时返回 0，调用方用 comparable 区分", () => {
		expect(compareVersion("dev", "1.2.3")).toBe(0);
	});
});

describe("safeHttpUrl", () => {
	it("放行 http / https", () => {
		expect(safeHttpUrl("https://github.com/gospeak/releases/tag/v1.2.0")).toBe(
			"https://github.com/gospeak/releases/tag/v1.2.0",
		);
		expect(safeHttpUrl("http://example.com/release")).toBe(
			"http://example.com/release",
		);
	});

	it("拒绝非 http(s) scheme", () => {
		expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
		expect(safeHttpUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
		expect(safeHttpUrl("file:///etc/passwd")).toBeNull();
		expect(safeHttpUrl("ftp://files.example.com/x")).toBeNull();
	});

	it("空值与不可解析值返回 null", () => {
		expect(safeHttpUrl(undefined)).toBeNull();
		expect(safeHttpUrl("")).toBeNull();
		expect(safeHttpUrl("not a url")).toBeNull();
		expect(safeHttpUrl("/relative/path")).toBeNull();
	});
});

describe("truncateNotes", () => {
	it("按字符截断，不切断多字节字符", () => {
		const long = "长".repeat(2500);
		const out = truncateNotes(long);
		expect(Array.from(out).length).toBe(2000);
		expect(out.endsWith("…")).toBe(true);
	});

	it("短文本原样返回", () => {
		expect(truncateNotes(" 短说明 ")).toBe("短说明");
	});
});
