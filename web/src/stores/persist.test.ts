import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("idb-keyval", () => ({
	get: vi.fn(),
	set: vi.fn(),
}));

import {
	createPersistedSlice,
	localStoragePersistStorage,
	type PersistStorage,
} from "./persist";

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

function createFakeStore<S extends object>(initial: S) {
	let state = initial;
	const listeners = new Set<(next: S, prev: S) => void>();
	return {
		getState: () => state,
		setState: (partial: Partial<S>) => {
			const prev = state;
			state = { ...state, ...partial };
			for (const listener of listeners) listener(state, prev);
		},
		subscribe: (listener: (next: S, prev: S) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

class MemoryStorage {
	private items = new Map<string, string>();
	getItem(key: string): string | null {
		return this.items.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.items.set(key, value);
	}
	clear(): void {
		this.items.clear();
	}
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("createPersistedSlice / 同步初始值 + 异步 hydrate", () => {
	it("模块返回时保持初始值，读取完成后只回填用户尚未改动的字段", async () => {
		const pending = deferred<unknown>();
		const set = vi.fn(async () => {});
		const storage: PersistStorage = { get: () => pending.promise, set };
		const initial = { bitrate: 64000, input: "", stereo: false, extra: 0 };
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial,
			debounceMs: 50,
		});
		const store = createFakeStore({ ...initial });
		slice.subscribePersist(store);

		// 同步阶段：IndexedDB 还没返回，store 已经可用
		expect(store.getState()).toEqual(initial);

		// 用户在 hydrate 返回前改了 bitrate
		store.setState({ bitrate: 96000 });

		pending.resolve({ bitrate: 128000, input: "mic-2", stereo: true });
		await slice.hydrated;

		expect(store.getState()).toEqual({
			bitrate: 96000, // 用户已改，不覆盖
			input: "mic-2",
			stereo: true,
			extra: 0,
		});

		// 用户改动没有等待 hydrate 就进入防抖写入；hydrate 合并后会取消旧防抖并
		// 补写一次合并态，最终落盘内容同时包含用户改动与回填的其他字段。
		vi.advanceTimersByTime(50);
		expect(set).toHaveBeenCalledTimes(1);
		expect(set).toHaveBeenCalledWith("prefs", {
			bitrate: 96000,
			input: "mic-2",
			stereo: true,
			extra: 0,
		});
	});

	it("用户改后又改回初始值，也不被 hydrate 的旧值覆盖", async () => {
		const pending = deferred<unknown>();
		const storage: PersistStorage = {
			get: () => pending.promise,
			set: vi.fn(async () => {}),
		};
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { bitrate: 64000, stereo: false },
			debounceMs: 50,
		});
		const store = createFakeStore({ bitrate: 64000, stereo: false });
		slice.subscribePersist(store);

		// 用户先把 bitrate 改到 96000 又改回 64000（当前值等于 initial）
		store.setState({ bitrate: 96000 });
		store.setState({ bitrate: 64000 });

		pending.resolve({ bitrate: 128000, stereo: true });
		await slice.hydrated;

		expect(store.getState()).toEqual({ bitrate: 64000, stereo: true });
	});

	it("sanitize 返回 undefined 时丢弃持久化数据，状态保持初始值", async () => {
		const storage: PersistStorage = {
			get: async () => ({ broken: true }),
			set: vi.fn(async () => {}),
		};
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { quality: "1080p" },
			sanitize: () => undefined,
		});
		const store = createFakeStore({ quality: "1080p" });
		slice.subscribePersist(store);
		await slice.hydrated;
		expect(store.getState()).toEqual({ quality: "1080p" });
	});

	it("支持自定义 merge，可覆盖默认的逐字段保护策略", async () => {
		const storage: PersistStorage = {
			get: async () => ({ count: 5 }),
			set: vi.fn(async () => {}),
		};
		const merge = vi.fn(
			(persisted: { count: number }, current: { count: number }) => ({
				count: persisted.count + current.count,
			}),
		);
		const slice = createPersistedSlice({
			storage,
			key: "counter",
			initial: { count: 1 },
			merge,
		});
		const store = createFakeStore({ count: 2 });
		slice.subscribePersist(store);
		await slice.hydrated;
		expect(merge).toHaveBeenCalledWith(
			{ count: 5 },
			{ count: 2 },
			expect.objectContaining({ initial: { count: 1 }, wholeDirty: false }),
		);
		expect(store.getState()).toEqual({ count: 7 });
	});

	it("hydrate 返回前已落盘的旧写入，会在 hydrate 合并后被合并态补写修复", async () => {
		const pending = deferred<unknown>();
		const set = vi.fn(async () => {});
		const storage: PersistStorage = { get: () => pending.promise, set };
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { bitrate: 64000, input: "" },
			debounceMs: 50,
		});
		const store = createFakeStore({ bitrate: 64000, input: "" });
		slice.subscribePersist(store);

		// 用户改动不等待 hydrate：防抖到点先落盘一次（只含用户改动的字段）
		store.setState({ bitrate: 96000 });
		vi.advanceTimersByTime(50);
		expect(set).toHaveBeenCalledTimes(1);
		expect(set).toHaveBeenLastCalledWith("prefs", {
			bitrate: 96000,
			input: "",
		});

		// hydrate 随后返回旧数据：input 回填、bitrate 保留用户选择
		pending.resolve({ bitrate: 128000, input: "mic-2" });
		await slice.hydrated;
		expect(store.getState()).toEqual({ bitrate: 96000, input: "mic-2" });

		// 合并完成后补写完整合并态，修复第一次写入丢失的 input
		vi.advanceTimersByTime(50);
		expect(set).toHaveBeenCalledTimes(2);
		expect(set).toHaveBeenLastCalledWith("prefs", {
			bitrate: 96000,
			input: "mic-2",
		});
	});

	it("没有用户改动时 hydrate 回填不会触发额外写入", async () => {
		const set = vi.fn(async () => {});
		const storage: PersistStorage = {
			get: async () => ({ bitrate: 128000 }),
			set,
		};
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { bitrate: 64000 },
			debounceMs: 50,
		});
		const store = createFakeStore({ bitrate: 64000 });
		slice.subscribePersist(store);
		await slice.hydrated;
		vi.advanceTimersByTime(100);
		expect(store.getState().bitrate).toBe(128000);
		expect(set).not.toHaveBeenCalled();
	});

	it("读取失败时记录错误且 hydrated 正常 resolve，不产生未处理拒绝", async () => {
		const storage: PersistStorage = {
			get: async () => {
				throw new Error("idb unavailable");
			},
			set: vi.fn(async () => {}),
		};
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { quality: "1080p" },
		});
		const store = createFakeStore({ quality: "1080p" });
		slice.subscribePersist(store);

		await expect(slice.hydrated).resolves.toBeUndefined();
		expect(store.getState().quality).toBe("1080p");
		expect(console.error).toHaveBeenCalled();
	});

	it("读取先完成、subscribePersist 后接入时仍会把持久化值回填", async () => {
		const storage: PersistStorage = {
			get: async () => ({ quality: "720p" }),
			set: vi.fn(async () => {}),
		};
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { quality: "1080p" },
		});
		await slice.hydrated;
		const store = createFakeStore({ quality: "1080p" });
		slice.subscribePersist(store);
		expect(store.getState().quality).toBe("720p");
	});
});

