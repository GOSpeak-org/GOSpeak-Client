import type {
	RemoteAudioTrackLike,
	RemoteTrackInfo,
	SFUClient,
} from "@gospeak/sfu-client/types";
import { supportsAudioOutputSwitch } from "./engine";

/**
 * 远端音频播放层。
 *
 * 只做三件事：把远端 track 挂到 provider 的音频图上、把「全局音量 × 成员音量
 * × 两级静音」折算成一个 0–1 增益、把输出设备切换交给 provider。
 *
 * 音频图由注入的 AudioContext（见 `./engine`）持有，这里不直接操作媒体元素：
 * webAudioMix 下已附着元素是静音的，对它 `setSinkId` 切的是一个不出声的
 * 元素，等于没切。
 *
 * 本模块不依赖信令层（`socketStore`）：活跃说话者与本地发言状态由会话编排层
 * 通过 {@link AudioHandlerDeps} 注入，避免
 * `socketStore → socketEvents → handler_audio → socketStore` 的模块环。
 */

export type MemberAudioState = {
	outputVolume: number;
	isMute: boolean;
};

/** 会话编排层注入的宿主回调。 */
export type AudioHandlerDeps = {
	/** provider 上报的房间级活跃说话者 */
	onActiveSpeakers(identities: string[]): void;
	/** 本地麦克风的发言状态（用于信令广播） */
	onLocalSpeaking(speaking: boolean): void;
	/**
	 * 成员音量/静音的事实源（宿主 store 里持久化的那条）。
	 * 远端 track 订阅时读取一次初始化增益，之后由宿主调 setVolumeByIdentity / setMutedByIdentity 驱动。
	 */
	getMemberAudioState(identity: string): MemberAudioState | undefined;
	/** 用户可见提示（输出设备 / 麦克风切换失败）。 */
	notify(message: string): void;
};

const tracks = new Map<string, RemoteAudioTrackLike>();
const mutedIdentities = new Set<string>();
const serverMutedIdentities = new Set<string>();
const volumes = new Map<string, number>();

function clampVolume(volume: number): number {
	if (!Number.isFinite(volume)) return 1;
	return Math.max(0, Math.min(1, volume));
}

// 全局输出：masterVolume 0-1，masterMuted true=静音所有远端音频。
// 与 per-member volume/mute 叠乘：最终 = masterMuted ? 0 : masterVolume * memberVolume。
let masterVolume = 1;
let masterMuted = false;

function effectiveVolume(identity: string): number {
	if (
		masterMuted ||
		mutedIdentities.has(identity) ||
		serverMutedIdentities.has(identity)
	) {
		return 0;
	}
	return clampVolume(masterVolume * (volumes.get(identity) ?? 1));
}

/** 成员音量/静音的单一事实源由宿主 store 提供（见 AudioHandlerDeps.getMemberAudioState）。 */
function applyResolvedMemberState(identity: string) {
	const state = boundDeps?.getMemberAudioState(identity);
	if (!state) return;
	volumes.set(identity, clampVolume(state.outputVolume / 100));
	if (state.isMute) {
		mutedIdentities.add(identity);
	} else {
		mutedIdentities.delete(identity);
	}
}

function onTrackSubscribed({ identity, track }: RemoteTrackInfo) {
	if (tracks.get(identity) === track) return;
	// 重订阅/重连会为同一 identity 产出新 RemoteAudioTrack；必须先摘旧轨，
	// 否则旧 <audio> 元素与 WebAudio 节点残留，造成重复发声与 DOM/节点泄漏。
	const previous = tracks.get(identity);
	if (previous) detachTrack(previous);
	tracks.set(identity, track);
	applyResolvedMemberState(identity);

	const element = track.attach();
	// 首选 provider 的 WebAudio 图：LiveKit 在音频图路径上会把元素静音
	// （`element.muted = true`）并改由图输出，元素不必进文档。只有回落到
	// 媒体元素播放时才必须挂进 DOM——游离的 <audio> 在 iOS Safari 上不发声，
	// 而那是 provider 建不出音频图时的唯一出口。
	if (!element.muted) {
		element.autoplay = true;
		element.style.display = "none";
		document.body.appendChild(element);
	}
	track.setVolume(effectiveVolume(identity));
}

/** 摘除轨道，并清掉媒体元素回落路径挂进文档的节点。 */
function detachTrack(track: RemoteAudioTrackLike) {
	for (const element of track.detach()) {
		element.parentNode?.removeChild(element);
	}
}

function onTrackUnsubscribed(identity: string) {
	const track = tracks.get(identity);
	tracks.delete(identity);
	// 服务器静音是事件驱动状态：轨道移除后残留会导致 Set 无限增长，
	// 且成员重连后 join ack 会重新同步该状态。
	serverMutedIdentities.delete(identity);
	if (track) detachTrack(track);
}

let boundClient: SFUClient | null = null;
/** 本次会话注入的宿主回调；cleanup 时清空，避免跨会话串味。 */
let boundDeps: AudioHandlerDeps | null = null;

let preferredSinkId = "";
// 当前 provider 会话已经切到的输出设备；null 表示还停在系统默认。
// 用来区分「用户主动选回默认」与「会话刚建好、本来就该是默认」。
let appliedSinkId: string | null = null;
// 一次设备切换失败只提示一次，避免设备列表抖动时刷屏
let sinkFailureNotified = false;
// 当前会话已下发给 provider 的输入设备；null 表示「join 时按当时选择采集，还没切过」
let appliedInputDeviceId: string | null = null;

