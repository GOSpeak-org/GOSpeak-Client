/**
 * IndexedDB 样板收敛点。
 *
 * backgroundDb / idb-cache / clientLog 各自复制过一份「请求转 Promise、等待事务
 * 完成、开库关库」，三份实现逐字重复且失败兜底不一致。这里只保留一份：调用方
 * 只提供库名、版本与升级逻辑，连接生命周期由 withIndexedDB 统一收口。
 */

export interface IndexedDBOptions {
	name: string;
	version: number;
	/**
	 * 升级钩子。tx 用于给**已存在**的 objectStore 补索引——
	 * 只有 createObjectStore 的返回值能建索引，升版时存量 store 必须经事务拿。
	 */
	upgrade: (db: IDBDatabase, tx: IDBTransaction) => void;
}

/** 单个请求的成功/失败映射成 Promise，好让调用方在事务内顺序 await。 */
export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () =>
			reject(request.error ?? new Error("INDEXEDDB_REQUEST_FAILED"));
	});
}

/**
 * 等待事务结束。
 *
 * 写操作必须等事务完成：请求级 onsuccess 早于事务提交，只等它会把随后回滚的写当成已持久化。
 */
export function transactionDone(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onabort = () => reject(tx.error ?? new Error("INDEXEDDB_ABORTED"));
		tx.onerror = () => reject(tx.error ?? new Error("INDEXEDDB_TX_FAILED"));
	});
}

export function openIndexedDB(options: IndexedDBOptions): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		// 隐私模式或非浏览器运行环境里 indexedDB 可能整个缺失，
		// 先给出可读错误，避免调用方只拿到 ReferenceError。
		if (typeof indexedDB === "undefined") {
			reject(new Error("INDEXEDDB_UNAVAILABLE"));
			return;
		}
		const request = indexedDB.open(options.name, options.version);
		request.onupgradeneeded = () => {
			const tx = request.transaction;
			if (!tx) throw new Error("INDEXEDDB_NO_UPGRADE_TX");
			options.upgrade(request.result, tx);
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () =>
			reject(request.error ?? new Error("INDEXEDDB_OPEN_FAILED"));
	});
}

/** 一次操作一个连接：调用方不关心何时 close，异常路径也不会漏连接。 */
export async function withIndexedDB<T>(
	options: IndexedDBOptions,
	run: (db: IDBDatabase) => Promise<T>,
): Promise<T> {
	const db = await openIndexedDB(options);
	try {
		return await run(db);
	} finally {
		db.close();
	}
}
