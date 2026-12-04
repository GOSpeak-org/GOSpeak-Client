import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatCache, type CachedMessage } from "./idb-cache";

const CONV = "conv-a";
const BASE_TS = 1_700_000_000_000;

/** 主键顺序与 timestamp 相反，专门暴露「按 id 游标淘汰」的旧行为。 */
function makeMessage(index: number): CachedMessage {
	return {
		id: `u-${String(204 - index).padStart(3, "0")}`,
		conversation_id: CONV,
		content: `msg-${index}`,
		sender_identity: "alice",
		sender_display: "Alice",
		sender_role: "member",
		timestamp: BASE_TS + index,
		reply_to: "",
		target_identity: "",
	};
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("chatCache 连接生命周期", () => {
	it("每次读写后都关闭连接，close 次数与 open 次数一致", async () => {
		await chatCache.clear();
		const openSpy = vi.spyOn(IDBFactory.prototype, "open");
		const closeSpy = vi.spyOn(IDBDatabase.prototype, "close");

		await chatCache.setConversations([]);
		await chatCache.getConversations();
		await chatCache.appendMessages(CONV, []);
		await chatCache.getMessages(CONV);
		await chatCache.getCursor(CONV);
		await chatCache.renameConversation(CONV, "conv-b");
		await chatCache.prependMessages(CONV, []);
		await chatCache.clear();

		expect(openSpy).toHaveBeenCalledTimes(8);
		expect(closeSpy).toHaveBeenCalledTimes(8);
	});
});

describe("chatCache 消息淘汰", () => {
	it("超过 200 条时按 timestamp 删除最旧的 5 条", async () => {
		await chatCache.clear();
		await chatCache.appendMessages(
			CONV,
			Array.from({ length: 205 }, (_, i) => makeMessage(i)),
		);

		const kept = await chatCache.getMessages(CONV);
		const keptTimestamps = kept.map((m) => m.timestamp).sort((a, b) => a - b);

		expect(kept).toHaveLength(200);
		expect(keptTimestamps).toEqual(
			Array.from({ length: 200 }, (_, i) => BASE_TS + 5 + i),
		);
		expect(kept.some((m) => m.timestamp < BASE_TS + 5)).toBe(false);
	});
});
