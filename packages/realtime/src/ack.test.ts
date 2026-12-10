import { describe, expect, it } from "vitest";
import { ACK_ERROR_IN } from "@gospeak/protocol/generated/envelope";
import { ackErrorIn, ackFrameFailure, isAckFailure } from "./ack";

describe("ACK 失败判别（生成物驱动）", () => {
	it("成功 ACK 无错误：data 通道的成功载荷不算失败", () => {
		expect(
			isAckFailure("room:join", { room: "lobby", identity: "alice" }),
		).toBe(false);
		expect(
			isAckFailure("room:join:sfu", {
				ok: true,
				room: "lobby",
				identity: "alice",
				members: [],
			}),
		).toBe(false);
		expect(isAckFailure("room:leave", "lobby")).toBe(false);
	});

	it("失败 ACK（data 通道）被判为失败，并收窄成生成物 RoomAckError", () => {
		const data:
			| { room: string; identity: string }
			| { error: string; muted?: boolean } = {
			error: "user is muted",
			muted: true,
		};

		expect(isAckFailure("room:join", data)).toBe(true);
		if (isAckFailure("room:join", data)) {
			expect(data.error).toBe("user is muted");
			expect(data.muted).toBe(true);
		}
	});

	it("room:join:sfu / room:leave 上的 data 通道失败同样生效", () => {
		expect(
			isAckFailure("room:join:sfu", { error: "text room has no media" }),
		).toBe(true);
		expect(isAckFailure("room:leave", { error: "not in room" })).toBe(true);
	});

	it("空 error 不算失败（与改造前 if (data.error) 语义一致）", () => {
		expect(isAckFailure("room:join", { error: "" })).toBe(false);
	});

	it("帧级失败载荷：error 通道的 {code, message} 由 ackFrameFailure 取出", () => {
		expect(
			ackFrameFailure({
				id: "1",
				event: "message:send",
				error: { code: 1001, message: "bad content" },
			}),
		).toEqual({ code: 1001, message: "bad content" });
		expect(
			ackFrameFailure({ id: "2", event: "message:send", data: undefined }),
		).toBeUndefined();
		expect(
			ackFrameFailure({ id: "3", event: "room:join", data: { room: "lobby" } }),
		).toBeUndefined();
	});

	it("ackErrorIn 与生成物 ACK_ERROR_IN 一致（单一事实源）", () => {
		expect(ackErrorIn("room:join")).toBe(ACK_ERROR_IN["room:join"]);
		expect(ackErrorIn("message:send")).toBe("error");
		expect(ackErrorIn("private:send")).toBe("error");
		expect(ackErrorIn("room:leave")).toBe("data");
	});
});
