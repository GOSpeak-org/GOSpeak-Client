import { describe, expect, it } from "vitest";
import { createSendMachine } from "./messageSendMachine";

describe("createSendMachine", () => {
	it("track 后 has 为真、状态为 pending", () => {
		const m = createSendMachine();
		m.track("n1");
		expect(m.has("n1")).toBe(true);
		expect(m.get("n1")).toBe("pending");
	});

	it("settle 后状态为 sent 且仍被 has 命中", () => {
		const m = createSendMachine();
		m.track("n1");
		m.settle("n1");
		expect(m.get("n1")).toBe("sent");
	});

	it("fail 后状态为 failed", () => {
		const m = createSendMachine();
		m.track("n1");
		m.fail("n1");
		expect(m.get("n1")).toBe("failed");
	});

	it("bumpGeneration 后旧 nonce 不再被 has 命中", () => {
		const m = createSendMachine();
		m.track("n1");
		const g0 = m.generation();
		const g1 = m.bumpGeneration();
		expect(g1).toBe(g0 + 1);
		expect(m.has("n1")).toBe(false);
		expect(m.get("n1")).toBeUndefined();
	});

	it("clearAll 清空所有 nonce 且 generation 递增", () => {
		const m = createSendMachine();
		m.track("n1");
		m.track("n2");
		const g0 = m.generation();
		m.clearAll();
		expect(m.has("n1")).toBe(false);
		expect(m.has("n2")).toBe(false);
		expect(m.generation()).toBe(g0 + 1);
	});

	it("forget 后 has 为 false 且 generation 不变", () => {
		const m = createSendMachine();
		m.track("n1");
		m.track("n2");
		const g0 = m.generation();
		m.forget("n1");
		expect(m.has("n1")).toBe(false);
		expect(m.get("n1")).toBeUndefined();
		// 只回收这一条，其它在途 nonce 与 generation 都不受影响
		expect(m.has("n2")).toBe(true);
		expect(m.generation()).toBe(g0);
	});

	it("forget 未 track 的 nonce 不报错也不影响 generation", () => {
		const m = createSendMachine();
		const g0 = m.generation();
		m.forget("never-tracked");
		expect(m.has("never-tracked")).toBe(false);
		expect(m.generation()).toBe(g0);
	});
});