describe("createPersistedSlice / 持久化写入", () => {
	it("只在选中的切片变化时防抖写入，并跳过未改动的瞬时字段", () => {
		const set = vi.fn(async () => {});
		const storage: PersistStorage = { get: async () => undefined, set };
		const slice = createPersistedSlice<{ volume: number }>({
			storage,
			key: "audio",
			initial: { volume: 1 },
			debounceMs: 50,
		});
		const store = createFakeStore({ volume: 1, devices: [] as string[] });
		slice.subscribePersist(store, (s) => ({ volume: s.volume }));

		// 只改瞬时字段：选中切片不变，不排队写入
		store.setState({ devices: ["mic-1"] });
		vi.advanceTimersByTime(50);
		expect(set).not.toHaveBeenCalled();

		store.setState({ volume: 2 });
		store.setState({ volume: 3 });
		vi.advanceTimersByTime(49);
		expect(set).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(set).toHaveBeenCalledTimes(1);
		expect(set).toHaveBeenCalledWith("audio", { volume: 3 });
	});

	it("写入失败时记录错误，不回抛到订阅方", async () => {
		const storage: PersistStorage = {
			get: async () => undefined,
			set: async () => {
				throw new Error("quota exceeded");
			},
		};
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { volume: 1 },
			debounceMs: 10,
		});
		const store = createFakeStore({ volume: 1 });
		slice.subscribePersist(store);
		store.setState({ volume: 2 });

		vi.advanceTimersByTime(10);
		await Promise.resolve();
		await Promise.resolve();
		expect(console.error).toHaveBeenCalled();
	});

	it("withoutPersist 抑制订阅写入，异常后恢复抑制状态", () => {
		const set = vi.fn(async () => {});
		const storage: PersistStorage = { get: async () => undefined, set };
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { volume: 1 },
			debounceMs: 50,
		});
		const store = createFakeStore({ volume: 1 });
		slice.subscribePersist(store);

		expect(() =>
			slice.withoutPersist(() => {
				store.setState({ volume: 2 });
				throw new Error("boom");
			}),
		).toThrow("boom");
		vi.advanceTimersByTime(50);
		expect(set).not.toHaveBeenCalled();

		store.setState({ volume: 3 });
		vi.advanceTimersByTime(50);
		expect(set).toHaveBeenCalledWith("prefs", { volume: 3 });
	});

	it("取消订阅后不再写入", () => {
		const set = vi.fn(async () => {});
		const storage: PersistStorage = { get: async () => undefined, set };
		const slice = createPersistedSlice({
			storage,
			key: "prefs",
			initial: { volume: 1 },
			debounceMs: 50,
		});
		const store = createFakeStore({ volume: 1 });
		const unsubscribe = slice.subscribePersist(store);
		unsubscribe();
		store.setState({ volume: 2 });
		vi.advanceTimersByTime(50);
		expect(set).not.toHaveBeenCalled();
	});
});

