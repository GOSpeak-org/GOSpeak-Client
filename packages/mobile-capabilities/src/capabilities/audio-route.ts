import { getPlugin, listenPlugin } from "../bridge";

/**
 * 音频路由（扬声器 / 听筒，移动端另有蓝牙与有线耳机）。
 *
 * 应用只控制「外放 ↔ 听筒」这件系统不会自动切换的事：有线耳机与蓝牙由
 * 系统在通话模式下自动路由，Android 侧因此只回报这两个 kind——旧实现靠
 * `startBluetoothSco()` 抢路由，既缺 `BLUETOOTH` 权限必然失败，又依赖
 * API 31/35 已废弃且返回值不可靠的接口。iOS 侧 `AVAudioSession` 能可靠
 * 上报蓝牙/有线，故保留四个 kind。无原生能力时降级为扬声器/听筒两项，
 * 调用方可无脑调用。
 *
 * `routeChange` 由原生侧的系统通知驱动（Android `ACTION_COMMUNICATION_DEVICE_CHANGED`
 * + `ACTION_HEADSET_PLUG`，iOS `AVAudioSession.routeChangeNotification`）：
 * 插拔耳机、蓝牙上下线时 UI 才跟得上真实路由。
 */

export type AudioRouteKind = "speaker" | "earpiece" | "bluetooth" | "headset";

const ROUTE_KINDS: readonly AudioRouteKind[] = [
	"speaker",
	"earpiece",
	"bluetooth",
	"headset",
];

export interface AudioRouteOption {
	kind: AudioRouteKind;
	label: string;
}

interface AudioRoutePlugin {
	list(): Promise<{ routes: { kind: string; label: string }[] }>;
	current(): Promise<{ kind: string }>;
	set(options: { kind: string }): Promise<void>;
}

export interface AudioRoute {
	list(): Promise<AudioRouteOption[]>;
	current(): AudioRouteKind;
	set(kind: AudioRouteKind): Promise<void>;
	refresh(): Promise<void>;
	/** 订阅系统级路由变化；返回退订函数。 */
	onRouteChange(handler: (kind: AudioRouteKind) => void): () => void;
}

export function isAudioRouteKind(value: unknown): value is AudioRouteKind {
	return (
		typeof value === "string" &&
		(ROUTE_KINDS as readonly string[]).includes(value)
	);
}

const FALLBACK_ROUTES: AudioRouteOption[] = [
	{ kind: "speaker", label: "扬声器" },
	{ kind: "earpiece", label: "听筒" },
];

export function createAudioRoute(): AudioRoute {
	let current: AudioRouteKind = "speaker";
	const handlers = new Set<(kind: AudioRouteKind) => void>();
	let listening = false;

	const ensureListener = async () => {
		if (listening || !__GOSPEAK_MOBILE__) return;
		listening = true;
		try {
			await listenPlugin<{ kind?: string }>(
				"AudioSession",
				"routeChange",
				(payload) => {
					const kind = payload?.kind;
					if (!isAudioRouteKind(kind)) return;
					current = kind;
					for (const handler of handlers) handler(kind);
				},
			);
		} catch (error) {
			listening = false;
			console.warn(
				"[gospeak/mobile] AudioSession.routeChange listener failed",
				error,
			);
		}
	};

	return {
		async list() {
			if (!__GOSPEAK_MOBILE__) return FALLBACK_ROUTES;
			try {
				const plugin = await getPlugin<AudioRoutePlugin>("AudioSession");
				const result = await plugin.list();
				const routes = result.routes
					.filter((r) => isAudioRouteKind(r.kind))
					.map((r) => ({ kind: r.kind as AudioRouteKind, label: r.label }));
				return routes.length > 0 ? routes : FALLBACK_ROUTES;
			} catch (error) {
				console.warn("[gospeak/mobile] AudioSession.list failed", error);
				return FALLBACK_ROUTES;
			}
		},
		current() {
			return current;
		},
		async set(kind) {
			if (!isAudioRouteKind(kind)) return;
			if (!__GOSPEAK_MOBILE__) return;
			try {
				const plugin = await getPlugin<AudioRoutePlugin>("AudioSession");
				await plugin.set({ kind });
				const now = await plugin.current();
				current = isAudioRouteKind(now?.kind) ? now.kind : kind;
			} catch (error) {
				console.warn("[gospeak/mobile] AudioSession.set failed", error);
			}
		},
		async refresh() {
			if (!__GOSPEAK_MOBILE__) return;
			try {
				const plugin = await getPlugin<AudioRoutePlugin>("AudioSession");
				const now = await plugin.current();
				const kind = now?.kind;
				if (isAudioRouteKind(kind)) current = kind;
			} catch (error) {
				console.warn("[gospeak/mobile] AudioSession.current failed", error);
			}
		},
		onRouteChange(handler) {
			handlers.add(handler);
			void ensureListener();
			return () => {
				handlers.delete(handler);
			};
		},
	};
}
