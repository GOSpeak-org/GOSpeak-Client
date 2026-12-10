import type { MessageDTO } from "@gospeak/protocol/generated/payloads";
import apiClient from "./apiClient";

/** 房间消息分页结果（`/room/messages/*` 的 data 形状）。 */
export type MessageListResult = {
	items: MessageDTO[];
	has_more: boolean;
	next_before: string;
};

export async function listMessages(
	room_uuid: string,
	before?: string,
	limit = 100,
	password?: string,
): Promise<MessageListResult> {
	const data = await apiClient.post<MessageListResult>({
		url: "/api/v1/room/messages/list",
		// 平台级私密房间在服务端 requireRoomAccess 里校验密码，
		// 不带 password 会被 403 拒绝（域内房间走成员校验，不看这个字段）。
		data: { room_uuid, before, limit, password: password || undefined },
		skipErrorToast: true,
	});

	if (!data) throw new Error("messages missing");
	return data;
}

/**
 * 按时间游标拉取房间消息增量（断线重连补齐缺口）。
 *
 * `since` 是**排他**语义（服务端 `created_at > since`），与 `before` 分页不是
 * 同一回事：分页往回翻历史，增量往前追缺口。失败静默——补拉是自愈路径，
 * 不该因为一次网络抖动弹 toast 打断用户。
 */
export async function listMessagesSince(
	room_uuid: string,
	since: string,
	limit = 100,
	password?: string,
): Promise<MessageListResult> {
	const data = await apiClient.post<MessageListResult>({
		url: "/api/v1/room/messages/since",
		data: { room_uuid, since, limit, password: password || undefined },
		skipErrorToast: true,
	});

	if (!data) throw new Error("messages missing");
	return data;
}

export async function searchMessages(
	room_uuid: string,
	query: string,
	password?: string,
): Promise<MessageDTO[]> {
	const data = await apiClient.post<{ items: MessageDTO[] }>({
		url: "/api/v1/room/messages/search",
		data: { room_uuid, query, password: password || undefined },
		skipErrorToast: true,
	});
	return data?.items ?? [];
}

export async function reactMessage(
	room_uuid: string,
	message_uuid: string,
	emoji: string,
): Promise<MessageDTO> {
	const data = await apiClient.post<MessageDTO>({
		url: "/api/v1/room/messages/react",
		data: { room_uuid, message_uuid, emoji },
	});

	if (!data) throw new Error("react failed");
	return data;
}
