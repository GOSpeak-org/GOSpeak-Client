// IndexedDB KV cache for chat messages and conversation list.
// Two object stores:
//   conversations — cached conversation list (full snapshot)
//   messages — per-conversation message buffers (max 200 each)
//
// Strategy: write-through. On first load, show cached data instantly,
// then refresh from API in background. WS events append/update in-place.

const DB_NAME = "gospeak_chat";
const DB_VERSION = 1;
const MAX_MSGS_PER_CONV = 200;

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

function openDB(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains("conversations")) {
				db.createObjectStore("conversations", { keyPath: "conversation_id" });
			}
			if (!db.objectStoreNames.contains("messages")) {
				const store = db.createObjectStore("messages", {
					keyPath: "id",
				});
				store.createIndex("by_conv", "conversation_id", { unique: false });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function withDB<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> {
	const db = await openDB();
	try {
		return await run(db);
	} finally {
		db.close();
	}
}

export const chatCache = {
	async getConversations(): Promise<CachedConversation[]> {
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction("conversations", "readonly");
					const store = tx.objectStore("conversations");
					const req = store.getAll();
					req.onsuccess = () => resolve(req.result as CachedConversation[]);
					req.onerror = () => reject(req.error);
				}),
		);
	},

	async setConversations(list: CachedConversation[]): Promise<void> {
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction("conversations", "readwrite");
					const store = tx.objectStore("conversations");
					store.clear();
					for (const item of list) {
						store.put(item);
					}
					tx.oncomplete = () => resolve();
					tx.onerror = () => reject(tx.error);
				}),
		);
	},

	async getMessages(convID: string): Promise<CachedMessage[]> {
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction("messages", "readonly");
					const store = tx.objectStore("messages");
					const index = store.index("by_conv");
					const req = index.getAll(convID);
					req.onsuccess = () => resolve(req.result as CachedMessage[]);
					req.onerror = () => reject(req.error);
				}),
		);
	},

	async appendMessages(convID: string, msgs: CachedMessage[]): Promise<void> {
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction("messages", "readwrite");
					const store = tx.objectStore("messages");
					for (const msg of msgs) {
						store.put(msg);
					}
					// by_conv 只按 conversation_id 建索引，游标实际按主键 id（随机 UUID）
					// 排序；淘汰必须显式按 timestamp 取最旧的几条。
					const allReq = store.index("by_conv").getAll(convID);
					allReq.onsuccess = () => {
						const items = allReq.result as CachedMessage[];
						const excess = items.length - MAX_MSGS_PER_CONV;
						if (excess <= 0) return;
						for (const msg of items
							.sort((a, b) => a.timestamp - b.timestamp)
							.slice(0, excess)) {
							store.delete(msg.id);
						}
					};
					allReq.onerror = () => reject(allReq.error);
					tx.oncomplete = () => resolve();
					tx.onerror = () => reject(tx.error);
				}),
		);
	},

	async renameConversation(oldID: string, newID: string): Promise<void> {
		if (!oldID || !newID || oldID === newID) return;
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction(["conversations", "messages"], "readwrite");
					const convStore = tx.objectStore("conversations");
					const msgStore = tx.objectStore("messages");
					const index = msgStore.index("by_conv");
					const msgReq = index.getAll(oldID);
					msgReq.onerror = () => reject(msgReq.error);
					msgReq.onsuccess = () => {
						const messages = msgReq.result as CachedMessage[];
						const convReq = convStore.get(oldID);
						convReq.onerror = () => reject(convReq.error);
						convReq.onsuccess = () => {
							const conv = convReq.result as CachedConversation | undefined;
							if (conv) {
								convStore.delete(oldID);
								convStore.put({ ...conv, conversation_id: newID });
							}
							for (const msg of messages) {
								msgStore.delete(msg.id);
								msgStore.put({ ...msg, conversation_id: newID });
							}
						};
					};
					tx.oncomplete = () => resolve();
					tx.onerror = () => reject(tx.error);
				}),
		);
	},

	async prependMessages(_convID: string, msgs: CachedMessage[]): Promise<void> {
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction("messages", "readwrite");
					const store = tx.objectStore("messages");
					for (const msg of msgs) {
						store.put(msg);
					}
					tx.oncomplete = () => resolve();
					tx.onerror = () => reject(tx.error);
				}),
		);
	},

	async getCursor(convID: string): Promise<string | null> {
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction("messages", "readonly");
					const index = tx.objectStore("messages").index("by_conv");
					const req = index.openCursor(convID, "prev");
					req.onsuccess = () => {
						if (req.result) {
							resolve((req.result.value as CachedMessage).id);
						} else {
							resolve(null);
						}
					};
					req.onerror = () => reject(req.error);
				}),
		);
	},

	async clear(): Promise<void> {
		return withDB(
			(db) =>
				new Promise((resolve, reject) => {
					const tx = db.transaction(["conversations", "messages"], "readwrite");
					tx.objectStore("conversations").clear();
					tx.objectStore("messages").clear();
					tx.oncomplete = () => resolve();
					tx.onerror = () => reject(tx.error);
				}),
		);
	},
};
