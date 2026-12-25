import type { PrivateMessageDTO } from "@gospeak/api-client/conversation";
import { chatCache, type CachedMessage } from "@/utils/idb-cache";

/**
 * 实时私聊消息的 IndexedDB 缓存写入（与列表刷新同理按时间窗合并）：
 * 原先只有 selectConversation 拉历史时才写消息缓存，实时收到的消息只进内存，
 * 冷启动首屏会缺最近几条。按 500ms 窗口批量 append，窗口内同一会话只开一次事务。
 *
 * 中立模块：不认识 store；调用方在切换/关闭会话前主动 flush。
 */
const PRIVATE_CACHE_FLUSH_DELAY_MS = 500;
let privateCacheFlushTimer: ReturnType<typeof setTimeout> | null = null;
let privateCacheWriteQueue: Record<string, CachedMessage[]> = {};

function toCachedPrivateMessage(
	convID: string,
	dto: PrivateMessageDTO,
): CachedMessage | null {
	if (!dto.uuid || !dto.created_at) return null;
	const ts = new Date(dto.created_at).getTime();
	return {
		id: dto.uuid,
		conversation_id: convID,
		content: dto.content ?? "",
		sender_identity: dto.author_id ?? "",
		sender_display: dto.author_name ?? "",
		sender_role: "",
		timestamp: Number.isFinite(ts) ? ts : Date.now(),
		reply_to: dto.reply_to || "",
		target_identity: dto.target_identity || "",
	};
}

export function flushPrivateMessageCache() {
	if (privateCacheFlushTimer !== null) {
		clearTimeout(privateCacheFlushTimer);
		privateCacheFlushTimer = null;
	}
	for (const [convID, msgs] of Object.entries(privateCacheWriteQueue)) {
		if (msgs.length === 0) continue;
		void chatCache.appendMessages(convID, msgs).catch((error: unknown) => {
			console.warn("[directMessage] append cached private messages failed", {
				convID,
				error,
			});
		});
	}
	privateCacheWriteQueue = {};
}

export function queuePrivateMessageCache(
	convID: string,
	dto: PrivateMessageDTO,
) {
	const cached = toCachedPrivateMessage(convID, dto);
	if (!cached) return;
	const list = privateCacheWriteQueue[convID] ?? [];
	list.push(cached);
	privateCacheWriteQueue[convID] = list;
	if (privateCacheFlushTimer !== null) return;
	privateCacheFlushTimer = setTimeout(
		flushPrivateMessageCache,
		PRIVATE_CACHE_FLUSH_DELAY_MS,
	);
}
