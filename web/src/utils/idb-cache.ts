// IndexedDB KV cache for chat messages and conversation list.
// Two object stores:
//   conversations — cached conversation list (full snapshot)
//   messages — per-conversation message buffers (max 200 each)
//
// Strategy: write-through. On first load, show cached data instantly,
// then refresh from API in background. WS events append/update in-place.

import {
	type IndexedDBOptions,
	requestToPromise,
	transactionDone,
	withIndexedDB,
} from "@gospeak/diagnostics/idb";

const DB_NAME = "gospeak_chat";
// v2：messages 增加 (conversation_id, timestamp) 复合索引，修 getCursor 按主键取「最新」的错误排序
const DB_VERSION = 2;
const MAX_MSGS_PER_CONV = 200;

const CONVERSATIONS = "conversations";
const MESSAGES = "messages";
const BY_CONV = "by_conv";
const BY_CONV_TS = "by_conv_ts";

const DB_OPTIONS: IndexedDBOptions = {
	name: DB_NAME,
	version: DB_VERSION,
	upgrade: (db, tx) => {
		if (!db.objectStoreNames.contains(CONVERSATIONS)) {
			db.createObjectStore(CONVERSATIONS, { keyPath: "conversation_id" });
		}
		const store = db.objectStoreNames.contains(MESSAGES)
			? tx.objectStore(MESSAGES)
			: db.createObjectStore(MESSAGES, { keyPath: "id" });
		// 幂等补索引：v1 升上来的库已存在 messages，只能经事务拿 store。
		if (!store.indexNames.contains(BY_CONV)) {
			store.createIndex(BY_CONV, "conversation_id", { unique: false });
		}
		if (!store.indexNames.contains(BY_CONV_TS)) {
			store.createIndex(BY_CONV_TS, ["conversation_id", "timestamp"], {
				unique: false,
			});
		}
	},
};

export interface CachedConversation {
	conversation_id: string;
	other_identity: string;
	other_display_name: string;
	other_avatar: string;
	last_content: string;
	last_sender_identity: string;
	last_message_at: number;
	unread_count: number;
	cached_at: number;
}

export interface CachedMessage {
	id: string;
	conversation_id: string;
	content: string;
	sender_identity: string;
	sender_display: string;
	sender_role: string;
	timestamp: number;
	reply_to: string;
	target_identity: string;
}

export const chatCache = {
	async getConversations(): Promise<CachedConversation[]> {
		return withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction(CONVERSATIONS, "readonly");
			return requestToPromise<CachedConversation[]>(
				tx.objectStore(CONVERSATIONS).getAll(),
			);
		});
	},

	async setConversations(list: CachedConversation[]): Promise<void> {
		await withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction(CONVERSATIONS, "readwrite");
			const store = tx.objectStore(CONVERSATIONS);
			store.clear();
			for (const item of list) store.put(item);
			await transactionDone(tx);
		});
	},

	async getMessages(convID: string): Promise<CachedMessage[]> {
		return withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction(MESSAGES, "readonly");
			return requestToPromise<CachedMessage[]>(
				tx.objectStore(MESSAGES).index("by_conv").getAll(convID),
			);
		});
	},

	async appendMessages(convID: string, msgs: CachedMessage[]): Promise<void> {
		await withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction(MESSAGES, "readwrite");
			const store = tx.objectStore(MESSAGES);
			for (const msg of msgs) store.put(msg);
			// by_conv 只按 conversation_id 建索引，游标实际按主键 id（随机 UUID）
			// 排序；淘汰必须显式按 timestamp 取最旧的几条。
			const items = await requestToPromise<CachedMessage[]>(
				store.index("by_conv").getAll(convID),
			);
			const excess = items.length - MAX_MSGS_PER_CONV;
			if (excess > 0) {
				const oldest = items
					.sort((a, b) => a.timestamp - b.timestamp)
					.slice(0, excess);
				for (const msg of oldest) store.delete(msg.id);
			}
			await transactionDone(tx);
		});
	},

	async renameConversation(oldID: string, newID: string): Promise<void> {
		if (!oldID || !newID || oldID === newID) return;
		await withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction([CONVERSATIONS, MESSAGES], "readwrite");
			const convStore = tx.objectStore(CONVERSATIONS);
			const msgStore = tx.objectStore(MESSAGES);
			const messages = await requestToPromise<CachedMessage[]>(
				msgStore.index("by_conv").getAll(oldID),
			);
			const conv = await requestToPromise<CachedConversation | undefined>(
				convStore.get(oldID),
			);
			if (conv) {
				convStore.delete(oldID);
				convStore.put({ ...conv, conversation_id: newID });
			}
			for (const msg of messages) {
				msgStore.delete(msg.id);
				msgStore.put({ ...msg, conversation_id: newID });
			}
			await transactionDone(tx);
		});
	},

	async prependMessages(_convID: string, msgs: CachedMessage[]): Promise<void> {
		await withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction(MESSAGES, "readwrite");
			const store = tx.objectStore(MESSAGES);
			for (const msg of msgs) store.put(msg);
			await transactionDone(tx);
		});
	},

	/**
	 * 该会话缓存中 timestamp 最大的一条消息 id。
	 *
	 * 必须走 (conversation_id, timestamp) 复合索引：by_conv 只按 conversation_id 排序，
	 * 同一会话内的顺序退化成主键（随机 UUID）字典序，"prev" 取到的不是最新消息。
	 */
	async getCursor(convID: string): Promise<string | null> {
		return withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction(MESSAGES, "readonly");
			// [convID] 下界、[convID, []] 上界覆盖该会话的全部 timestamp（数组键大于任意数字）。
			const range = IDBKeyRange.bound([convID], [convID, []]);
			const cursor = await requestToPromise(
				tx.objectStore(MESSAGES).index(BY_CONV_TS).openCursor(range, "prev"),
			);
			if (!cursor) return null;
			return (cursor.value as CachedMessage).id;
		});
	},

	async clear(): Promise<void> {
		await withIndexedDB(DB_OPTIONS, async (db) => {
			const tx = db.transaction([CONVERSATIONS, MESSAGES], "readwrite");
			tx.objectStore(CONVERSATIONS).clear();
			tx.objectStore(MESSAGES).clear();
			await transactionDone(tx);
		});
	},
};
