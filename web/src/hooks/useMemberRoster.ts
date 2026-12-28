import { useEffect, useMemo } from "react";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { useSocketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import { buildMemberRoster, type MemberRoster } from "./memberRoster";

export { buildRosterRows } from "./memberRoster";
export type { MemberRoster, RosterMember, RosterRow } from "./memberRoster";

function useCurrentRoomInfo() {
	const rooms = useSocketStore((s) => s.rooms);
	const currentRoom = useSocketStore((s) => s.currentRoom);
	const domainUUID = useDomainStore((s) => s.currentDomainUUID);

	return useMemo(() => {
		const current = rooms.find(
			(r) =>
				(r.domain_uuid || "") === (domainUUID || "") && r.name === currentRoom,
		);
		const liveMembers = current?.members ?? [];
		const onlineIdentities = domainUUID
			? rooms
					.filter((r) => r.domain_uuid === domainUUID)
					.flatMap((r) => r.members.map((m) => m.identity))
			: liveMembers.map((m) => m.identity);
		return { liveMembers, onlineIdentities };
	}, [rooms, currentRoom, domainUUID]);
}

/** 成员列表数据源：域成员全量 + 本域在线状态，无域时退回当前房间在线成员 */
export function useMemberRoster(): MemberRoster {
	const lastDomainUUID = useDomainStore((s) => s.currentDomainUUID);
	const myDomainUUIDs = useDomainStore((s) => s.myDomainUUIDs);
	// 新设备/新浏览器直接打开 /chat（或任何无域上下文页面）时，localStorage 里没有
	// 「上次访问的域」，只看 currentDomainUUID 会让成员列表恒空。此时退回已加入域的
	// 第一个：成员列表是域级数据（域成员 + 在线状态），不依赖用户当前停在哪个域。
	const domainUUID = lastDomainUUID ?? myDomainUUIDs[0] ?? null;
	const domainMembers = useDomainStore((s) =>
		domainUUID ? s.memberCache[domainUUID] : undefined,
	);
	const memberLoading = useDomainStore((s) =>
		domainUUID ? !!s.memberLoading[domainUUID] : false,
	);
	const memberError = useDomainStore((s) =>
		domainUUID ? s.memberErrors[domainUUID] : null,
	);
	const myUser = useUserStore((s) => s.user);
	const myName = myUser?.name;
	const connected = useSocketStore((s) => s.connected);
	const { liveMembers, onlineIdentities } = useCurrentRoomInfo();

	// 移动端不挂载桌面侧栏（sidebar 的 loadMyDomains 不跑），冷启动进 /chat 时
	// 需要自己拉一次「我的域」，回退到第一个域才有依据。只在挂载时补一次，失败不重试。
	useEffect(() => {
		if (useDomainStore.getState().currentDomainUUID) return;
		if (useDomainStore.getState().myDomainUUIDs.length > 0) return;
		if (useDomainStore.getState().loading) return;
		void domainStore.ensureMyDomainsLoaded().catch(() => {});
	}, []);

	useEffect(() => {
		if (!domainUUID) return;
		const state = useDomainStore.getState();
		// 快照回填的成员列表（memberStale）仍要补一次网络刷新
		if (
			state.memberCache[domainUUID] !== undefined &&
			!state.memberStale[domainUUID]
		) {
			return;
		}
		if (state.memberLoading[domainUUID] || state.memberErrors[domainUUID]) {
			return;
		}
		void domainStore.loadMembers(domainUUID).catch(() => {});
	}, [domainUUID]);

	const roster = useMemo(
		() =>
			buildMemberRoster({
				domainMembers,
				liveMembers,
				onlineIdentities,
				myName,
				myUser: myUser ?? undefined,
				connected,
			}),
		[domainMembers, liveMembers, onlineIdentities, myName, myUser, connected],
	);

	return {
		...roster,
		loading:
			memberLoading ||
			(!!domainUUID &&
				domainMembers === undefined &&
				!memberError &&
				liveMembers.length === 0),
	};
}
