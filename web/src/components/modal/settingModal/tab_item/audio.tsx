import {
	Button,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	toast,
} from "@gospeak/components";
import { inMobile, type AudioRouteKind } from "@gospeak/mobile-capabilities";
import {
	normalizeScreenShareQuality,
	SCREEN_SHARE_QUALITY_ORDER,
	SCREEN_SHARE_QUALITY_PRESETS,
} from "@gospeak/sfu-client";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
	getAudioContext,
	resumeAudio,
	supportsAudioOutputSwitch,
} from "@gospeak/voice";
import { useMobileAudioRoute } from "@/hooks/useMobileAudioRoute";
import {
	useAudioDeviceStore,
	type AudioBitrate,
	type AudioInputMode,
	type AudioSampleRate,
	type AudioSampleSize,
} from "@/stores/audioDeviceStore";
import ScreenShareSettingsStore, {
	useScreenShareSettingsStore,
} from "@/stores/screenShareSettingsStore";
import { Field, Page, Section, Toggle } from "./shared";
import type { SettingTabConfig } from "./types";
import { t } from "@gospeak/i18n";

const BITRATE_OPTIONS: { value: AudioBitrate; label: string }[] = [
	{ value: 32000, label: t("32 kbps · 低带宽") },
	{ value: 48000, label: t("48 kbps · 省流") },
	{ value: 64000, label: t("64 kbps · 推荐") },
	{ value: 96000, label: t("96 kbps · 高音质") },
	{ value: 128000, label: t("128 kbps · 音乐/广播") },
];

const SAMPLE_RATE_OPTIONS: { value: AudioSampleRate; label: string }[] = [
	{ value: 44100, label: "44100 Hz（CD）" },
	{ value: 48000, label: t("48000 Hz（推荐）") },
];

const SAMPLE_SIZE_OPTIONS: { value: AudioSampleSize; label: string }[] = [
	{ value: 8, label: "8 bit" },
	{ value: 16, label: t("16 bit（推荐）") },
	{ value: 24, label: "24 bit" },
	{ value: 32, label: "32 bit" },
];

const INPUT_MODE_OPTIONS: {
	value: AudioInputMode;
	label: string;
	desc: string;
}[] = [
	{
		value: "voice",
		label: t("语音通话"),
		desc: t("开启回声消除 / 噪声抑制，适合游戏麦"),
	},
	{
		value: "music",
		label: t("音乐 / 乐器"),
		desc: t("关闭处理链，保留更多原声与立体声"),
	},
];

// Radix Select 不接受空字符串 value，空设备 id 用哨兵值映射
const DEFAULT_DEVICE = "__default__";

