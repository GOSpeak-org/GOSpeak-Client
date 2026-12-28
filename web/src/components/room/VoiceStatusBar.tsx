import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@gospeak/components";
import {
	normalizeScreenShareQuality,
	SCREEN_SHARE_QUALITY_ORDER,
	SCREEN_SHARE_QUALITY_PRESETS,
} from "@gospeak/sfu-client";
import { useNavigate, useRouter } from "@tanstack/react-router";
import clsx from "clsx";
import { PhoneOff, Signal } from "lucide-react";
import { useEffect } from "react";
import { useDomainStore } from "@/stores/domainStore";
import ScreenShareSettingsStore, {
	useScreenShareSettingsStore,
} from "@/stores/screenShareSettingsStore";
import { socketStore, useSocketStore } from "@/stores/socketStore";
import { useWorkspaceUiStore } from "@/stores/workspaceUiStore";
import ScreenShareButton from "./ScreenShareButton";
import { useVoiceSessionContext } from "./VoiceSessionProvider";
import { t } from "@gospeak/i18n";

const TONE = {
	success: { text: "text-success" },
	warning: { text: "text-warning" },
	error: { text: "text-destructive" },
	muted: { text: "text-faint-foreground" },
};

/**
 * 常驻语音连接条（Discord 左下角的 Voice Connected）。
 *
 * 负责「显示状态 + 点击回到语音频道 + 共享 / 断开」：
 * - 麦克风 / 扬声器仍由左下用户栏控制
 * - 共享 / 断开在这条状态条里始终有入口（域房间舞台底部胶囊是额外的快捷入口）
 * - 文字聊天开关由频道标题栏负责
 */
export default function VoiceStatusBar({ className }: { className?: string }) {
	const selectedRoom = useSocketStore((s) => s.selectedRoomInfo);
	const currentRoom = useSocketStore((s) => s.currentRoom);
	const rooms = useSocketStore((s) => s.rooms);
	const domainCache = useDomainStore((s) => s.domainCache);
	const {
		phase,
		isJoined,
		isReconnecting,
		isLoading,
		phaseLabel,
		handleManualLeave,
		sfuClient,
	} = useVoiceSessionContext();
	const requestVoiceView = useWorkspaceUiStore((s) => s.requestVoiceView);
	const canShareScreen = !!sfuClient?.setScreenShareEnabled;
	const quality = useScreenShareSettingsStore((s) => s.quality);
	// 只有点击处理需要读当前路径；用 router 实例按需读，避免整个状态条订阅路由而每次切页都重渲染。
	const router = useRouter();
	const navigate = useNavigate();
	useEffect(() => {
		if (!sfuClient?.setScreenShareQuality) return;
		void sfuClient.setScreenShareQuality(quality).catch((error: unknown) => {
			console.warn(t("[voice] 设置共享画质失败:"), error);
		});
	}, [sfuClient, quality]);

	/**
	 * 从任意页面（发现域 / 聊天 / 管理）点状态条，都回到语音房间所在域的房间页。
	 * 只改 stage 不导航的话，离开域路由后点了没有任何反应。
	 */
	const openVoiceRoom = () => {
		requestVoiceView();
		const domainUUID =
			selectedRoom?.domain_uuid ?? socketStore.currentDomainUUID();
		if (!domainUUID) return;
		if (router.state.location.pathname.startsWith(`/domain/${domainUUID}`))
			return;
		void navigate({
			to: "/domain/$domainUUID",
			params: { domainUUID },
		});
	};

	if (!selectedRoom && !currentRoom) return null;

	const roomName = selectedRoom?.name ?? currentRoom ?? "";

	// 文字频道为了收消息/在线成员也走 room:join，会把 currentRoom 设成该频道名，
	// 但它没有语音会话。这里按房间类型过滤，避免文字频道下出现「准备连接…」这一条。
	const activeRoom =
		selectedRoom ??
		rooms.find(
			(r) =>
				r.name === roomName &&
				(r.domain_uuid || "") === (socketStore.currentDomainUUID() || ""),
		);
	if (activeRoom?.type === "text") return null;
	const domainName = selectedRoom?.domain_uuid
		? domainCache[selectedRoom.domain_uuid]?.name
		: undefined;

	const state = (() => {
		if (phase === "failed") return { tone: "error", label: t("连接失败") };
		if (isReconnecting) return { tone: "warning", label: t("正在重连…") };
		if (isJoined) return { tone: "success", label: t("语音已连接") };
		if (isLoading) return { tone: "warning", label: phaseLabel };
		return { tone: "muted", label: t("准备连接…") };
	})();
	const tone = TONE[state.tone as keyof typeof TONE];

	return (
		<div className={clsx("shrink-0 px-2 pt-2 pb-1.5 select-none", className)}>
			{/* 语音连接块：独立圆角底板 + 主色状态图标块，不再是一条贴在上方列表的 border-t 裸行 */}
			<div className="bg-muted border-border flex items-center gap-1 rounded-lg border px-2 py-1.5">
				<button
					type="button"
					className="hover:bg-selected flex min-w-0 flex-1 cursor-pointer flex-col rounded-md px-1 py-0.5 text-left transition-colors"
					onClick={openVoiceRoom}
					title={t("返回语音房间")}
				>
					<span className="flex min-w-0 items-center gap-1">
						<Signal size={14} className={clsx("shrink-0", tone.text)} />
						<span
							className={clsx("text-xs leading-4 font-semibold", tone.text)}
						>
							{state.label}
						</span>
					</span>
					<span className="text-muted-foreground truncate text-2xs leading-4">
						{roomName}
						{domainName ? ` / ${domainName}` : ""}
					</span>
				</button>
				{canShareScreen && (
					<>
						<Select
							value={quality}
							onValueChange={(value) =>
								ScreenShareSettingsStore.setQuality(
									normalizeScreenShareQuality(value),
								)
							}
						>
							<SelectTrigger
								className="border-border bg-popover hover:bg-selected h-7 w-auto shrink-0 rounded-md px-2 text-2xs"
								title={t("共享画质")}
								aria-label={t("共享画质")}
							>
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
						<ScreenShareButton className="text-muted-foreground hover:bg-selected hover:text-foreground data-[active=true]:bg-selected data-[active=true]:text-primary flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors" />
					</>
				)}
				<button
					type="button"
					className="text-muted-foreground hover:bg-selected hover:text-destructive flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors"
					onClick={() => void handleManualLeave()}
					title={t("断开连接")}
					aria-label={t("断开连接")}
				>
					<PhoneOff size={16} />
				</button>
			</div>
		</div>
	);
}
