import { create } from "zustand";
import {
	type Domain,
	type DomainDetail,
	type DomainMember,
	getDomain,
	domainMembers,
	deleteDomain,
	leaveDomain,
	myDomainPermissions,
	getMyDomainsDetailed,
} from "@gospeak/api-client/domain";
import {
	clearBackgroundFailure,
	reportBackgroundFailure,
} from "@/utils/backgroundFailure";
import { useUserStore } from "@/stores/userStore";
import {
	clearCachedActiveDomain,
	readColdStartSnapshot,
	rememberActiveDomain,
	rememberMyDomains,
} from "./coldStartSnapshot";

interface DomainState {
	myDomainUUIDs: string[];
	/** 与 myDomainUUIDs 同源的详情列表，由 loadMyDomains 一次请求写入。 */
	myDomainDetails: DomainDetail[];
	currentDomainUUID: string | null;
	domainCache: Record<string, Domain | undefined>;
	memberCache: Record<string, DomainMember[] | undefined>;
	/** 成员列表来自冷启动快照、本次会话尚未经网络确认：挂载方仍要补一次刷新。 */
	memberStale: Record<string, boolean | undefined>;
	myRolePermissions: Record<string, string[] | undefined>;
	domainLoading: Record<string, boolean | undefined>;
	memberLoading: Record<string, boolean | undefined>;
	domainErrors: Record<string, string | null | undefined>;
	memberErrors: Record<string, string | null | undefined>;
	/** 我的域内权限加载失败：按钮会静默失效，必须能看见原因。 */
	myPermissionsErrors: Record<string, string | null | undefined>;
	loading: boolean;
}

function errorMessage(error: unknown): string {
	if (error instanceof Error) return error.message;
	return String(error);
}

/**
 * 「上次所在域」只记 UUID（不含任何域数据），用于刷新/重开后首屏直达。
 * 有效性由路由层用 myDomainUUIDs 校验，退出域后会自动失效。
 */
const LAST_DOMAIN_KEY = "gospeak_last_domain";

function readLastDomain(): string | null {
	if (typeof window === "undefined") return null;
	try {
		return window.localStorage.getItem(LAST_DOMAIN_KEY) || null;
	} catch {
		return null;
	}
}

function persistLastDomain(uuid: string | null): void {
	if (typeof window === "undefined") return;
	try {
		if (uuid) window.localStorage.setItem(LAST_DOMAIN_KEY, uuid);
		else window.localStorage.removeItem(LAST_DOMAIN_KEY);
	} catch {
		// 隐私模式 / 存储配额不足时不影响内存状态
	}
}

const removedUUIDs = new Set<string>();
const loadGenerations = new Map<string, number>();
let myDomainsVersion = 0;
let myDomainsPending = 0;
/** 最近一次成功写入域列表的时间与所属用户：供 ensureMyDomainsLoaded 做短窗去重。 */
let myDomainsLoadedAt = 0;
let myDomainsLoadedFor = "";
let myDomainsInflight: Promise<void> | null = null;

const invalidateDomainLoads = (uuid: string) => {
	loadGenerations.set(uuid, (loadGenerations.get(uuid) ?? 0) + 1);
};

const currentGeneration = (uuid: string) => loadGenerations.get(uuid) ?? 0;

/** 冷启动首帧：同步读回上次的「我的域 / 当前域详情 / 当前域成员」，网络刷新随后覆盖。 */
function initialColdStartState() {
	const currentDomainUUID = readLastDomain();
	const snapshot = readColdStartSnapshot(useUserStore.getState().user?.uuid);
	const myDomainDetails = snapshot?.myDomains ?? [];
	const domainCache: Record<string, Domain | undefined> = {};
	for (const detail of myDomainDetails) domainCache[detail.uuid] = detail;
	const memberCache: Record<string, DomainMember[] | undefined> = {};
	const memberStale: Record<string, boolean | undefined> = {};
	const active = snapshot?.activeDomain;
	if (active && active.uuid === currentDomainUUID) {
		if (active.domain) domainCache[active.uuid] = active.domain;
		if (active.members !== undefined) {
			memberCache[active.uuid] = active.members;
			memberStale[active.uuid] = true;
		}
	}
	return {
		myDomainUUIDs: myDomainDetails.map((d) => d.uuid),
		myDomainDetails,
		currentDomainUUID,
		domainCache,
		memberCache,
		memberStale,
	};
}

export const useDomainStore = create<DomainState>(() => ({
	...initialColdStartState(),
	myRolePermissions: {},
	domainLoading: {},
	memberLoading: {},
	domainErrors: {},
	memberErrors: {},
	myPermissionsErrors: {},
	loading: false,
}));

