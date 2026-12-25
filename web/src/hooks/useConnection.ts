/**
 * components 访问信令连接生命周期的唯一门面。
 *
 * 分层：pages → layouts → components + stores/hooks/socket/access。
 * components/ 不直接依赖 @/socket/lifecycle：连接命令经本模块转出，
 * 事件订阅用 React hook 封装，订阅随组件挂载建立、卸载释放。
 */
import type { RoomPresenceEvent } from "@gospeak/realtime/types";
import { useEffect, useEffectEvent } from "react";
import {
	connect,
	connectWithLock,
	onPresence,
	onRoomKicked,
	onVoiceSessionRebuild,
} from "@/socket/lifecycle";

/** 建立信令连接（幂等；已连接 / 连接中 / 未登录时为空操作）。 */
export { connect };

/** 连接到指定信令 URL（单标签页所有权 + 服务端事件绑定），供语音加入流程调用。 */
export { connectWithLock };

/**
 * presence 订阅。Effect Event 始终调用最新回调；订阅只在挂载时建立一次，
 * 卸载时释放，不随回调身份变化反复重订阅。
 */
export function usePresence(handler: (event: RoomPresenceEvent) => void): void {
	const onPresenceEvent = useEffectEvent(handler);
	useEffect(() => {
		return onPresence(onPresenceEvent);
	}, []);
}

/**
 * 被移出房间的订阅。传 null 表示当前环境不订阅（如非移动端），
 * 启用状态变化时才重建订阅；回调始终调用最新闭包。
 */
export function useRoomKicked(handler: (() => void) | null): void {
	const onKicked = useEffectEvent(() => handler?.());
	const enabled = handler !== null;
	useEffect(() => {
		if (!enabled) return;
		return onRoomKicked(onKicked);
	}, [enabled]);
}

/** SFU provider 切换时原地重建语音会话的订阅（挂载期间常驻）。 */
export function useVoiceSessionRebuild(handler: () => void): void {
	const onRebuild = useEffectEvent(handler);
	useEffect(() => {
		return onVoiceSessionRebuild(onRebuild);
	}, []);
}
