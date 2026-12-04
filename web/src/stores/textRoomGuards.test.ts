import { describe, expect, it } from "vitest";
import { createIsStale } from "./textRoomGuards";

/**
 * 代次守卫的特征网：切房会同时改房间号与 generation，
 * 但只要任一变化就必须判为过期——迟到响应不得写进当前房间。
 */
function harness(initialRoom: string | null, initialGeneration: number) {
	let room = initialRoom;
	let generation = initialGeneration;
	const isStale = createIsStale({
		getRoom: () => room,
		getGeneration: () => generation,
	});
	return {
		isStale,
		set(nextRoom: string | null, nextGeneration: number) {
			room = nextRoom;
			generation = nextGeneration;
		},
	};
}

describe("createIsStale", () => {
	it("同房间同代次不算过期", () => {
		const h = harness("room-A", 3);
		expect(h.isStale("room-A", 3)).toBe(false);
	});

	it("仅房间变化即过期", () => {
		const h = harness("room-A", 3);
		h.set("room-B", 3);
		expect(h.isStale("room-A", 3)).toBe(true);
	});

	it("仅代次变化即过期", () => {
		const h = harness("room-A", 3);
		h.set("room-A", 4);
		expect(h.isStale("room-A", 3)).toBe(true);
	});

	it("房间与代次同时变化即过期", () => {
		const h = harness("room-A", 3);
		h.set("room-B", 4);
		expect(h.isStale("room-A", 3)).toBe(true);
	});

	it("无房间状态（null）按 null 比较，捕获值也是 null 时未过期", () => {
		const h = harness(null, 1);
		expect(h.isStale(null, 1)).toBe(false);
		h.set("room-A", 1);
		expect(h.isStale(null, 1)).toBe(true);
	});
});
