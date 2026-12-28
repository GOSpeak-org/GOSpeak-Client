import { describe, expect, it, vi } from "vitest";
import type { DomainMember } from "@gospeak/api-client/domain";
import type { MemberInfo } from "@gospeak/realtime/types";
import { buildMemberRoster, type RosterInput } from "./memberRoster";

const domainMember = (name: string, extra: Partial<DomainMember> = {}) =>
	({
		id: 1,
		domain_uuid: "d1",
		user_uuid: `uuid-${name}`,
		role_name: "member",
		joined_at: "",
		name,
		display_name: name.toUpperCase(),
		...extra,
	}) as DomainMember;

const liveMember = (
	identity: string,
	extra: Partial<MemberInfo> = {},
): MemberInfo =>
	({
		id: identity,
		identity,
		name: identity,
		display_name: identity.toUpperCase(),
		avatar: `avatar-${identity}`,
		is_muted: false,
		is_mic_muted: false,
		joined_at: 0,
		...extra,
	}) as MemberInfo;

const input = (extra: Partial<RosterInput> = {}): RosterInput => ({
	domainMembers: [],
	liveMembers: [],
	onlineIdentities: [],
	myName: undefined,
	myUser: undefined,
	connected: false,
	...extra,
});

describe("buildMemberRoster", () => {
	it("域成员全量展示，在线状态取自本域所有房间", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: [
					domainMember("alice"),
					domainMember("bob"),
					domainMember("carol"),
				],
				liveMembers: [liveMember("alice", { is_mic_muted: true })],
				onlineIdentities: ["alice", "bob"],
				myName: "carol",
			}),
		);

		expect(roster.online.map((m) => m.identity)).toEqual(["alice", "bob"]);
		expect(roster.offline.map((m) => m.identity)).toEqual(["carol"]);
		expect(roster.total).toBe(3);
		expect(roster.online[0]).toMatchObject({
			online: true,
			is_mic_muted: true,
			avatar: "avatar-alice",
		});
		expect(roster.offline[0]).toMatchObject({
			online: false,
			is_me: true,
			is_mic_muted: false,
			avatar: "",
		});
	});

	it("展示名统一取全局昵称，不再读取域昵称", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: [domainMember("alice", { display_name: "爱丽丝" })],
				myName: "me",
			}),
		);

		expect(roster.offline[0].display_name).toBe("爱丽丝");
	});

	it("全局昵称为空时回退用户名", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: [domainMember("alice", { display_name: "" })],
				myName: "me",
			}),
		);

		expect(roster.offline[0].display_name).toBe("alice");
	});

	it("无域时退回当前房间在线成员", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: undefined,
				liveMembers: [liveMember("bob"), liveMember("me")],
				onlineIdentities: ["bob", "me"],
				myName: "me",
			}),
		);

		expect(roster.offline).toEqual([]);
		expect(roster.online.map((m) => m.identity)).toEqual(["me", "bob"]);
	});

	it("在线但不在成员名单中的信令成员补进在线组", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: [domainMember("alice")],
				liveMembers: [liveMember("guest")],
				onlineIdentities: ["guest"],
				myName: "alice",
			}),
		);

		expect(roster.online.map((m) => m.identity)).toEqual(["guest"]);
		expect(roster.offline.map((m) => m.identity)).toEqual(["alice"]);
	});

	it("同一身份不重复出现", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: [domainMember("alice")],
				liveMembers: [liveMember("alice")],
				onlineIdentities: ["alice"],
				myName: "alice",
			}),
		);

		expect(roster.total).toBe(1);
	});

	it("自己使用本地登录态的头像与昵称，而非可能缺字段的域成员接口", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: [
					domainMember("admin", {
						display_name: "管理员(域)",
						avatar: "",
					}),
					domainMember("test"),
				],
				myName: "admin",
				myUser: { avatar: "/uploads/avatar.png", display_name: "管理员(本地)" },
			}),
		);

		const me = [...roster.online, ...roster.offline].find((m) => m.is_me);
		expect(me?.avatar).toBe("/uploads/avatar.png");
		expect(me?.display_name).toBe("管理员(本地)");
	});

	it("在线成员回查域成员走 O(1) 索引，不对全量名单逐条 find", () => {
		const domainMembers = Array.from({ length: 40 }, (_, i) =>
			domainMember(`u${i}`),
		);
		const liveMembers = Array.from({ length: 40 }, (_, i) =>
			liveMember(`u${i}`),
		);
		const findSpy = vi.spyOn(domainMembers, "find");

		const roster = buildMemberRoster(
			input({ domainMembers, liveMembers, myName: "u0" }),
		);

		expect(roster.total).toBe(40);
		expect(
			roster.online.every((m) => m.user_uuid === `uuid-${m.identity}`),
		).toBe(true);
		expect(findSpy).not.toHaveBeenCalled();
	});

	it("socket 已连接时自己视为在线，即使不在任何房间", () => {
		const roster = buildMemberRoster(
			input({
				domainMembers: [domainMember("admin"), domainMember("test")],
				myName: "admin",
				connected: true,
			}),
		);

		expect(roster.online.map((m) => m.identity)).toEqual(["admin"]);
		expect(roster.offline.map((m) => m.identity)).toEqual(["test"]);
		expect(roster.online[0].is_me).toBe(true);
	});
});
