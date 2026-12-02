import apiClient from "./apiClient";

/**
 * `/api/v1/room/messages/unread` 的单项响应。
 *
 * 服务端下发跨端未读计算所需的字段（room_uuid / last_read_message_uuid /
 * last_read_at / unread_count），不暴露 user_uuid、id 等内部标识。
 *
 * `unread_count` 是服务端算好的**真实未读数**（游标之后、非本人发送、未删除）。
 * 它是修复「跨端未读只减不增」的关键：只有游标没有计数时，客户端只能「有游标
 * 就清零」，会把断线期间累积的真实未读一并抹掉。
 *
 * ## `unread_count` 的三态语义（R4-1，与以下三处互为引用）
 *
 * 对应服务端 `handler.unreadCursorItem.UnreadCount *int64` + `omitempty`，
 * 以及客户端 `stores/unreadStore.ts` 的 `unreadMapFromCursors`：
 *
 *   1. **有值（含 0）= 权威值** → 客户端如实覆盖本地计数。
 *      `0` 表示「游标之后确实没有未读」，是明确结论，必须清零。
 *   2. **缺省（undefined / 字段不存在）= 未知** → 客户端**保留本地值**。
 *      服务端算不出这个数时（如计数查询失败）不会下发该字段；此时「不知道」
 *      不等于「没有」。把它当 0 会把本地真实未读静默抹掉——这正是 R2-3 在
 *      服务端修掉、而 R4-1 发现客户端还没跟上的那半个缺陷。
 *   3. **无游标的房间 = 保留本地值** → 那是本机刚收到、还没上报的未读。
 *
 * 为什么类型上必须是 `?`（可选）而不是 `number`：`number` 无法表达「未知」，
 * 缺省与 0 会被压成同一个值，三态退化成两态。
 */
export interface UnreadCursor {
	room_uuid: string;
	last_read_message_uuid: string;
	last_read_at: string;
	/** 三态语义见上方类型注释：有值=权威（含 0）/ 缺省=未知（保留本地值）。 */
	unread_count?: number;
}

/**
 * 推进「用户 × 房间」的已读游标（跨端未读同步）。
 *
 * 未读不是强一致数据：调用方**先乐观更新本地**再调本接口，失败只记日志、
 * 不回滚、也不打扰用户。这里用 `silentError` 而不是 `skipErrorToast`——
 * 这条路径没有任何用户可见文案，拦截器和下游 toast helper 都必须闭嘴。
 */
export async function markRoomReadRemote(
	room_uuid: string,
	message_uuid: string,
): Promise<void> {
	await apiClient.post<null>({
		url: "/api/v1/room/messages/mark-read",
		data: { room_uuid, message_uuid },
		silentError: true,
	});
}

/**
 * 拉取当前用户在各房间的已读游标，供启动 / 重连时纠正本地未读漂移。
 *
 * 失败不弹提示：未登录或网络抖动时保留本地值，等下一次连接成功再对齐。
 */
export async function listUnreadCursors(): Promise<UnreadCursor[]> {
	const data = await apiClient.post<{ items: UnreadCursor[] }>({
		url: "/api/v1/room/messages/unread",
		data: {},
		skipErrorToast: true,
	});
	return data?.items ?? [];
}
