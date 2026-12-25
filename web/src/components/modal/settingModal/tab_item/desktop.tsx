import {
	Button,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@gospeak/components";
import type {
	CloseAction,
	OverlayConfig,
	OverlayPolicy,
} from "@gospeak/platform";
import { Field, Page, Section, Toggle } from "./shared";
import { createBrowser } from "@gospeak/platform";
import { HotkeyCapture } from "./HotkeyCapture";
import { OverlayPreview } from "./OverlayPreview";
import ServerUrlField from "@/components/common/serverUrlField";
import { createDesktop } from "@gospeak/platform";
import { useEffect, useState } from "react";
import type { SettingTabConfig } from "./types";
import { t } from "@gospeak/i18n";

const POLICY_OPTIONS: { value: OverlayPolicy; label: string; desc: string }[] =
	[
		{
			value: "auto",
			label: t("自动（离开 GOSpeak 时显示）"),
			desc: t("已进入语音房间且 GOSpeak 不在前台时显示；切回 GOSpeak 自动隐藏"),
		},
		{
			value: "always",
			label: t("始终显示"),
			desc: t("只要在语音房间里就一直显示，适合把游戏放在另一块屏幕"),
		},
		{
			value: "manual",
			label: t("手动"),
			desc: t("只由快捷键或托盘控制显隐"),
		},
	];

const CLOSE_ACTION_OPTIONS: {
	value: CloseAction;
	label: string;
	desc: string;
}[] = [
	{
		value: "ask",
		label: t("每次询问"),
		desc: t("关闭窗口时弹出确认框，可选择隐藏到托盘或退出应用"),
	},
	{
		value: "tray",
		label: t("隐藏到托盘"),
		desc: t("GOSpeak 继续在后台运行，通话与消息提醒不受影响"),
	},
	{
		value: "quit",
		label: t("退出应用"),
		desc: t("关闭窗口即结束 GOSpeak，断开当前语音房间"),
	},
];

const SCALE_OPTIONS: { value: number; label: string }[] = [
	{ value: 0, label: t("自动（按显示器）") },
	{ value: 0.8, label: "80%" },
	{ value: 1, label: "100%" },
	{ value: 1.25, label: "125%" },
	{ value: 1.5, label: "150%" },
	{ value: 1.75, label: "175%" },
	{ value: 2, label: "200%" },
];

function DesktopForm() {
	const desktop = createDesktop();

	const [cfg, setCfg] = useState<OverlayConfig | null>(null);
	const [autostartEnabled, setAutostartEnabled] = useState(false);
	const [closeAction, setCloseActionState] = useState<CloseAction>("ask");
	const [locked, setLocked] = useState(true);

	// 开机自启跳转目标：让系统设置成为唯一入口，应用内不做开关。
	const autostartSettingsUrl = /Mac/i.test(navigator.platform)
		? "x-apple.systempreferences:com.apple.LoginItems-Settings.extension"
		: /Win/i.test(navigator.platform)
			? "ms-settings:startupapps"
			: "";

	// biome-ignore lint/correctness/useExhaustiveDependencies: 挂载时读取一次自启动、覆盖层与关闭行为配置，后续由 patch 显式刷新，不应随每次渲染重读
	useEffect(() => {
		void desktop.overlay
			.getConfig()
			.then(setCfg)
			.catch(() => {});
		void desktop.overlay
			.getLocked()
			.then(setLocked)
			.catch(() => {});
		const unsubLock = desktop.overlay.onLockChange(setLocked);
		void desktop.autostart
			.isEnabled()
			.then(setAutostartEnabled)
			.catch(() => {});
		void desktop.appConfig
			.getCloseAction()
			.then(setCloseActionState)
			.catch(() => {});
		return () => unsubLock();
	}, []);

	const patch = (partial: Partial<OverlayConfig>) =>
		setCfg((prev) => (prev ? { ...prev, ...partial } : prev));

	return (
		<Page
			title={t("应用设置")}
			desc={t(
				"仅在 GOSpeak 桌面端（MyGo 宿主）中可用。游戏内覆盖层、开机自启等原生能力。",
			)}
		>
			<Section
				title={t("游戏内覆盖层")}
				desc={t("无边框、透明、无阴影的置顶浮动层，只显示房间成员。默认关闭。")}
			>
				<Toggle
					label={t("启用游戏内覆盖层")}
					desc={t("总开关；显示时机由下方策略决定")}
					checked={cfg?.enabled ?? false}
					onChange={(v) => {
						patch({ enabled: v });
						void desktop.overlay.setEnabled(v);
					}}
				/>

				<Field label={t("显示策略")}>
					<Select
						value={cfg?.policy ?? "auto"}
						onValueChange={(value) => {
							patch({ policy: value as OverlayPolicy });
							void desktop.overlay.setPolicy(value as OverlayPolicy);
						}}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{POLICY_OPTIONS.map((o) => (
								<SelectItem key={o.value} value={o.value}>
									{o.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
				{cfg?.policy === "auto" && (
					<p className="text-muted-foreground text-xs">
						{t(
							"自动模式：进入语音房间后，切到其他应用时显示，切回 GOSpeak 自动隐藏；显隐快捷键的最后一次操作优先生效，直到条件再次变化。",
						)}
					</p>
				)}

				<Field
					label={t("HUD 大小")}
					desc={t("自动会按显示器分辨率选择合适大小")}
				>
					<Select
						value={String(cfg?.scale ?? 0)}
						onValueChange={(value) => {
							const v = Number(value);
							patch({ scale: v });
							void desktop.overlay.setScale(v);
						}}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{SCALE_OPTIONS.map((o) => (
								<SelectItem key={o.value} value={String(o.value)}>
									{o.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>

				<Toggle
					label={t("防录屏")}
					desc={t(
						"开启后直播、录屏与截图看不到覆盖层；仅 macOS 与 Windows 生效",
					)}
					checked={cfg?.contentProtection ?? false}
					onChange={(v) => {
						patch({ contentProtection: v });
						void desktop.overlay.setContentProtection(v);
					}}
				/>

				<Field
					label={t("不透明度")}
					hint={`${Math.round((cfg?.opacity ?? 1) * 100)}%`}
				>
					<input
						type="range"
						min={0.2}
						max={1}
						step={0.05}
						value={cfg?.opacity ?? 1}
						className="bg-border h-1.5 w-full cursor-pointer accent-primary"
						onChange={(e) => {
							const v = Number(e.target.value);
							patch({ opacity: v });
							void desktop.overlay.setOpacity(v);
						}}
					/>
				</Field>
				<OverlayPreview
					enabled={cfg?.enabled ?? false}
					opacity={cfg?.opacity ?? 1}
					scale={cfg?.scale ?? 0}
				/>

				<Field
					label={t("显隐快捷键")}
					desc={t("全局快捷键，点击输入框后按下组合键即可设置；Esc 取消")}
				>
					<HotkeyCapture
						value={cfg?.hotkey ?? ""}
						placeholder="Ctrl+Shift+O"
						onCommit={(v) => {
							patch({ hotkey: v });
							void desktop.overlay.setHotkey(v);
						}}
					/>
				</Field>

				<Toggle
					label={t("锁定覆盖层位置")}
					desc={t(
						"锁定后位置固定、鼠标穿透给游戏；关闭后可在游戏中拖动覆盖层调整位置",
					)}
					checked={locked}
					onChange={(v) => {
						setLocked(v);
						void desktop.overlay.setLocked(v);
					}}
				/>

				<Field
					label={t("锁定/解锁位置快捷键")}
					desc={t(
						"解锁后可拖动覆盖层到任意位置，锁定后不拦截游戏鼠标；点击输入框后按键设置",
					)}
				>
					<HotkeyCapture
						value={cfg?.lockHotkey ?? ""}
						placeholder="Ctrl+Shift+L"
						onCommit={(v) => {
							patch({ lockHotkey: v });
							void desktop.overlay.setLockHotkey(v);
						}}
					/>
				</Field>

				<p className="text-muted-foreground text-xs">
					{t("若覆盖层未显示，请改用「无边框窗口」")}
				</p>
			</Section>

			<Section title={t("启动与常驻")}>
				<div className="border-border flex flex-col gap-2 border-t py-3">
					<div className="text-sm font-medium">
						{t("开机自动启动")}
						<span className="text-muted-foreground ml-2 font-normal text-xs">
							{autostartEnabled ? t("已开启") : t("未开启")}
						</span>
					</div>
					<p className="text-muted-foreground text-xs">
						{t("登录系统后自动打开 GOSpeak。请在系统设置中管理开机自启项。")}
					</p>
					{autostartSettingsUrl ? (
						<Button
							variant="outline"
							size="sm"
							className="self-start"
							aria-label={t("去系统设置开启自启动")}
							onClick={() =>
								void createBrowser().openExternal(autostartSettingsUrl)
							}
						>
							{t("去系统设置开启")}
						</Button>
					) : null}
				</div>

				<Field
					label={t("关闭主窗口时")}
					desc={t("与关闭弹窗里的「记住我的选择」是同一个设置")}
				>
					<Select
						value={closeAction}
						onValueChange={(value) => {
							const action = value as CloseAction;
							setCloseActionState(action);
							void desktop.appConfig.setCloseAction(action).catch(() => {
								// 宿主拒绝写入时回滚显示，避免 UI 与实际行为不一致
								void desktop.appConfig
									.getCloseAction()
									.then(setCloseActionState)
									.catch(() => {});
							});
						}}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{CLOSE_ACTION_OPTIONS.map((o) => (
								<SelectItem key={o.value} value={o.value}>
									{o.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
				<p className="text-muted-foreground text-xs">
					{CLOSE_ACTION_OPTIONS.find((o) => o.value === closeAction)?.desc}
				</p>
			</Section>

			<Section
				title={t("服务器")}
				desc={t(
					"桌面端连接的后端地址，持久化保存在本机；保存后自动连接并刷新。",
				)}
			>
				<ServerUrlField />
			</Section>

			<div className="border-info/30 bg-info/10 text-info flex items-center rounded-sm px-3 py-2 text-xs">
				{t(
					"提示：原生通知、系统托盘、文件对话框等桌面能力也通过同一套接口提供，由宿主（MyGo）实现。",
				)}
			</div>
		</Page>
	);
}

const desktopTab: SettingTabConfig = {
	id: "desktop",
	label: t("应用设置"),
	icon: "monitor",
	component: DesktopForm,
};

export default desktopTab;