// 冷启动快照写入：域列表 / 当前域详情 / 当前域成员每次落地都同步进快照（写盘合批见快照模块）。
useDomainStore.subscribe((state, prev) => {
	const userUUID = useUserStore.getState().user?.uuid;
	if (!userUUID) return;
	if (state.myDomainDetails !== prev.myDomainDetails) {
		rememberMyDomains(userUUID, state.myDomainDetails);
	}
	if (state.currentDomainUUID !== prev.currentDomainUUID) {
		const uuid = state.currentDomainUUID;
		if (!uuid) clearCachedActiveDomain(userUUID);
		else {
			rememberActiveDomain(userUUID, {
				uuid,
				domain: state.domainCache[uuid],
				members: state.memberCache[uuid],
			});
		}
	}
	const uuid = state.currentDomainUUID;
	if (!uuid) return;
	if (state.domainCache[uuid] !== prev.domainCache[uuid]) {
		rememberActiveDomain(userUUID, { uuid, domain: state.domainCache[uuid] });
	}
	if (
		state.memberCache[uuid] !== prev.memberCache[uuid] &&
		state.memberCache[uuid] !== undefined
	) {
		rememberActiveDomain(userUUID, { uuid, members: state.memberCache[uuid] });
	}
});

/** 是否已经为当前用户拿到过一次域列表快照（含内存数据），用于区分首次加载与后台刷新。 */
const hasMyDomainsSnapshot = () =>
	useDomainStore.getState().myDomainDetails.length > 0 ||
	(myDomainsLoadedAt > 0 &&
		myDomainsLoadedFor === (useUserStore.getState().user?.uuid ?? ""));

const loadMyDomains = async () => {
	const version = ++myDomainsVersion;
	myDomainsPending += 1;
	// 只有没有任何快照的首次加载才显示占位；写操作后的强制刷新在后台进行，不打断已渲染内容。
	if (!hasMyDomainsSnapshot()) useDomainStore.setState({ loading: true });
	try {
		const details = await getMyDomainsDetailed();
		const uuids = details.map((d) => d.uuid);
		if (version === myDomainsVersion) {
			myDomainsLoadedAt = Date.now();
			myDomainsLoadedFor = useUserStore.getState().user?.uuid ?? "";
			clearBackgroundFailure("my-domains");
			// 内容未变化时保留原数组引用：避免下游以数组为依赖的 effect 因引用变化重复触发
			useDomainStore.setState((prev) => ({
				myDomainUUIDs:
					prev.myDomainUUIDs.length === uuids.length &&
					prev.myDomainUUIDs.every((u, i) => u === uuids[i])
						? prev.myDomainUUIDs
						: uuids,
				myDomainDetails: details,
				// 域详情与「我的域」同源：列表刷新后同步覆盖详情缓存，首屏无需再等 getDomain
				domainCache: {
					...prev.domainCache,
					...Object.fromEntries(details.map((d) => [d.uuid, d])),
				},
			}));
		}
	} catch (error) {
		console.error("loadMyDomains failed:", error);
		reportBackgroundFailure(
			"my-domains",
			error,
			"我的域列表加载失败，请检查网络后刷新",
		);
		throw error;
	} finally {
		myDomainsPending -= 1;
		if (myDomainsPending === 0) {
			useDomainStore.setState({ loading: false });
		}
	}
};

/**
 * 挂载类调用点的入口：同一时刻只保留一个在途请求（多个组件挂载共享同一个 Promise），
 * 当前用户成功加载过一次后直接复用结果，切路由/重新挂载不再触发重复请求。
 * 写操作（建域/加域/退域）后仍应调用 loadMyDomains() 强制刷新。
 */
const ensureMyDomainsLoaded = (): Promise<void> => {
	if (myDomainsInflight) return myDomainsInflight;
	const currentUser = useUserStore.getState().user?.uuid ?? "";
	const loaded = myDomainsLoadedAt > 0 && myDomainsLoadedFor === currentUser;
	if (loaded) return Promise.resolve();
	const request = loadMyDomains().finally(() => {
		if (myDomainsInflight === request) myDomainsInflight = null;
	});
	myDomainsInflight = request;
	return request;
};

