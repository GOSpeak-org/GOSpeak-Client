import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { type CachedMessage, chatCache } from "./idb-cache";

/**
 * v1 库只有 by_conv 索引，getCursor 会按主键排序取错「最新」。
 * 单独成文件：升级只能发生一次，必须早于同文件其它用例对 chatCache 的调用。
 */
it("v1 升 v2 时补齐 by_conv_ts 索引，且保留已有缓存", async () => {
	await new Promise<void>((resolve, reject) => {
		const request = indexedDB.open("gospeak_chat", 1);
		request.onupgradeneeded = () => {
			const db = request.result;
			const messages = db.createObjectStore("messages", { keyPath: "id" });
			messages.createIndex("by_conv", "conversation_id", { unique: false });
			db.createObjectStore("conversations", { keyPath: "conversation_id" });
		};
		request.onsuccess = () => {
			const db = request.result;
			const tx = db.transaction("messages", "readwrite");
			tx.objectStore("messages").put({
				id: "old-1",
				conversation_id: "c1",
				timestamp: 5,
			} as CachedMessage);
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		};
		request.onerror = () => reject(request.error);
	});

	// chatCache 以 v2 打开，触发升级；复合索引缺失时这里会抛 NotFoundError
	expect(await chatCache.getCursor("c1")).toBe("old-1");
});
