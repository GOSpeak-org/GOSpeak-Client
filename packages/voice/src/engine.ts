/**
 * 应用唯一的 AudioContext。
 *
 * 浏览器只允许在用户手势的同步调用栈里让 AudioContext 进入 running；提前建出来
 * 会一直挂在 suspended——远端音频、提示音、麦克风电平全部静音，而且没有任何
 * 报错可以查。所以这里不在模块求值期创建，等第一次真实交互再从手势栈里建。
 *
 * 同一棵音频图被三处复用：远端播放（经 LiveKit 的 webAudioMix）、提示音、
 * 设置页麦克风测试。输出设备切换与自动播放解锁也都落在这一个 context 上。
 */

let context: AudioContext | null = null;

/** 取应用唯一的 AudioContext；首次调用时创建。 */
export function getAudioContext(): AudioContext {
	context ??= new AudioContext();
	return context;
}

/**
 * 当前运行环境能否在应用内切换音频输出设备。
 *
 * 输出设备最终落在 `AudioContext.setSinkId()`（Chromium 110+ 与部分 WebKit）；
 * 不支持的引擎上 `Room.switchActiveDevice("audiooutput")` 必然 reject。UI 据此
 * 降级，避免给用户一个点了必然失败的开关——这是能力声明，不是兜底。
 */
export function supportsAudioOutputSwitch(): boolean {
	return (
		typeof AudioContext !== "undefined" &&
		"setSinkId" in (AudioContext as unknown as { prototype: object }).prototype
	);
}

/**
 * 恢复音频图。
 *
 * 幂等：已经在 running 就不重复调用。被自动播放策略拒绝时只告警不抛——
 * 调用方是音效播放与解锁监听，抛出去只会变成无人处理的拒绝；下一次手势会再试。
 */
export async function resumeAudio(): Promise<void> {
	try {
		const ctx = getAudioContext();
		if (ctx.state === "running") return;
		await ctx.resume();
	} catch (error) {
		// 构造失败（Web Audio 不可用的 WebView）与自动播放策略拒绝走同一条出口：
		// 解锁是尽力而为，真正的可用性判定在 getAudioContext() 的调用方。
		console.warn("[audio] AudioContext.resume failed:", error);
	}
}

/**
 * 启动时挂手势监听，首次让音频图进入 running 后摘除。
 *
 * 必须挂在 window 捕获阶段：应用没有统一的「进入语音」入口——房间卡片、深链、
 * 托盘面板、断线自动重进都会建会话，任何一处漏挂就是整场无声。
 * 返回 disposer 供 HMR / 测试还原。
 */
export function installAudioUnlock(): () => void {
	if (typeof window === "undefined") return () => {};

	const unlock = () => {
		void resumeAudio().then(() => {
			// 只有真的进入 running 才摘监听：被自动播放策略拒绝时（iOS 首次进房
			// 常见）下一次手势必须再试，否则整场静音且没有任何可查的报错。
			if (getAudioContext().state === "running") uninstall();
		});
	};
	const uninstall = () => {
		window.removeEventListener("pointerdown", unlock, true);
		window.removeEventListener("keydown", unlock, true);
	};

	window.addEventListener("pointerdown", unlock, true);
	window.addEventListener("keydown", unlock, true);
	return uninstall;
}