export function AudioPanel() {
	const [testingMic, setTestingMic] = useState(false);
	const [micLevel, setMicLevel] = useState(0);
	const testStreamRef = useRef<MediaStream | null>(null);
	const analyserRef = useRef<AnalyserNode | null>(null);
	const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
	const rafRef = useRef(0);

	const store = useAudioDeviceStore(
		useShallow((s) => ({
			audioinputs: s.audioinputs,
			audiooutputs: s.audiooutputs,
			audioBitrate: s.audioBitrate,
			sampleRate: s.sampleRate,
			sampleSize: s.sampleSize,
			inputMode: s.inputMode,
			echoCancellation: s.echoCancellation,
			noiseSuppression: s.noiseSuppression,
			autoGainControl: s.autoGainControl,
			voiceIsolation: s.voiceIsolation,
			stereo: s.stereo,
			dtx: s.dtx,
			red: s.red,
			deviceChangeNotice: s.deviceChangeNotice,
			deviceLoadError: s.deviceLoadError,
			selectedAudioInput: s.selectedAudioInput,
			selectedAudioOutput: s.selectedAudioOutput,
			fetchAudioDevices: s.fetchAudioDevices,
			setSelectedAudioInput: s.setSelectedAudioInput,
			setSelectedAudioOutput: s.setSelectedAudioOutput,
			setDeviceChangeNotice: s.setDeviceChangeNotice,
			setInputMode: s.setInputMode,
			setAudioBitrate: s.setAudioBitrate,
			setSampleRate: s.setSampleRate,
			setSampleSize: s.setSampleSize,
			setEchoCancellation: s.setEchoCancellation,
			setNoiseSuppression: s.setNoiseSuppression,
			setAutoGainControl: s.setAutoGainControl,
			setVoiceIsolation: s.setVoiceIsolation,
			setStereo: s.setStereo,
			setDtx: s.setDtx,
			setRed: s.setRed,
			resetAudioDefaults: s.resetAudioDefaults,
		})),
	);
	const screenShareQuality = useScreenShareSettingsStore((s) => s.quality);
	const mobileRoute = useMobileAudioRoute();
	const mobile = inMobile();
	// 输出设备最终落在 AudioContext.setSinkId()：引擎不支持时开关必然失败，直接禁用
	const canSwitchOutput = supportsAudioOutputSwitch();

	function stopMicTest() {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		rafRef.current = 0;
		testStreamRef.current?.getTracks().forEach((t) => {
			t.stop();
		});
		testStreamRef.current = null;
		// 共用应用音频图：只摘掉这次测试的节点，不关闭 context
		sourceRef.current?.disconnect();
		sourceRef.current = null;
		analyserRef.current?.disconnect();
		analyserRef.current = null;
		setMicLevel(0);
		setTestingMic(false);
	}

	async function startMicTest() {
		if (testingMic) {
			stopMicTest();
			return;
		}
		try {
			const constraints: MediaStreamConstraints = {
				audio: {
					deviceId: store.selectedAudioInput
						? { exact: store.selectedAudioInput }
						: undefined,
					echoCancellation: store.echoCancellation,
					noiseSuppression: store.noiseSuppression,
					autoGainControl: store.autoGainControl,
				},
				video: false,
			};
			testStreamRef.current =
				await navigator.mediaDevices.getUserMedia(constraints);
			await resumeAudio();
			const ctx = getAudioContext();
			const source = ctx.createMediaStreamSource(testStreamRef.current);
			sourceRef.current = source;
			const analyser = ctx.createAnalyser();
			analyser.fftSize = 256;
			analyserRef.current = analyser;
			source.connect(analyser);
			const data = new Uint8Array(analyser.frequencyBinCount);
			const tick = () => {
				const analyser = analyserRef.current;
				if (!analyser) return;
				analyser.getByteTimeDomainData(data);
				let sum = 0;
				for (let i = 0; i < data.length; i++) {
					const v = (data[i] - 128) / 128;
					sum += v * v;
				}
				const rms = Math.sqrt(sum / data.length);
				setMicLevel(Math.min(100, Math.round(rms * 220)));
				rafRef.current = requestAnimationFrame(tick);
			};
			setTestingMic(true);
			tick();
		} catch (error) {
			toast.error(
				error instanceof Error && error.name === "NotAllowedError"
					? t("麦克风权限被拒绝，请在浏览器设置中允许后重试")
					: t("麦克风测试失败，请检查设备是否可用"),
			);
			stopMicTest();
		}
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: 挂载/卸载时启停麦克风测试；stopMicTest 稳定，加入依赖会导致重复启停与设备抢占
	useEffect(() => {
		void store.fetchAudioDevices();
		return () => {
			stopMicTest();
		};
	}, []);

	return (
		<>
			<Section
				title={t("设备")}
				action={
					<button
						type="button"
						className="hover:bg-muted inline-flex h-7 cursor-pointer items-center rounded-sm px-2 text-xs transition-colors"
						onClick={() => void store.fetchAudioDevices({ notify: true })}
					>
						{t("刷新设备")}
					</button>
				}
			>
				{store.deviceLoadError && (
					<div
						role="alert"
						className="border-destructive/40 bg-destructive/10 text-destructive flex flex-wrap items-center gap-2 rounded-sm border px-3 py-2 text-xs"
					>
						<span>{store.deviceLoadError}</span>
						<button
							type="button"
							className="underline underline-offset-2"
							onClick={() => void store.fetchAudioDevices({ notify: true })}
						>
							{t("重试")}
						</button>
					</div>
				)}
				<Field label={t("输入设备（麦克风）")}>
					<Select
						value={store.selectedAudioInput || DEFAULT_DEVICE}
						onValueChange={(value) =>
							store.setSelectedAudioInput(value === DEFAULT_DEVICE ? "" : value)
						}
					>
						<SelectTrigger>
							<SelectValue placeholder={t("选择输入设备")} />
						</SelectTrigger>
						<SelectContent>
							{store.audioinputs.map((d) => (
								<SelectItem
									key={d.deviceId || DEFAULT_DEVICE}
									value={d.deviceId || DEFAULT_DEVICE}
								>
									{d.label ||
										t("麦克风 ({{p0}})", { p0: d.deviceId.slice(0, 8) })}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>

				{/* 移动端输出路由由原生 AudioSession 独占，浏览器设备列表不可信 */}
				{!mobile && (
					<Field
						label={t("输出设备（扬声器）")}
						hint={
							canSwitchOutput
								? t("切换走浏览器音频图；所选设备由系统路由决定。")
								: t(
										"当前运行环境不支持应用内切换输出设备，请使用系统音频设置。",
									)
						}
					>
						<Select
							value={store.selectedAudioOutput || DEFAULT_DEVICE}
							disabled={!canSwitchOutput}
							onValueChange={(value) =>
								store.setSelectedAudioOutput(
									value === DEFAULT_DEVICE ? "" : value,
								)
							}
						>
							<SelectTrigger>
								<SelectValue placeholder={t("选择输出设备")} />
							</SelectTrigger>
							<SelectContent>
								{store.audiooutputs.map((d) => (
									<SelectItem
										key={d.deviceId || DEFAULT_DEVICE}
										value={d.deviceId || DEFAULT_DEVICE}
									>
										{d.label ||
											t("扬声器 ({{p0}})", { p0: d.deviceId.slice(0, 8) })}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
				)}

				{mobile && (
					<Field
						label={t("音频路由")}
						hint={t("在扬声器、听筒与蓝牙耳机之间切换；仅在移动端生效。")}
					>
						<Select
							value={mobileRoute.current}
							onValueChange={(value) =>
								void mobileRoute.select(value as AudioRouteKind)
							}
						>
							<SelectTrigger>
								<SelectValue placeholder={t("选择音频路由")} />
							</SelectTrigger>
							<SelectContent>
								{mobileRoute.options.map((option) => (
									<SelectItem key={option.kind} value={option.kind}>
										{option.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
				)}

				<Toggle
					label={t("设备变化时提醒")}
					desc={t(
						"插入或拔出麦克风/扬声器时弹窗询问是否切换；关闭后静默沿用当前设备",
					)}
					checked={store.deviceChangeNotice}
					onChange={store.setDeviceChangeNotice}
				/>

				<div className="border-border bg-muted/40 rounded-lg border p-3">
					<div className="mb-2 flex items-center justify-between gap-3">
						<div>
							<div className="text-sm font-medium">{t("麦克风测试")}</div>
							<div className="text-muted-foreground text-xs">
								{t("本地电平检测，不会推流")}
							</div>
						</div>
						<button
							type="button"
							className={`inline-flex h-9 cursor-pointer items-center rounded-sm border px-3 text-sm transition-colors ${testingMic ? "border-destructive/50 text-destructive hover:bg-destructive/10" : "border-border hover:bg-muted"}`}
							onClick={() => void startMicTest()}
						>
							{testingMic ? t("停止") : t("开始测试")}
						</button>
					</div>
					<div className="bg-border h-2 w-full overflow-hidden rounded-full">
						<div
							className="bg-success h-full transition-[width] duration-75"
							style={{ width: `${micLevel}%` }}
						/>
					</div>
				</div>
			</Section>

			<Section title={t("输入模式")}>
				<div className="grid gap-2 @md:grid-cols-2">
					{INPUT_MODE_OPTIONS.map((opt) => (
						<button
							key={opt.value}
							type="button"
							className={`rounded-lg border p-3 text-left transition ${
								store.inputMode === opt.value
									? "border-foreground/40 bg-muted"
									: "border-border hover:border-foreground/20"
							}`}
							onClick={() => store.setInputMode(opt.value)}
						>
							<div className="text-sm font-medium">{opt.label}</div>
							<div className="text-muted-foreground mt-1 text-xs">
								{opt.desc}
							</div>
						</button>
					))}
				</div>
			</Section>

			<Section title={t("采集质量")}>
				<div className="grid gap-3 @md:grid-cols-2">
					<Field label={t("音质（比特率）")}>
						<Select
							value={String(store.audioBitrate)}
							onValueChange={(value) =>
								store.setAudioBitrate(Number(value) as AudioBitrate)
							}
						>
							<SelectTrigger>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{BITRATE_OPTIONS.map((o) => (
									<SelectItem key={o.value} value={String(o.value)}>
										{o.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
					<Field label={t("采样率")}>
						<Select
							value={String(store.sampleRate)}
							onValueChange={(value) =>
								store.setSampleRate(Number(value) as AudioSampleRate)
							}
						>
							<SelectTrigger>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{SAMPLE_RATE_OPTIONS.map((o) => (
									<SelectItem key={o.value} value={String(o.value)}>
										{o.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
					<Field label={t("位深")}>
						<Select
							value={String(store.sampleSize)}
							onValueChange={(value) =>
								store.setSampleSize(Number(value) as AudioSampleSize)
							}
						>
							<SelectTrigger>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{SAMPLE_SIZE_OPTIONS.map((o) => (
									<SelectItem key={o.value} value={String(o.value)}>
										{o.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
				</div>
			</Section>

			<Section title={t("语音优化")}>
				<Toggle
					label={t("回声消除")}
					desc={t("消除扬声器声音反馈到麦克风")}
					checked={store.echoCancellation}
					onChange={store.setEchoCancellation}
				/>
				<Toggle
					label={t("噪声抑制")}
					desc={t("过滤背景噪音")}
					checked={store.noiseSuppression}
					onChange={store.setNoiseSuppression}
				/>
				<Toggle
					label={t("自动增益")}
					desc={t("自动调节麦克风音量")}
					checked={store.autoGainControl}
					onChange={store.setAutoGainControl}
				/>
				<Toggle
					label={t("人声隔离（实验性）")}
					desc={t("比噪声抑制更强，开启后覆盖噪声抑制，浏览器支持有限")}
					checked={store.voiceIsolation}
					onChange={store.setVoiceIsolation}
				/>
			</Section>

			<Section title={t("网络传输优化")}>
				<Toggle
					label={t("立体声")}
					desc={t("以双声道发布音频")}
					checked={store.stereo}
					onChange={store.setStereo}
				/>
				<Toggle
					label={t("DTX 不连续传输")}
					desc={t("静音时停止发包，节省带宽")}
					checked={store.dtx}
					onChange={store.setDtx}
				/>
				<Toggle
					label={t("RED 冗余音频")}
					desc={t("发送冗余数据抗丢包，轻微增加带宽")}
					checked={store.red}
					onChange={store.setRed}
				/>
			</Section>

			<Section
				title={t("屏幕共享")}
				desc={t("改档即时生效，影响他人看到的清晰度与上传带宽。")}
			>
				<Field
					label={t("共享画质")}
					hint={t("共享过程中改档不会中断共享，也不会重新弹出窗口选择。")}
				>
					<Select
						value={screenShareQuality}
						onValueChange={(value) =>
							ScreenShareSettingsStore.setQuality(
								normalizeScreenShareQuality(value),
							)
						}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{SCREEN_SHARE_QUALITY_ORDER.map((item) => (
								<SelectItem key={item} value={item}>
									{SCREEN_SHARE_QUALITY_PRESETS[item].label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
			</Section>

			<div className="pt-2">
				<Button
					type="button"
					variant="outline"
					onClick={() => store.resetAudioDefaults()}
				>
					{t("恢复音频默认值")}
				</Button>
			</div>

			{store.inputMode === "music" && (
				<div className="border-info/30 bg-info/10 text-info flex items-center rounded-sm px-3 py-2 text-sm">
					{t("音乐模式已关闭常见语音处理；若出现回声，请改回「语音通话」。")}
				</div>
			)}
		</>
	);
}

function AudioForm() {
	return (
		<Page
			title={t("音频")}
			desc={t(
				"设备、采集质量与传输参数。设备可在房间内热切换，采集/传输参数需重新进房生效。",
			)}
		>
			<AudioPanel />
		</Page>
	);
}

const audio: SettingTabConfig = {
	id: "audio",
	label: t("音频"),
	icon: "mic",
	component: AudioForm,
};

export default audio;
