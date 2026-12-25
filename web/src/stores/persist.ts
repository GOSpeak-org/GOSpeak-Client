import { get, set } from "idb-keyval";
import { debounce } from "lodash-es";

/**
 * 持久化切片（persisted slice）的统一 hydration / 写入策略。
 *
 * 固定策略：
 * - 同步初始值 + 异步 hydrate：store 模块求值时始终先拿到明确的初始 state，
 *   持久化读取在后台进行，不阻塞首屏模块求值；
 * - 用户已改不覆盖：hydrate 回填时按「用户改动过的字段集合（dirty keys）」保护，
 *   字段即使改后又改回初始值也保留用户选择（也支持调用方传入自定义 merge）；
 * - 持久化写入不加锁：用户改动立即进入防抖写入，不等待 hydrate 完成；hydrate
 *   自身回填时通过 withoutPersist 跳过写回；若 hydrate 前已有用户改动且在
 *   hydrate 返回前发生了落盘，hydrate 合并完成后会再补写一次合并态，修复旧
 *   写入可能覆盖掉的其他字段。
 *
 * storage 采用极简 get/set 适配器，内置 IndexedDB（idb-keyval）与 localStorage 两种。
 */

export interface PersistStorage {
	get(key: string): Promise<unknown>;
	set(key: string, value: unknown): Promise<void>;
}

/** IndexedDB 适配器（idb-keyval，支持结构化克隆的任意值）。 */
export const idbPersistStorage: PersistStorage = {
	get: (key) => get(key),
	set: (key, value) => set(key, value),
};

/** localStorage 适配器（JSON 序列化；SSR/无 localStorage 环境静默降级为空读写）。 */
export const localStoragePersistStorage: PersistStorage = {
	async get(key) {
		if (typeof globalThis.localStorage === "undefined") return undefined;
		const raw = globalThis.localStorage.getItem(key);
		if (raw === null) return undefined;
		return JSON.parse(raw) as unknown;
	},
	async set(key, value) {
		if (typeof globalThis.localStorage === "undefined") return;
		globalThis.localStorage.setItem(key, JSON.stringify(value));
	},
};

/** 与 zustand store 结构兼容的最小接入面。 */
export interface PersistedStore<S> {
	getState(): S;
	setState(partial: Partial<S>): void;
	subscribe(listener: (state: S, prevState: S) => void): () => void;
}

/** 自定义 merge 可用的元信息。 */
export interface MergeContext<T> {
	readonly initial: T;
	/** 用户已改动过的顶层字段（仅对象切片使用）。 */
	readonly dirtyKeys: ReadonlySet<string>;
	/** 切片不是对象时，用户是否改动过。 */
	readonly wholeDirty: boolean;
}

export interface CreatePersistedSliceOptions<T> {
	storage: PersistStorage;
	key: string;
	initial: T;
	/** 校验/归一化持久化原始值；返回 undefined 表示丢弃该数据。 */
	sanitize?: (persisted: unknown) => T | undefined;
	/** 合并持久化值与当前值；默认逐字段仅在用户未改动该字段时回填。 */
	merge?: (persisted: T, current: T, context: MergeContext<T>) => T;
	/** 持久化写入防抖，默认 200ms。 */
	debounceMs?: number;
}