const ensureDomainLoaded = async (uuid: string) => {
	const state = useDomainStore.getState();
	if (state.domainCache[uuid]) return state.domainCache[uuid];
	if (removedUUIDs.has(uuid)) return state.domainCache[uuid];

	const generation = currentGeneration(uuid);
	useDomainStore.setState((prev) => ({
		domainLoading: { ...prev.domainLoading, [uuid]: true },
		domainErrors: { ...prev.domainErrors, [uuid]: null },
	}));
	try {
		const domain = await getDomain(uuid);
		if (currentGeneration(uuid) === generation) {
			clearBackgroundFailure(`domain:${uuid}`);
			useDomainStore.setState((prev) => ({
				domainCache: { ...prev.domainCache, [uuid]: domain },
				domainErrors: { ...prev.domainErrors, [uuid]: null },
				domainLoading: { ...prev.domainLoading, [uuid]: false },
			}));
		}
		return domain;
	} catch (error) {
		if (currentGeneration(uuid) === generation) {
			useDomainStore.setState((prev) => ({
				domainErrors: { ...prev.domainErrors, [uuid]: errorMessage(error) },
				domainLoading: { ...prev.domainLoading, [uuid]: false },
			}));
			reportBackgroundFailure(
				`domain:${uuid}`,
				error,
				"域信息加载失败，请检查网络后重试",
			);
		}
		throw error;
	}
};

const setCurrentDomain = (uuid: string | null) => {
	persistLastDomain(uuid);
	useDomainStore.setState({ currentDomainUUID: uuid });
	if (uuid) {
		// 失败已由 ensureDomainLoaded 写入 domainErrors 并上报，这里只防未处理拒绝。
		void ensureDomainLoaded(uuid).catch(() => {});
	}
};

const loadMembers = async (domainUUID: string) => {
	if (removedUUIDs.has(domainUUID)) {
		return useDomainStore.getState().memberCache[domainUUID];
	}
	const generation = currentGeneration(domainUUID);
	useDomainStore.setState((prev) => ({
		memberLoading: { ...prev.memberLoading, [domainUUID]: true },
		memberErrors: { ...prev.memberErrors, [domainUUID]: null },
	}));
	try {
		const members = await domainMembers(domainUUID);
		if (currentGeneration(domainUUID) === generation) {
			clearBackgroundFailure(`members:${domainUUID}`);
			useDomainStore.setState((prev) => ({
				memberCache: { ...prev.memberCache, [domainUUID]: members },
				memberErrors: { ...prev.memberErrors, [domainUUID]: null },
				memberLoading: { ...prev.memberLoading, [domainUUID]: false },
				memberStale: { ...prev.memberStale, [domainUUID]: false },
			}));
		}
		return members;
	} catch (error) {
		if (currentGeneration(domainUUID) === generation) {
			useDomainStore.setState((prev) => ({
				memberErrors: {
					...prev.memberErrors,
					[domainUUID]: errorMessage(error),
				},
				memberLoading: { ...prev.memberLoading, [domainUUID]: false },
			}));
			reportBackgroundFailure(
				`members:${domainUUID}`,
				error,
				"成员列表加载失败，请检查网络后刷新",
			);
		}
		throw error;
	}
};

/**
 * 乐观更新专用：直接替换某个域的成员列表，不触碰 loading / error 标记。
 * 用于「移出成员 / 改成员角色」这类可本地预测的操作；失败时把原数组写回即可。
 */
const setMemberCache = (
	domainUUID: string,
	members: DomainMember[] | undefined,
) => {
	useDomainStore.setState((prev) => ({
		memberCache: { ...prev.memberCache, [domainUUID]: members },
	}));
};

const loadMyPermissions = async (domainUUID: string): Promise<string[]> => {
	try {
		const data = await myDomainPermissions(domainUUID);
		clearBackgroundFailure(`permissions:${domainUUID}`);
		useDomainStore.setState((prev) => ({
			myRolePermissions: {
				...prev.myRolePermissions,
				[domainUUID]: data.permissions,
			},
			myPermissionsErrors: {
				...prev.myPermissionsErrors,
				[domainUUID]: null,
			},
		}));
		return data.permissions;
	} catch (error) {
		const message = reportBackgroundFailure(
			`permissions:${domainUUID}`,
			error,
			"域内权限加载失败，管理操作可能暂不可用",
		);
		useDomainStore.setState((prev) => ({
			myPermissionsErrors: {
				...prev.myPermissionsErrors,
				[domainUUID]: message,
			},
		}));
		throw error;
	}
};

const addDomain = (domain: Domain) => {
	invalidateDomainLoads(domain.uuid);
	myDomainsVersion += 1;
	removedUUIDs.delete(domain.uuid);
	useDomainStore.setState((prev) => ({
		domainCache: { ...prev.domainCache, [domain.uuid]: domain },
		domainErrors: { ...prev.domainErrors, [domain.uuid]: null },
		domainLoading: { ...prev.domainLoading, [domain.uuid]: false },
		myDomainUUIDs: prev.myDomainUUIDs.includes(domain.uuid)
			? prev.myDomainUUIDs
			: [...prev.myDomainUUIDs, domain.uuid],
		myDomainDetails: prev.myDomainDetails.some((d) => d.uuid === domain.uuid)
			? prev.myDomainDetails
			: [
					...prev.myDomainDetails,
					{ ...domain, member_count: 0, room_count: 0 },
				],
	}));
};

