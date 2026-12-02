import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());

vi.mock("./apiClient", () => ({
	default: { post },
}));

import { listMessagesSince } from "./message";

beforeEach(() => {
	post.mockReset();
});

describe("listMessagesSince", () => {
	it("走 POST /api/v1/room/messages/since 且跳过统一错误提示", async () => {
		const payload = { items: [], has_more: false, next_before: "" };
		post.mockResolvedValue(payload);

		await expect(
			listMessagesSince("room-1", "2026-12-01T00:00:00Z"),
		).resolves.toEqual(payload);

		expect(post).toHaveBeenCalledWith({
			url: "/api/v1/room/messages/since",
			// since 是排他游标，密码要带上（私密房间服务端 requireRoomAccess 会校验）
			data: {
				room_uuid: "room-1",
				since: "2026-12-01T00:00:00Z",
				limit: 100,
				password: undefined,
			},
			// 补拉是自愈路径：失败不该弹 toast 打断用户
			skipErrorToast: true,
		});
	});

	it("透传 limit 与 password", async () => {
		post.mockResolvedValue({ items: [], has_more: false, next_before: "" });

		await listMessagesSince("room-2", "2026-12-01T00:00:00Z", 200, "secret");

		expect(post).toHaveBeenCalledWith(
			expect.objectContaining({
				data: {
					room_uuid: "room-2",
					since: "2026-12-01T00:00:00Z",
					limit: 200,
					password: "secret",
				},
			}),
		);
	});

	it("响应缺失时抛错，不把空结果当成「没有增量」", async () => {
		for (const missing of [null, undefined]) {
			post.mockResolvedValue(missing);
			await expect(
				listMessagesSince("room-1", "2026-12-01T00:00:00Z"),
			).rejects.toThrow();
		}
	});
});