export interface PersistedSlice<T> {
	/**
	 * hydrate 流程结束（成功、丢弃或失败兜底）后 resolve，永不 reject。
	 * 注意：如果读取先于 subscribePersist 完成，持久化值会在 subscribePersist
	 * 调用时同步回填——调用方在 subscribePersist 之后读取 store 才是最终状态。
	 */
	readonly hydrated: Promise<void>;
	/**
	 * 接入 zustand store：立即注册持久化订阅并应用（或等待）hydrate 数据。
	 * 必须在 store 模块求值时同步调用一次；返回取消订阅函数。
	 */
	subscribePersist<S>(
		store: PersistedStore<S>,
		select?: (state: S) => T,
		apply?: (next: T) => Partial<S>,
	): () => void;
	/** 执行不触发持久化写入的状态更新（用于设备列表等瞬时状态）。 */
	withoutPersist<R>(fn: () => R): R;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function shallowEqualSlice<T>(a: T, b: T): boolean {
	if (Object.is(a, b)) return true;
	if (!isPlainRecord(a) || !isPlainRecord(b)) return false;
	const aKeys = Object.keys(a);
	const bKeys = Object.keys(b);
	if (aKeys.length !== bKeys.length) return false;
	for (const key of aKeys) {
		if (!Object.hasOwn(b, key) || !Object.is(a[key], b[key])) {
			return false;
		}
	}
	return true;
}

function defaultMerge<T>(
	persisted: T,
	current: T,
	context: MergeContext<T>,
): T {
	const { initial, dirtyKeys, wholeDirty } = context;
	if (
		isPlainRecord(persisted) &&
		isPlainRecord(current) &&
		isPlainRecord(initial)
	) {
		const merged: Record<string, unknown> = { ...current };
		for (const key of Object.keys(persisted)) {
			if (!Object.hasOwn(initial, key)) continue;
			// 用户改动过的字段优先（即使当前值恰好等于初始值也不回填旧值）。
			if (dirtyKeys.has(key)) continue;
			merged[key] = persisted[key];
		}
		return merged as T;
	}
	if (wholeDirty) return current;
	return Object.is(current, initial) ? persisted : current;
}

export function createPersistedSlice<T>(
	options: CreatePersistedSliceOptions<T>,
): PersistedSlice<T> {
	const { storage, key, initial, sanitize, merge, debounceMs = 200 } = options;

	let resolveHydrated!: () => void;
	const hydrated = new Promise<void>((resolve) => {
		resolveHydrated = resolve;
	});
	let hydratedSettled = false;
	const settleHydrated = () => {
		if (hydratedSettled) return;
		hydratedSettled = true;
		resolveHydrated();
	};

	let suppressDepth = 0;
	let store: PersistedStore<unknown> | null = null;
	let selectSlice: (state: unknown) => T = (state) => state as T;
	let applySlice: (next: T) => Partial<unknown> = (next) =>
		next as Partial<unknown>;
	let unsubscribe: (() => void) | null = null;
	let pendingPersisted: T | undefined;
	let hasPendingPersisted = false;
	let loadDone = false;
	const dirtyKeys = new Set<string>();
	let wholeDirty = false;
	let changedBeforeHydration = false;

	const withoutPersist = <R>(fn: () => R): R => {
		suppressDepth++;
		try {
			return fn();
		} finally {
			suppressDepth--;
		}
	};

	const logLoadError = (error: unknown) => {
		console.error(`Failed to load persisted state for "${key}":`, error);
	};
	const logPersistError = (error: unknown) => {
		console.error(`Failed to persist state for "${key}":`, error);
	};

	const write = (value: T) => {
		// 写入不加锁：不等待 hydrate，也不与其他写入串行化，只兜底错误避免未处理拒绝。
		try {
			void Promise.resolve(storage.set(key, value)).catch(logPersistError);
		} catch (error) {
			logPersistError(error);
		}
	};
	const debouncedWrite = debounce(write, debounceMs);

	const applyPersisted = (persisted: T, target: PersistedStore<unknown>) => {
		const current = selectSlice(target.getState());
		const next = merge
			? merge(persisted, current, { initial, dirtyKeys, wholeDirty })
			: defaultMerge(persisted, current, { initial, dirtyKeys, wholeDirty });
		if (shallowEqualSlice(next, current)) return;
		withoutPersist(() => {
			target.setState(applySlice(next));
		});
	};

	// store 模块求值时同步发起读取（不阻塞模块求值），读取完成后默认合并回填。
	let loadPromise: Promise<unknown>;
	try {
		loadPromise = Promise.resolve(storage.get(key));
	} catch (error) {
		loadPromise = Promise.reject(error);
	}
	void loadPromise
		.then((raw) => {
			if (raw === undefined || raw === null) return;
			const persisted = sanitize ? sanitize(raw) : (raw as T);
			if (persisted === undefined) return;
			if (store) {
				applyPersisted(persisted, store);
				if (changedBeforeHydration) {
					// hydrate 前用户已改动并可能已触发过未加锁写入：用合并后的完整切片
					// 重新排队一次写入，修复旧写入丢掉的其他持久化字段。
					debouncedWrite.cancel();
					debouncedWrite(selectSlice(store.getState()));
				}
				return;
			}
			// 尚未接入 store（极端情况）：保留数据，接入时再应用。
			pendingPersisted = persisted;
			hasPendingPersisted = true;
		})
		.catch(logLoadError)
		.finally(() => {
			loadDone = true;
			settleHydrated();
		});

	const subscribePersist = <S>(
		target: PersistedStore<S>,
		select?: (state: S) => T,
		apply?: (next: T) => Partial<S>,
	): (() => void) => {
		if (store) {
			return unsubscribe ?? (() => {});
		}
		const targetStore = target as unknown as PersistedStore<unknown>;
		store = targetStore;
		selectSlice = select
			? (state) => select(state as S)
			: (state) => state as T;
		applySlice = apply
			? (next) => apply(next) as Partial<unknown>
			: (next) => next as Partial<unknown>;

		unsubscribe = targetStore.subscribe((state, prevState) => {
			if (suppressDepth > 0) return;
			const next = selectSlice(state);
			const prev = selectSlice(prevState);
			if (shallowEqualSlice(next, prev)) return;
			if (isPlainRecord(next) && isPlainRecord(prev)) {
				for (const key of new Set([
					...Object.keys(next),
					...Object.keys(prev),
				])) {
					if (!Object.is(next[key], prev[key])) dirtyKeys.add(key);
				}
			} else {
				wholeDirty = true;
			}
			if (!loadDone) changedBeforeHydration = true;
			debouncedWrite(next);
		});

		if (hasPendingPersisted) {
			const persisted = pendingPersisted as T;
			hasPendingPersisted = false;
			pendingPersisted = undefined;
			applyPersisted(persisted, targetStore);
		} else if (loadDone) {
			settleHydrated();
		}

		return () => {
			unsubscribe?.();
			unsubscribe = null;
			store = null;
			debouncedWrite.cancel();
		};
	};

	return { hydrated, subscribePersist, withoutPersist };
}
