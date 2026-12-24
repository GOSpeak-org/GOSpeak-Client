import { listMessages, listMessagesSince } from "@gospeak/api-client/message";
import { unreadStore } from "@/stores/unreadStore";
import type { MessageDTO } from "@/types/message";
import { mergeMessages } from "@/utils/chat-merge";
import { isRoomPasswordError, localizedApiMessage } from "@gospeak/api-client";
import { getState, isStale, useTextRoomStore } from "./textRoomState";
import { sendMachine } from "./textRoomSend";

// ------------------------------------------------------------------
// 历史加载
// ------------------------------------------------------------------

/**
 * 本地消息里「服务端已确认」的最后一条的时间戳。
 *
 * 乐观消息（pending / failed）的 uuid 是客户端 nonce、created_at 是本地时钟，
 * 拿它当游标会漏掉断线期间服务端真实落库的消息，所以必须跳过。
 */
export function lastConfirmedMessage(
	messages: MessageDTO[],
): MessageDTO | null {
	let last: MessageDTO | null = null;
	for (const m of messages) {
		if (m._status) continue;
		if (!m.created_at) continue;
		if (last === null || m.created_at > last.created_at) last = m;
	}
	return last;
}

export async function loadInitial() {
	const room = getState().textRoom;
	if (!room) return;
	// 进 await 前记下房间与 generation：切房会同时改 textRoom 并 bumpGeneration，
	// 两者任一变化都说明这次响应已经过期，不能写进新房间。
	const generation = sendMachine.generation();
	useTextRoomStore.setState({ loading: true });
	try {
		const result = await listMessages(
			room,
			undefined,
			100,
			getState().textRoomPassword ?? undefined,
		);
		if (isStale(room, generation)) return;
		useTextRoomStore.setState({
			messages: mergeMessages([], result.items),
			hasMore: result.has_more,
			nextBefore: result.has_more ? result.next_before : null,
			textRoomError: "",
			textRoomNeedsPassword: false,
		});
		// 历史加载出来才知道「已读到哪条」：进房那一刻只清了本地未读、还没拿到消息 uuid，
		// 推不动服务端游标，必须在这里补推一次（跨端未读同步）。
		const newest = lastConfirmedMessage(result.items);
		if (newest) unreadStore.markRead(room, newest.uuid);
	} catch (error) {
		// catch 分支同样要判：旧房间的失败不能写进新房间的 textRoomError，
		// 否则用户切到一个正常房间却看到上一间的报错。
		if (isStale(room, generation)) return;
		// 失败必须让用户看见：原先只有 finally，密码错/网络错都退化成"空房间"
		useTextRoomStore.setState({
			messages: [],
			hasMore: false,
			nextBefore: null,
			textRoomError: localizedApiMessage(error, "消息加载失败，请稍后重试"),
			textRoomNeedsPassword: isRoomPasswordError(error),
		});
	} finally {
		// loading 只在仍是同一房间时复位，避免旧请求提前收掉新房间的 loading。
		if (!isStale(room, generation)) {
			useTextRoomStore.setState({ loading: false });
		}
	}
}

export async function loadMore() {
	const state = getState();
	const room = state.textRoom;
	if (!room || !state.hasMore || state.loading) return;
	// 同 loadInitial：翻页期间切房，迟到的更早消息不能拼进新房间的列表。
	const generation = sendMachine.generation();
	useTextRoomStore.setState({ loading: true });
	try {
		const result = await listMessages(
			room,
			state.nextBefore ?? undefined,
			100,
			state.textRoomPassword ?? undefined,
		);
		if (isStale(room, generation)) return;
		useTextRoomStore.setState((prev) => {
			const merged = mergeMessages(prev.messages, result.items);
			// Buffer cap: if length > 1000 and hasMore, drop oldest 200 to stay at ~800
			const capped =
				merged.length > 1000 && result.has_more ? merged.slice(200) : merged;
			// 历史消息被截断时同步淘汰越界消息的反应，避免 reactions 键无界累积。
			let reactions = prev.reactions;
			if (capped !== merged) {
				const liveUUIDs = new Set(capped.map((m) => m.uuid));
				reactions = {};
				for (const [uuid, value] of Object.entries(prev.reactions)) {
					if (liveUUIDs.has(uuid)) reactions[uuid] = value;
				}
			}
			return {
				messages: capped,
				reactions,
				hasMore: result.has_more,
				nextBefore: result.has_more ? result.next_before : null,
				textRoomError: "",
			};
		});
	} catch (error) {
		if (isStale(room, generation)) return;
		useTextRoomStore.setState({
			textRoomError: localizedApiMessage(error, "加载更早的消息失败"),
			textRoomNeedsPassword: isRoomPasswordError(error),
		});
	} finally {
		if (!isStale(room, generation)) {
			useTextRoomStore.setState({ loading: false });
		}
	}
}

