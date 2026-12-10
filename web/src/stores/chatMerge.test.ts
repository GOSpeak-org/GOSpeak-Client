import { describe, expect, it, vi } from "vitest";

// Mock modules with side effects to avoid indexedDB / socket issues in test
vi.mock("@/stores/socketStore", () => ({
	socketStore: {
		getSocket: () => null,
		currentDomainUUID: () => "fallback-domain",
	},
	setPrivateNewHandler: vi.fn(),
	setMessageCreatedHandler: vi.fn(),
}));
vi.mock("@gospeak/api-client/message", () => ({
	listMessages: vi.fn(),
}));

import {
	mergeMessages,
	mergePrivateMessages,
	remapConversationList,
	remapPrivateMessages,
	remapRecordKey,
} from "@/utils/chat-merge";

vi.mock("idb-keyval", () => ({
	get: vi.fn(async () => undefined),
	set: vi.fn(async () => {}),
	del: vi.fn(async () => {}),
}));

describe("mergeMessages", () => {
	it("dedupes by uuid and sorts by created_at", () => {
		const a = {
			uuid: "1",
			created_at: "2026-01-01T00:00:01Z",
			content: "a",
		} as any;
		const b = {
			uuid: "2",
			created_at: "2026-01-01T00:00:02Z",
			content: "b",
		} as any;
		const b2 = {
			uuid: "2",
			created_at: "2026-01-01T00:00:02Z",
			content: "b-edit",
		} as any;
		const out = mergeMessages([a, b], [b2]);
		expect(out.map((m) => m.uuid)).toEqual(["1", "2"]);
		expect(out[1].content).toBe("b-edit");
	});

	it("本地 2 条 + 补拉 1 条同 client_nonce 不同 uuid → 合并后 2 条且保留服务端 uuid", () => {
		// 评审 R3-3 的原始场景：ACK 丢失后补拉，用户自己那条消息曾显示两份。
		// 与既有 1v1 用例的区别是这里**还有一条无关消息**——它必须存活，
		// 防止去重逻辑「误伤」同 nonce 之外的消息（过度删除）。
		const optimistic = {
			uuid: "local-nonce-1",
			room_uuid: "r1",
			author_id: "u1",
			author_uuid: "u1",
			author_name: "",
			author_avatar: "",
			content: "hello",
			deleted: false,
			created_at: "2026-12-01T00:00:01Z",
			client_nonce: "nonce-1",
			_status: "failed",
		} as any;
		const unrelated = {
			uuid: "other-2",
			room_uuid: "r1",
			author_id: "u2",
			author_uuid: "u2",
			author_name: "",
			author_avatar: "",
			content: "other",
			deleted: false,
			created_at: "2026-12-01T00:00:02Z",
			client_nonce: "nonce-2",
		} as any;
		const fromServer = {
			...optimistic,
			uuid: "server-uuid-1",
			_status: undefined,
			created_at: "2026-12-01T00:00:03Z",
		};

		const out = mergeMessages([optimistic, unrelated], [fromServer]);

		expect(out).toHaveLength(2);
		expect(out.map((m) => m.uuid)).toEqual(["other-2", "server-uuid-1"]);
		// 乐观项必须被替换掉，而不是与服务端项并存
		expect(out.some((m) => m.uuid === "local-nonce-1")).toBe(false);
	});

	// ─── R3-3：client_nonce 双键去重 ───

	it("同 client_nonce 的服务端消息替换本地乐观项，而非并存", () => {
		const optimistic = {
			uuid: "local-nonce-1",
			room_uuid: "r1",
			author_id: "u1",
			author_uuid: "u1",
			author_name: "",
			author_avatar: "",
			content: "hello",
			deleted: false,
			created_at: "2026-12-01T00:00:01Z",
			client_nonce: "nonce-1",
			_status: "failed",
		} as any;
		const serverMsg = {
			...optimistic,
			uuid: "server-uuid-1",
			_status: undefined,
			created_at: "2026-12-01T00:00:02Z",
		};

		const out = mergeMessages([optimistic], [serverMsg]);

		expect(out).toHaveLength(1);
		expect(out[0].uuid).toBe("server-uuid-1");
	});

	it("本地 failed 乐观项 + 补拉返回同 nonce 的服务端消息 → 最终只有 1 条", () => {
		const failed = {
			uuid: "nonce-abc",
			room_uuid: "r1",
			author_id: "u1",
			author_uuid: "u1",
			author_name: "",
			author_avatar: "",
			content: "retry me",
			deleted: false,
			created_at: "2026-12-01T00:00:01Z",
			client_nonce: "nonce-abc",
			_status: "failed",
		} as any;
		const fromServer = {
			...failed,
			uuid: "real-uuid-abc",
			_status: undefined,
		};

		const out = mergeMessages([failed], [fromServer]);

		expect(out).toHaveLength(1);
		expect(out[0].uuid).toBe("real-uuid-abc");
		expect(out[0]._status).toBeUndefined();
	});

	it("nonce 不同的两条消息正常并存", () => {
		const a = {
			uuid: "a",
			room_uuid: "r1",
			author_id: "u1",
			author_uuid: "u1",
			author_name: "",
			author_avatar: "",
			content: "a",
			deleted: false,
			created_at: "2026-12-01T00:00:01Z",
			client_nonce: "nonce-a",
		} as any;
		const b = {
			uuid: "b",
			room_uuid: "r1",
			author_id: "u1",
			author_uuid: "u1",
			author_name: "",
			author_avatar: "",
			content: "b",
			deleted: false,
			created_at: "2026-12-01T00:00:02Z",
			client_nonce: "nonce-b",
		} as any;

		const out = mergeMessages([a], [b]);

		expect(out).toHaveLength(2);
	});
});

