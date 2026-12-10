import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());

vi.mock("./apiClient", () => ({
	default: { post },
}));

import { listUnreadCursors, markRoomReadRemote } from "./unread";

beforeEach(() => {
	post.mockReset();
});

describe("unread API", () => {
	it("markRoomReadRemote 走 mark-read 且全程静默", async () => {
		post.mockResolvedValue(null);

		await markRoomReadRemote("room-1", "m1");

		expect(post).toHaveBeenCalledWith({
			url: "/api/v1/room/messages/mark-read",
			data: { room_uuid: "room-1", message_uuid: "m1" },
			// 未读同步没有用户可见文案：拦截器与下游 helper 都必须闭嘴
			silentError: true,
		});
	});

	it("listUnreadCursors 走 unread 并返回 items", async () => {
		const items = [
			{
				room_uuid: "room-1",
				last_read_message_uuid: "m1",
				last_read_at: "2026-12-01T00:00:00Z",
			},
		];
		post.mockResolvedValue({ items });

		await expect(listUnreadCursors()).resolves.toEqual(items);

		expect(post).toHaveBeenCalledWith({
			url: "/api/v1/room/messages/unread",
			data: {},
			skipErrorToast: true,
		});
	});

	it("listUnreadCursors 在 payload 缺失时退化为空数组", async () => {
		post.mockResolvedValue(undefined);
		await expect(listUnreadCursors()).resolves.toEqual([]);
	});
});
