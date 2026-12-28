/**
 * 冷启动快照：把上次看到的「我的域 / 当前域 / 房间 / 成员」同步存进 localStorage，
 * store 模块求值时同步回填，首帧直接渲染上次的内容；网络请求仍在后台刷新并覆盖。
 *
 * 只缓存当前域一份，按用户隔离；登录态清理（clearSessionCache / 退出登录 / 切换服务器）
 * 时一并删除，避免换号或换服务器后串数据。
 */
import type {
	Domain,
	DomainDetail,
	DomainMember,
} from "@gospeak/api-client/domain";
import { COLD_START_SNAPSHOT_KEY } from "@gospeak/api-client/sessionCache";
import type { RoomListLayoutPayload } from "@gospeak/protocol/generated/payloads";
import type { RoomInfo } from "@gospeak/realtime/types";

export interface ColdStartActiveDomain {
	uuid: string;
	domain?: Domain;
	rooms?: RoomInfo[];
	roomLayout?: RoomListLayoutPayload;
	members?: DomainMember[];
}

export interface ColdStartSnapshot {
	version: 1;
	userUUID: string;
	myDomains: DomainDetail[];
	activeDomain?: ColdStartActiveDomain;
}

const VERSION = 1 as const;
const WRITE_DELAY_MS = 250;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readStored(): string | null {
	try {
		return typeof localStorage === "undefined"
			? null
			: localStorage.getItem(COLD_START_SNAPSHOT_KEY);
	} catch {
		return null;
	}
}

function parseSnapshot(raw: string | null): ColdStartSnapshot | null {
	if (!raw) return null;
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	if (
		!isRecord(data) ||
		data.version !== VERSION ||
		typeof data.userUUID !== "string" ||
		!Array.isArray(data.myDomains) ||
		!data.myDomains.every(
			(d) =>
				isRecord(d) && typeof d.uuid === "string" && typeof d.name === "string",
		)
	) {
		return null;
	}
	const active = data.activeDomain;
	if (active !== undefined) {
		if (!isRecord(active) || typeof active.uuid !== "string") return null;
		if (
			active.domain !== undefined &&
			(!isRecord(active.domain) || typeof active.domain.uuid !== "string")
		) {
			return null;
		}
		if (active.rooms !== undefined && !Array.isArray(active.rooms)) return null;
		if (active.members !== undefined && !Array.isArray(active.members))
			return null;
		if (active.roomLayout !== undefined && !isRecord(active.roomLayout)) {
			return null;
		}
	}
	return data as unknown as ColdStartSnapshot;
}

let snapshot: ColdStartSnapshot | null = parseSnapshot(readStored());
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleWrite(): void {
	if (writeTimer !== null) return;
	writeTimer = setTimeout(() => {
		writeTimer = null;
		flushColdStartSnapshot();
	}, WRITE_DELAY_MS);
}

/** 把内存快照立刻写盘（pagehide / 退出前兜底；正常路径由 250ms 合批写入）。 */
export function flushColdStartSnapshot(): void {
	if (writeTimer !== null) {
		clearTimeout(writeTimer);
		writeTimer = null;
	}
	if (snapshot === null || typeof localStorage === "undefined") return;
	try {
		localStorage.setItem(COLD_START_SNAPSHOT_KEY, JSON.stringify(snapshot));
	} catch {
		// 隐私模式 / 配额不足：只丢本地预热，不影响内存态
	}
}

/** 丢弃快照与待写入（退出登录 / 会话失效 / 切换服务器）。 */
export function forgetColdStartSnapshot(): void {
	if (writeTimer !== null) {
		clearTimeout(writeTimer);
		writeTimer = null;
	}
	snapshot = null;
	try {
		localStorage.removeItem(COLD_START_SNAPSHOT_KEY);
	} catch {
		// localStorage 不可用时没有可清理的持久化数据
	}
}

/** 供 store 初始化读取；只返回属于当前用户的快照。 */
export function readColdStartSnapshot(
	userUUID: string | undefined,
): ColdStartSnapshot | null {
	if (!userUUID || !snapshot || snapshot.userUUID !== userUUID) return null;
	return snapshot;
}

function ensureSnapshot(userUUID: string): ColdStartSnapshot {
	if (snapshot && snapshot.userUUID === userUUID) return snapshot;
	snapshot = { version: VERSION, userUUID, myDomains: [] };
	return snapshot;
}

export function rememberMyDomains(
	userUUID: string | undefined,
	myDomains: DomainDetail[],
): void {
	if (!userUUID) return;
	const target = ensureSnapshot(userUUID);
	if (target.myDomains === myDomains) return;
	target.myDomains = myDomains;
	scheduleWrite();
}

/**
 * 更新当前域的缓存片段；只覆盖传入的字段，切换 uuid 时丢弃旧域字段。
 * members 用「有没有传入」区分「没加载过」和「加载到空列表」。
 */
export function rememberActiveDomain(
	userUUID: string | undefined,
	patch: ColdStartActiveDomain,
): void {
	if (!userUUID) return;
	const target = ensureSnapshot(userUUID);
	const prev = target.activeDomain;
	const next: ColdStartActiveDomain =
		prev && prev.uuid === patch.uuid ? { ...prev } : { uuid: patch.uuid };
	let changed = !prev || prev.uuid !== patch.uuid;
	if (patch.domain !== undefined && patch.domain !== next.domain) {
		next.domain = patch.domain;
		changed = true;
	}
	if (patch.rooms !== undefined && patch.rooms !== next.rooms) {
		next.rooms = patch.rooms;
		changed = true;
	}
	if (patch.roomLayout !== undefined && patch.roomLayout !== next.roomLayout) {
		next.roomLayout = patch.roomLayout;
		changed = true;
	}
	if (patch.members !== undefined && patch.members !== next.members) {
		next.members = patch.members;
		changed = true;
	}
	if (!changed) return;
	target.activeDomain = next;
	scheduleWrite();
}

export function clearCachedActiveDomain(userUUID: string | undefined): void {
	if (!userUUID || !snapshot || snapshot.userUUID !== userUUID) return;
	if (!snapshot.activeDomain) return;
	delete snapshot.activeDomain;
	scheduleWrite();
}

if (typeof window !== "undefined") {
	window.addEventListener("pagehide", flushColdStartSnapshot);
}