const updateCachedDomain = (domain: Domain) => {
	if (
		removedUUIDs.has(domain.uuid) ||
		!useDomainStore.getState().domainCache[domain.uuid]
	) {
		return;
	}
	invalidateDomainLoads(domain.uuid);
	useDomainStore.setState((prev) => ({
		domainCache: { ...prev.domainCache, [domain.uuid]: domain },
		domainErrors: { ...prev.domainErrors, [domain.uuid]: null },
		domainLoading: { ...prev.domainLoading, [domain.uuid]: false },
		myDomainDetails: prev.myDomainDetails.map((d) =>
			d.uuid === domain.uuid ? { ...d, ...domain } : d,
		),
	}));
};

const removeDomain = (uuid: string) => {
	invalidateDomainLoads(uuid);
	myDomainsVersion += 1;
	removedUUIDs.add(uuid);
	useDomainStore.setState((prev) => ({
		myDomainUUIDs: prev.myDomainUUIDs.filter((u) => u !== uuid),
		myDomainDetails: prev.myDomainDetails.filter((d) => d.uuid !== uuid),
		domainCache: { ...prev.domainCache, [uuid]: undefined },
		memberCache: { ...prev.memberCache, [uuid]: undefined },
		memberStale: { ...prev.memberStale, [uuid]: undefined },
		myRolePermissions: { ...prev.myRolePermissions, [uuid]: undefined },
		domainLoading: { ...prev.domainLoading, [uuid]: undefined },
		memberLoading: { ...prev.memberLoading, [uuid]: undefined },
		domainErrors: { ...prev.domainErrors, [uuid]: undefined },
		memberErrors: { ...prev.memberErrors, [uuid]: undefined },
		myPermissionsErrors: { ...prev.myPermissionsErrors, [uuid]: undefined },
		currentDomainUUID:
			prev.currentDomainUUID === uuid ? null : prev.currentDomainUUID,
	}));
	persistLastDomain(useDomainStore.getState().currentDomainUUID);
};

const leaveAndClear = async (uuid: string) => {
	await leaveDomain(uuid);
	removeDomain(uuid);
};

const deleteAndClear = async (uuid: string) => {
	await deleteDomain(uuid);
	removeDomain(uuid);
};

/**
 * 测试隔离用：重置单例到初始状态并返回门面。
 * 生产代码直接使用 default 导出的 domainStore 单例。
 */
export function createDomainStore() {
	persistLastDomain(null);
	useDomainStore.setState({
		myDomainDetails: [],
		myDomainUUIDs: [],
		currentDomainUUID: null,
		domainCache: {},
		memberCache: {},
		memberStale: {},
		myRolePermissions: {},
		domainLoading: {},
		memberLoading: {},
		domainErrors: {},
		memberErrors: {},
		myPermissionsErrors: {},
		loading: false,
	});
	removedUUIDs.clear();
	loadGenerations.clear();
	myDomainsVersion = 0;
	myDomainsPending = 0;
	myDomainsLoadedAt = 0;
	myDomainsLoadedFor = "";
	myDomainsInflight = null;
	return domainStore;
}

export const domainStore = {
	/** 快照读取（每次访问返回当前 state）；组件内请用 useDomainStore 选择器 */
	get state() {
		return useDomainStore.getState();
	},
	loadMyDomains,
	ensureMyDomainsLoaded,
	ensureDomainLoaded,
	setCurrentDomain,
	activateDomain: (uuid: string) => {
		setCurrentDomain(uuid);
		// 两个 loader 内部已写 error state 并上报，catch 只防未处理拒绝。
		void loadMembers(uuid).catch(() => {});
		void loadMyPermissions(uuid).catch(() => {});
		// 访客能力必须在"进入域"这一层拉取：原先放在 domain 页组件里，
		// 而移动端布局不渲染该页 children，导致移动端访客永远拿不到禁说/禁聊配置。
	},
	loadMembers,
	setMemberCache,
	loadMyPermissions,
	addDomain,
	updateCachedDomain,
	removeDomain,
	leaveAndClear,
	deleteAndClear,
};

/** 当前域 uuid：域状态由本 store 独占，传输与命令层只读这一个口。 */
export function currentDomainUUID(): string | null {
	return useDomainStore.getState().currentDomainUUID ?? null;
}

export default domainStore;
