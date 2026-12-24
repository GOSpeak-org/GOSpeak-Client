import { create } from "zustand";
import { debounce } from "lodash-es";
import {
	type UnreadCursor,
	listUnreadCursors,
	markRoomReadRemote,
} from "@gospeak/api-client/unread";
import { socketStore } from "@/stores/socketStore";

/** 文字频道未读数的本地持久化键。 */
export const UNREAD_STORAGE_KEY = "gospeak_text_unread";

interface UnreadState {
	/** 文字频道未读数：key = room_uuid，进入频道清零，本地持久化以跨刷新保留 */
	unreadByRoom: Record<string, number>;
	/** 某个频道来了一条未读消息（自己发的不算，由调用方过滤）。 */
	increment: (roomUUID: string) => void;
	/**
	 * 进入频道 / 手动查看时清零该频道未读。
	 *
	 * 本地**乐观**清零后把游标推给服务端（跨端同步）；推送失败只记日志，
	 * 不回滚本地——未读不是强一致数据，为了一个后台请求把角标弹回来
	 * 只会让用户看到「清了又出现」的抖动。
	 */
	markRead: (roomUUID: string, lastReadMessageUUID?: string) => void;
	/** 用服务端游标整体覆盖本地未读（跨端同步），覆盖后经防抖持久化。 */
	hydrate: (map: Record<string, number>) => void;
}

/**
 * 未读快照清洗：只保留「有限正数」并向下取整。
 *
 * 脏值来源不止 localStorage（可能被外部写坏），还包括服务端游标 hydrate
 * 传入的 map——两端都不该把非对象、负数、NaN、字符串数字直接送进 UI 角标。
 * 因此 loadUnread 与 hydrate 共用这一个函数，避免两份清洗逻辑漂移。
 */
function sanitizeUnread(raw: Record<string, unknown>): Record<string, number> {
	if (!raw || typeof raw !== "object") return {};
	const result: Record<string, number> = {};
	for (const [key, value] of Object.entries(raw)) {
		if (typeof value === "number" && Number.isFinite(value) && value > 0) {
			result[key] = Math.floor(value);
		}
	}
	return result;
}

/** 从 localStorage 读取未读快照，读到的原始结构交给 sanitizeUnread 清洗。 */
function loadUnread(): Record<string, number> {
	try {
		const raw = localStorage.getItem(UNREAD_STORAGE_KEY);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return {};
		return sanitizeUnread(parsed as Record<string, unknown>);
	} catch {
		return {};
	}
}

const UNREAD_PERSIST_DEBOUNCE_MS = 200;

function writeUnread(map: Record<string, number>): void {
	try {
		localStorage.setItem(UNREAD_STORAGE_KEY, JSON.stringify(map));
	} catch {
		// 隐私模式 / 存储配额不足：未读只保留在内存里，不影响聊天
	}
}

export const useUnreadStore = create<UnreadState>((set) => ({
	unreadByRoom: loadUnread(),
	increment: (roomUUID) =>
		set((prev) => {
			if (!roomUUID) return prev;
			const unreadByRoom = {
				...prev.unreadByRoom,
				[roomUUID]: (prev.unreadByRoom[roomUUID] ?? 0) + 1,
			};
			return { unreadByRoom };
		}),
	markRead: (roomUUID, lastReadMessageUUID) => {
		if (!roomUUID) return;
		set((prev) => {
			if (!prev.unreadByRoom[roomUUID]) return prev;
			const unreadByRoom = { ...prev.unreadByRoom };
			delete unreadByRoom[roomUUID];
			return { unreadByRoom };
		});
		// 没有具体消息 uuid 就推不动服务端游标（进入房间那一刻历史还没加载），
		// 等拿到最新消息后由调用方再推一次。
		if (!lastReadMessageUUID) return;
		void markRoomReadRemote(roomUUID, lastReadMessageUUID).catch((error) => {
			console.warn("[Unread] 已读游标上报失败，保留本地乐观结果:", error);
		});
	},
	hydrate: (map) => {
		// 服务端游标同样可能带脏值（负数 / NaN / 字符串数字），
		// 与 localStorage 路径共用 sanitizeUnread，保证两条入口的清洗规则一致。
		const unreadByRoom = sanitizeUnread(map as Record<string, unknown>);
		set({ unreadByRoom });
	},
}));

// 与其它持久化 store 一致：单一的 subscribe 出口，经 debounce 合并突发写入。
const debouncedPersist = debounce((state: UnreadState) => {
	writeUnread(state.unreadByRoom);
}, UNREAD_PERSIST_DEBOUNCE_MS);

useUnreadStore.subscribe((state) => {
	debouncedPersist(state);
});

// 页面隐藏/卸载前冲刷防抖窗口内的最后一次未读快照。
if (typeof window !== "undefined") {
	window.addEventListener("pagehide", () => debouncedPersist.flush());
}