function pushOutputDevice() {
	// 引擎没有 AudioContext.setSinkId 时切了也只会 reject，保持系统默认
	if (!supportsAudioOutputSwitch()) return;
	if (appliedSinkId === preferredSinkId) return;
	if (appliedSinkId === null && preferredSinkId === "") return;
	appliedSinkId = preferredSinkId;
	const client = boundClient;
	if (!client?.setAudioOutputDevice) return;
	void client.setAudioOutputDevice(preferredSinkId).catch((error: unknown) => {
		console.warn("[audio] setAudioOutputDevice failed", error);
		if (sinkFailureNotified) return;
		sinkFailureNotified = true;
		boundDeps?.notify("无法切换到所选输出设备，请检查浏览器音频权限");
	});
}

/** 播放偏好快照：主音量 / 主静音 / 输出设备。 */
export type PlaybackPreferences = {
	volume: number;
	muted: boolean;
	outputDeviceId: string;
};

/**
 * 把整份播放偏好同步到底。
 *
 * 三个 setter 各自按「已下发值」对账，重复调用是 no-op，所以调用方只需要
 * 在任何一项变化时整份推下来，不必自己判断改了哪一项。
 */
export function syncPlayback(preferences: PlaybackPreferences): void {
	setMasterVolume(preferences.volume);
	setMasterMuted(preferences.muted);
	setAudioOutputDevice(preferences.outputDeviceId);
}

/**
 * 输入设备热切换。
 *
 * join 已按当时的选择采集，所以新会话的首次同步只记基线、不下发——否则每次
 * 进房都会白白重启一次采集。之后只有真正的变化才切。
 */
export function syncInputDevice(deviceId: string): void {
	if (appliedInputDeviceId === null) {
		appliedInputDeviceId = deviceId;
		return;
	}
	if (appliedInputDeviceId === deviceId) return;
	appliedInputDeviceId = deviceId;
	const client = boundClient;
	if (!client?.setAudioInputDevice) return;
	void client.setAudioInputDevice(deviceId).catch((error: unknown) => {
		console.warn("[audio] 切换麦克风失败", error);
		boundDeps?.notify("切换麦克风失败，请重新进入房间后再试");
	});
}

/** 设置远端音频输出设备（扬声器）。空字符串表示系统默认。 */
export function setAudioOutputDevice(deviceId: string) {
	preferredSinkId = deviceId;
	sinkFailureNotified = false;
	pushOutputDevice();
}

export function setupAudioHandler(client: SFUClient, deps: AudioHandlerDeps) {
	if (boundClient === client) return;
	cleanupAudioHandler();
	boundClient = client;
	boundDeps = deps;
	client.onRemoteAudioTrack(onTrackSubscribed);
	client.onRemoteAudioTrackRemoved(onTrackUnsubscribed);
	client.onActiveSpeakers((identities) => {
		if (boundClient !== client) return;
		deps.onActiveSpeakers(identities);
	});
	client.onLocalSpeakingChange?.((speaking) => {
		if (boundClient !== client) return;
		deps.onLocalSpeaking(speaking);
	});
	// 补齐 join 竞态：joinRoom 已订阅但早于回调注册的远端 track。
	for (const info of client.getExistingRemoteAudioTracks()) {
		onTrackSubscribed(info);
	}
	// 新会话的 provider 停在系统默认输出，重放用户的非默认选择。
	pushOutputDevice();
}

/**
 * 拆除播放层。
 *
 * **不重置 masterVolume / masterMuted**：这两个是用户的持久化偏好，不是会话
 * 状态。清掉之后只能靠 React effect 重新下发，任何一次时序颠倒都会让音量和
 * 静音静默回到默认值。
 */
export function cleanupAudioHandler() {
	for (const track of tracks.values()) {
		detachTrack(track);
	}
	tracks.clear();
	mutedIdentities.clear();
	serverMutedIdentities.clear();
	volumes.clear();
	boundClient = null;
	boundDeps = null;
	appliedSinkId = null;
	appliedInputDeviceId = null;
}

export function setVolumeByIdentity(identity: string, volume: number) {
	volumes.set(identity, clampVolume(volume));
	const track = tracks.get(identity);
	if (track) {
		track.setVolume(effectiveVolume(identity));
	}
}

export function setMutedByIdentity(identity: string, muted: boolean) {
	applyMuteState(identity, mutedIdentities, muted);
}

/** 服务器禁言驱动的订阅端静音（member:muted/member:unmuted），独立于本地个人静音。 */
export function setServerMutedByIdentity(identity: string, muted: boolean) {
	applyMuteState(identity, serverMutedIdentities, muted);
}

function applyMuteState(
	identity: string,
	store: Set<string>,
	muted: boolean,
): void {
	if (muted) {
		store.add(identity);
	} else {
		store.delete(identity);
	}
	const track = tracks.get(identity);
	if (track) {
		track.setVolume(effectiveVolume(identity));
	}
}

// 全局输出音量（0-1），应用到所有已订阅远端 track。调用方需自行归一化（如 0-100 滑块 / 100）。
export function setMasterVolume(volume: number) {
	masterVolume = clampVolume(volume);
	for (const identity of tracks.keys()) {
		tracks.get(identity)?.setVolume(effectiveVolume(identity));
	}
}

// 全局输出静音，应用到所有已订阅远端 track。
export function setMasterMuted(muted: boolean) {
	masterMuted = muted;
	for (const identity of tracks.keys()) {
		tracks.get(identity)?.setVolume(effectiveVolume(identity));
	}
}
