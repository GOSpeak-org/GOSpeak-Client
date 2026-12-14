import type { DomainMember } from "@gospeak/api-client/domain";
import type { MemberInfo } from "@gospeak/realtime/types";
import { t } from "@gospeak/i18n";

export interface RosterMember {
	identity: string;
	user_uuid: string;
	name: string;
	display_name: string;
	avatar: string;
	online: boolean;
	is_me: boolean;
	is_mic_muted: boolean;
	is_muted: boolean;
}

export interface MemberRoster {
	online: RosterMember[];
	offline: RosterMember[];
	total: number;
	loading: boolean;
}

export interface RosterInput {
	/** 域成员全量名单；无域（平台房）时为空，退回当前房间在线名单 */
	domainMembers: DomainMember[] | undefined;
	/** 当前房间信令在线成员 */
	liveMembers: MemberInfo[];
	/** 本域全部房间的在线身份（含其他房间） */
	onlineIdentities: string[];
	myName: string | undefined;
	/** 本地当前用户资料：头像/昵称以登录态为权威，避免域成员接口缺字段导致占位头像 */
	myUser: { avatar?: string; display_name?: string } | null | undefined;
	/** socket 已连接：连接即视为在线，当前用户不应显示「离线」 */
	connected: boolean;
}

const putMeFirst = (list: RosterMember[]): RosterMember[] =>
	list.sort((a, b) => (a.is_me === b.is_me ? 0 : a.is_me ? -1 : 1));

/** 合并域成员名单与信令在线状态，按在线/离线分组 */
export function buildMemberRoster({
	domainMembers,
	liveMembers,
	onlineIdentities,
	myName,
	myUser,
	connected,
}: RosterInput): MemberRoster {
	const liveByIdentity = new Map(liveMembers.map((m) => [m.identity, m]));
	// 回查 user_uuid 用 O(1) 索引；重名时保留名单里靠前的那条，与 Array.find 同语义。
	const domainByName = new Map<string, DomainMember>();
	for (const dm of domainMembers ?? []) {
		if (!domainByName.has(dm.name)) domainByName.set(dm.name, dm);
	}
	const onlineSet = new Set(onlineIdentities);
	for (const m of liveMembers) onlineSet.add(m.identity);

	const seen = new Set<string>();
	const online: RosterMember[] = [];
	const offline: RosterMember[] = [];

	const push = (member: RosterMember) => {
		if (!member.identity || seen.has(member.identity)) return;
		seen.add(member.identity);
		(member.online ? online : offline).push(member);
	};

	for (const dm of domainMembers ?? []) {
		if (!dm.name) continue;
		const live = liveByIdentity.get(dm.name);
		const isMe = dm.name === myName;
		push({
			identity: dm.name,
			user_uuid: dm.user_uuid || "",
			name: dm.name,
			display_name: isMe
				? myUser?.display_name || dm.nickname || dm.display_name || dm.name
				: dm.nickname || dm.display_name || dm.name,
			avatar: isMe
				? myUser?.avatar || live?.avatar || dm.avatar || ""
				: live?.avatar || dm.avatar || "",
			online: onlineSet.has(dm.name) || (isMe && connected),
			is_me: isMe,
			is_mic_muted: !!live?.is_mic_muted,
			is_muted: !!live?.is_muted,
		});
	}

	for (const m of liveMembers) {
		const isMe = m.identity === myName;
		push({
			identity: m.identity,
			user_uuid: domainByName.get(m.identity)?.user_uuid || "",
			name: m.name,
			display_name: isMe
				? myUser?.display_name || m.display_name || m.name || m.identity
				: m.display_name || m.name || m.identity,
			avatar: isMe ? myUser?.avatar || m.avatar || "" : (m.avatar ?? ""),
			online: true,
			is_me: isMe,
			is_mic_muted: !!m.is_mic_muted,
			is_muted: !!m.is_muted,
		});
	}

	return {
		online: putMeFirst(online),
		offline: putMeFirst(offline),
		total: online.length + offline.length,
		loading: false,
	};
}
export type RosterRow =
	| { kind: "group"; title: string; count: number }
	| { kind: "hint"; text: string }
	| { kind: "member"; member: RosterMember };

/** 把在线/离线分组摊平成单一虚拟列表的行模型；两个成员侧栏共用。 */
export function buildRosterRows(
	online: RosterMember[],
	offline: RosterMember[],
): RosterRow[] {
	const rows: RosterRow[] = [
		{ kind: "group", title: t("在线"), count: online.length },
	];
	if (online.length === 0) rows.push({ kind: "hint", text: t("暂无在线成员") });
	for (const member of online) rows.push({ kind: "member", member });
	if (offline.length > 0) {
		rows.push({ kind: "group", title: t("离线"), count: offline.length });
		for (const member of offline) rows.push({ kind: "member", member });
	}
	return rows;
}
