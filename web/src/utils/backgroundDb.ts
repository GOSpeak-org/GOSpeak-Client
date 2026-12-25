import {
	type IndexedDBOptions,
	requestToPromise,
	transactionDone,
	withIndexedDB,
} from "@gospeak/diagnostics/idb";

const DB_NAME = "gospeak-web";
const STORE_NAME = "backgrounds";
const DB_VERSION = 1;
const SHARED_KEY = "shared";
const LEGACY_KEYS = ["light", "dark"] as const;

const DB_OPTIONS: IndexedDBOptions = {
	name: DB_NAME,
	version: DB_VERSION,
	upgrade: (db) => {
		if (!db.objectStoreNames.contains(STORE_NAME)) {
			db.createObjectStore(STORE_NAME);
		}
	},
};

export async function getBackground(): Promise<Blob | null> {
	return withIndexedDB(DB_OPTIONS, async (db) => {
		const store = db
			.transaction(STORE_NAME, "readonly")
			.objectStore(STORE_NAME);
		// 当前只存一份共享背景；light/dark 是分主题时代的遗留键，
		// 读时按顺序回退，旧用户不必迁移就能看到原来的背景。
		for (const key of [SHARED_KEY, ...LEGACY_KEYS]) {
			const result = await requestToPromise(
				store.get(key) as IDBRequest<Blob | undefined>,
			);
			if (result) return result;
		}
		return null;
	});
}

export async function putBackground(blob: Blob): Promise<void> {
	await withIndexedDB(DB_OPTIONS, async (db) => {
		const tx = db.transaction(STORE_NAME, "readwrite");
		const store = tx.objectStore(STORE_NAME);
		store.put(blob, SHARED_KEY);
		for (const key of LEGACY_KEYS) store.delete(key);
		await transactionDone(tx);
	});
}

export async function deleteBackground(): Promise<void> {
	await withIndexedDB(DB_OPTIONS, async (db) => {
		const tx = db.transaction(STORE_NAME, "readwrite");
		const store = tx.objectStore(STORE_NAME);
		store.delete(SHARED_KEY);
		for (const key of LEGACY_KEYS) store.delete(key);
		await transactionDone(tx);
	});
}