describe("mergePrivateMessages", () => {
	it("replaces pending message by client_nonce", () => {
		const pending = {
			uuid: "nonce-1",
			client_nonce: "nonce-1",
			conversation_id: "pm_alice",
			content: "hello",
			created_at: "2026-01-01T00:00:01Z",
		} as any;
		const server = {
			uuid: "msg-1",
			client_nonce: "nonce-1",
			conversation_id: "conv-1",
			content: "hello",
			created_at: "2026-01-01T00:00:01Z",
		} as any;
		const out = mergePrivateMessages([pending], [server]);
		expect(out).toHaveLength(1);
		expect(out[0].uuid).toBe("msg-1");
		expect(out[0].conversation_id).toBe("conv-1");
	});
});

describe("remapPrivateConversationKeys", () => {
	it("moves simple records to the real conversation id", () => {
		expect(remapRecordKey({ pm_alice: true }, "pm_alice", "conv-1")).toEqual({
			"conv-1": true,
		});
	});

	it("moves private messages and rewrites conversation_id", () => {
		const messages = {
			pm_alice: [
				{
					uuid: "msg-1",
					conversation_id: "pm_alice",
					created_at: "2026-01-01T00:00:01Z",
				} as any,
			],
		};
		const out = remapPrivateMessages(messages, "pm_alice", "conv-1");
		expect(out.pm_alice).toBeUndefined();
		expect(out["conv-1"][0].conversation_id).toBe("conv-1");
	});

	it("replaces a temporary conversation in the list", () => {
		const temp = {
			conversation_id: "pm_alice",
			other_identity: "alice",
			last_content: "",
			last_message_at: 0,
		} as any;
		const real = {
			conversation_id: "conv-1",
			other_identity: "alice",
			last_content: "server message",
			last_message_at: 123,
		} as any;
		const out = remapConversationList([temp, real], "pm_alice", "conv-1");
		expect(out).toHaveLength(1);
		expect(out[0].conversation_id).toBe("conv-1");
		expect(out[0].last_content).toBe("server message");
	});
});