describe("localStoragePersistStorage", () => {
	it("JSON 序列化写入并读回，缺失 key 返回 undefined", async () => {
		const memory = new MemoryStorage();
		vi.stubGlobal("localStorage", memory);
		try {
			await localStoragePersistStorage.set("prefs", { quality: "720p" });
			expect(memory.getItem("prefs")).toBe('{"quality":"720p"}');
			await expect(localStoragePersistStorage.get("prefs")).resolves.toEqual({
				quality: "720p",
			});
			await expect(
				localStoragePersistStorage.get("missing"),
			).resolves.toBeUndefined();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("SSR / 无 localStorage 时静默降级为空读写", async () => {
		vi.stubGlobal("localStorage", undefined);
		try {
			await expect(
				localStoragePersistStorage.get("prefs"),
			).resolves.toBeUndefined();
			await expect(
				localStoragePersistStorage.set("prefs", { quality: "720p" }),
			).resolves.toBeUndefined();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("存储内容不是合法 JSON 时拒绝，由 hydrate 统一记录并回退初始值", async () => {
		const memory = {
			getItem: () => "{not-json",
			setItem: () => {},
		};
		vi.stubGlobal("localStorage", memory);
		try {
			await expect(localStoragePersistStorage.get("prefs")).rejects.toThrow();
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("localStorage 读/写抛错（隐私模式、配额）时拒绝并交给调用方兜底", async () => {
		const quotaError = new Error("QuotaExceededError");
		const memory = {
			getItem: () => {
				throw new Error("SecurityError");
			},
			setItem: () => {
				throw quotaError;
			},
		};
		vi.stubGlobal("localStorage", memory);
		try {
			await expect(localStoragePersistStorage.get("prefs")).rejects.toThrow(
				"SecurityError",
			);
			await expect(
				localStoragePersistStorage.set("prefs", { quality: "720p" }),
			).rejects.toBe(quotaError);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