// ------------------------------------------------------------------
// 断线补拉（时间游标增量）
// ------------------------------------------------------------------

/** 服务端「参数非法」业务码（internal/pkg/errors.go 的 INVALID_PARAMS = 2001）。 */
const INVALID_PARAMS_CODE = 2001;

/**
 * 判断错误是否为服务端 INVALID_PARAMS。
 *
 * 补拉路径上它几乎只有一个来源：服务端拒绝了**未来的 since**（本地时钟快于
 * 服务端时，`created_at > since` 永远拉不到东西，服务端会直接判参数错误）。
 */
function isInvalidParamsError(error: unknown): boolean {
	const code = (error as { response?: { data?: { code?: unknown } } })?.response
		?.data?.code;
	return code === INVALID_PARAMS_CODE;
}

/** 时钟漂移时把 since 退化到「本地时间 - 5 分钟」，避开服务端的未来时间判定。 */
const REPLAY_CLOCK_SKEW_FALLBACK_MS = 5 * 60 * 1000;

/**
 * 断线重连后补齐消息缺口。
 *
 * `since` 用本地最后一条已确认消息的 `created_at`（服务端是**排他**语义，
 * 不会把这条本身重复返回）；结果走 `mergeMessages` 按 **uuid 或 client_nonce**
 * 双键去重合并——断线前已收到、只是 ACK 丢了的消息不会出现两份；本地因发送
 * 失败留下的乐观项（uuid = 本地 nonce）也会被同 client_nonce 的服务端消息替换，
 * 不会出现「乐观项 + 服务端项」并存的重复气泡（R3-3）。
 *
 * 无消息（空房间 / 历史还没加载出来）时直接返回：没有游标就没有增量，
 * 首次加载由 `loadInitial` 负责，不能在这里用空 since 去拉全量。
 *
 * **已知上限（时钟漂移）**：若本地时钟明显快于服务端，`since` 会落在未来，
 * 服务端判 INVALID_PARAMS 导致补拉持续失败。这里做**一次**退化重试：把 since
 * 改成「本地时间 - 5 分钟」，避开未来判定；仍失败则保持现状并 warn。仅重试一次
 * 是刻意的——无限重试会在时钟持续错误时形成请求风暴。若时钟长期不准，补拉会
 * 一直失败直到用户修正系统时间，这是本实现接受的边界。
 */
export async function replaySinceLastMessage() {
	const state = getState();
	const room = state.textRoom;
	if (!room) return;
	const since = lastConfirmedMessage(state.messages)?.created_at;
	if (!since) return;

	// 房间切换 / 重连抖动期间旧响应可能迟到：用房间号 + 状态机代次双重校验，
	// 迟到的增量绝不能串进当前房间列表（Review Focus 1）。
	const generation = sendMachine.generation();
	try {
		const result = await listMessagesSince(
			room,
			since,
			200,
			state.textRoomPassword ?? undefined,
		);
		if (isStale(room, generation)) return;
		if (!result?.items?.length) return;
		useTextRoomStore.setState((prev) => ({
			messages: mergeMessages(prev.messages, result.items),
		}));
	} catch (error) {
		if (!isInvalidParamsError(error)) {
			// 补拉是自愈路径：网络类失败保留现有列表，等下一次重连再试，不打扰用户
			console.warn("[TextRoom] 增量补拉失败，等下次重连重试:", error);
			return;
		}
		// 疑似本地时钟快于服务端（since 落在未来）：退化为「本地时间 - 5 分钟」重试一次。
		const fallbackSince = new Date(
			Date.now() - REPLAY_CLOCK_SKEW_FALLBACK_MS,
		).toISOString();
		console.warn(
			"[TextRoom] 增量补拉被服务端判为非法 since（疑似本地时钟漂移），退化为",
			fallbackSince,
			"重试一次:",
			error,
		);
		try {
			const result = await listMessagesSince(
				room,
				fallbackSince,
				200,
				state.textRoomPassword ?? undefined,
			);
			if (isStale(room, generation)) return;
			if (!result?.items?.length) return;
			useTextRoomStore.setState((prev) => ({
				messages: mergeMessages(prev.messages, result.items),
			}));
		} catch (retryError) {
			console.warn(
				"[TextRoom] 退化 since 重试仍失败，补拉将持续失败直到本地时钟修正:",
				retryError,
			);
		}
	}
}