/**
 * 把服务端游标折算成本地未读快照。
 *
 * **三态语义**（R4-1 修正后，与服务端 `unreadCursorItem.UnreadCount` 的
 * `*int64 + omitempty` 一一对应，三处互相引用：服务端 handler 注释、
 * 本函数、`@/api/unread` 的 `UnreadCursor` 类型）：
 *
 *   1. **有值（含 0）= 权威值** → 客户端如实覆盖本地计数。
 *      0 表示「游标之后确实没有未读」，是明确结论，必须清零。
 *   2. **缺省（undefined / 字段不存在）= 未知** → **保留本地值**。
 *      服务端算不出这个数（如计数查询失败）时不下发该字段，此时「不知道」
 *      不等于「没有」；把它当 0 会把本地真实未读静默抹掉（R2-3 在服务端的
 *      修复就是想消除这个行为，客户端必须同步）。
 *   3. **无游标的房间 = 保留本地值** → 那是本机刚收到、还没上报的未读。
 *
 * 为什么不能「有游标就清零」（更早的旧语义，已废弃）：只回游标时客户端无法
 * 知道游标之后还有多少条未读，只能一律清 0，于是每次重连都把**断线期间累积
 * 的真实未读**抹掉——从「只增不减」反向劣化成「只减不增」。
 *
 * 为什么不能把「缺省」当 0（R4-1）：字段缺省在 t43 之后新增了「计数失败」
 * 这一含义。早期它只代表「旧版本后端」，那时退化为清零尚可接受；现在若继续
 * 这样处理，服务端刚修好的「计数失败不清零」会在客户端被原样推翻。
 */
export function unreadMapFromCursors(
	cursors: UnreadCursor[],
	local: Record<string, number> = useUnreadStore.getState().unreadByRoom,
): Record<string, number> {
	const next = { ...local };
	for (const cursor of cursors) {
		if (!cursor?.room_uuid) continue;
		const count = cursor.unread_count;
		// 三态语义（与服务端 unreadCursorItem.UnreadCount 的 *int64 + omitempty
		// 一一对应，另见 @/api/unread 的 UnreadCursor 类型注释）：
		//
		//   ① 有值（含 0）= 权威值 → 如实覆盖本地计数。0 是「游标之后确实
		//      没有未读」的明确结论，必须清零。
		//   ② 缺省（undefined）= 未知 → **保留本地值**。服务端算不出这个数
		//      （如计数查询失败）时不下发该字段；「不知道」不等于「没有」，
		//      当 0 清零会把本地真实未读静默抹掉。
		//   ③ 无游标的房间 → 保留本地值（本机刚收到、还没上报的未读）。
		//
		// 为什么不能把「缺省」当 0（R4-1）：字段缺省在 t43 之后新增了「计数
		// 查询失败」这一含义。早期它只代表「旧版本后端」，那时退化为清零尚
		// 可接受；现在继续这样处理，会把服务端刚修好的「计数失败不清零」在
		// 客户端原样推翻。
		//
		// 实现上刻意用「只有命中才写 next」的写法（不写 else 分支、也不写
		// 冗余 continue）：biome 的 noUselessContinue 会删除循环体末尾的
		// continue，连同注释一起，所以显式 continue 在这里无法存活。
		if (typeof count === "number" && Number.isFinite(count)) {
			next[cursor.room_uuid] = Math.max(0, Math.floor(count));
		}
	}
	return next;
}

/**
 * 拉服务端游标并覆盖本地未读（应用启动 / 重连时调用）。
 *
 * 失败静默：未登录或网络抖动时保留本地值，等下一次连接成功再对齐；
 * 未读对齐是自愈路径，不该弹 toast 打断用户。
 */
export async function syncUnreadCursors(): Promise<void> {
	try {
		const cursors = await listUnreadCursors();
		useUnreadStore.getState().hydrate(unreadMapFromCursors(cursors));
	} catch (error) {
		console.warn("[Unread] 未读游标同步失败，保留本地值:", error);
	}
}

/**
 * 未读模块门面。
 *
 * 与 `useXxxStore` 双形态并存：组件内用 `useUnreadStore(selector)` 订阅，
 * 非组件代码（socket 事件处理器、其它 store）用门面读取，避免直接摸 hook。
 */
export const unreadStore = {
	unreadByRoom: (): Record<string, number> =>
		useUnreadStore.getState().unreadByRoom,
	increment: (roomUUID: string): void => {
		useUnreadStore.getState().increment(roomUUID);
	},
	markRead: (roomUUID: string, lastReadMessageUUID?: string): void => {
		useUnreadStore.getState().markRead(roomUUID, lastReadMessageUUID);
	},
	hydrate: (map: Record<string, number>): void => {
		useUnreadStore.getState().hydrate(map);
	},
	syncUnreadCursors,
};

// socket 事件自行驱动（socketStore 只负责连接，不反向调用本 store）：
// WS 不重放断线期间的事件，每次（重）连接成功都要用服务端游标纠正本地漂移。
// 用 typeof 守卫：socketStore 的测试替身只实现被测分支，缺 onConnected 时
// 不应让 unreadStore 在模块加载阶段直接崩掉。
if (typeof socketStore.onConnected === "function") {
	socketStore.onConnected(() => {
		void syncUnreadCursors();
	});
}
