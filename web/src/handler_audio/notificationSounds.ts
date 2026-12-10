import { getAudioContext, resumeAudio } from "./engine";

/**
 * 房间进入/离开提示音。
 *
 * 复用应用唯一的 AudioContext（`engine`），所有音都在音频时钟上排期，
 * 不用 setTimeout 拼时序——定时器会被主线程抖动拖偏，也没法在关闭开关时取消。
 */

type Tone = {
	freq: number;
	/** 相对序列起点的秒偏移 */
	offset: number;
	duration: number;
	type: OscillatorType;
	peak: number;
};

let enabled = true;

export function setNotificationSoundEnabled(value: boolean): void {
	enabled = value;
}

function playSequence(tones: readonly Tone[]): void {
	if (!enabled) return;
	const ctx = getAudioContext();
	if (ctx.state !== "running") void resumeAudio();
	const start = ctx.currentTime;
	for (const tone of tones) {
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		const at = start + tone.offset;
		osc.type = tone.type;
		osc.frequency.setValueAtTime(tone.freq, at);
		gain.gain.setValueAtTime(tone.peak, at);
		// 指数收尾到不可闻：线性降到 0 会有爆音
		gain.gain.exponentialRampToValueAtTime(0.001, at + tone.duration);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(at);
		osc.stop(at + tone.duration);
		// 播完断开，否则每响一声都往音频图里留一对孤立节点
		osc.onended = () => {
			osc.disconnect();
			gain.disconnect();
		};
	}
}

const JOIN_TONES: readonly Tone[] = [
	{ freq: 523, offset: 0, duration: 0.08, type: "sine", peak: 0.3 },
	{ freq: 659, offset: 0.08, duration: 0.12, type: "sine", peak: 0.3 },
];

const LEAVE_TONES: readonly Tone[] = [
	{ freq: 440, offset: 0, duration: 0.1, type: "triangle", peak: 0.3 },
	{ freq: 349, offset: 0.1, duration: 0.1, type: "triangle", peak: 0.3 },
];

/** 加入房间提示音：短促上行音 */
export function playJoinSound(): void {
	playSequence(JOIN_TONES);
}

/** 离开房间提示音：短促下行音 */
export function playLeaveSound(): void {
	playSequence(LEAVE_TONES);
}
