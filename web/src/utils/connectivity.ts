/**
 * 连通性判定。
 *
 * `navigator.onLine` 只反映网卡状态：WiFi 连上但没外网、蜂窝弱网时它恒为
 * true。媒体重连策略据此判定「在线」，就会一路 1s→2s→4s 烧完 15s 预算再快速
 * 失败，而真正该做的是降到 1s 慢速等待。
 *
 * 这里把网卡状态和信令层的真实健康度合成一条真相。探测函数由 socket 层注入，
 * 避免 utils 反向依赖 store 造成模块环。
 */

let transportProbe: (() => boolean) | null = null;

/** 由 socket 层注入「信令是否真的通」；传 null 撤销。 */
export function setTransportProbe(probe: (() => boolean) | null): void {
	transportProbe = probe;
}

/** 现在是否可以认为「网络可用」。 */
export function isOnline(): boolean {
	if (typeof navigator === "undefined") return true;
	if (!navigator.onLine) return false;
	return transportProbe?.() ?? true;
}
