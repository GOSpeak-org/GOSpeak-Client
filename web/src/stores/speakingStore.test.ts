import { beforeEach, describe, expect, it, vi } from "vitest";
import { speakingStore, useSpeakingStore } from "./speakingStore";

describe("speakingStore", () => {
	beforeEach(() => {
		speakingStore.set([]);
	});

	it("set 覆盖发言 identity 列表", () => {
		speakingStore.set(["u1", "u2"]);
		expect(useSpeakingStore.getState()).toEqual(["u1", "u2"]);
	});

	it("再次 set 整体替换（active speakers 快照语义）", () => {
		speakingStore.set(["u1"]);
		speakingStore.set(["u2"]);
		expect(useSpeakingStore.getState()).toEqual(["u2"]);
	});

	it("get 读取非组件侧状态", () => {
		speakingStore.set(["alice"]);
		expect(speakingStore.get()).toEqual(["alice"]);
	});

	it("内容相同的快照不再 setState，订阅者不会收到无谓通知", () => {
		speakingStore.set(["u1", "u2"]);
		const before = useSpeakingStore.getState();
		const listener = vi.fn();
		const unsubscribe = useSpeakingStore.subscribe(listener);

		speakingStore.set(["u1", "u2"]);
		expect(useSpeakingStore.getState()).toBe(before);
		expect(listener).not.toHaveBeenCalled();

		speakingStore.set(["u2", "u1", "u3"]);
		expect(listener).toHaveBeenCalledTimes(1);
		unsubscribe();
	});
});
