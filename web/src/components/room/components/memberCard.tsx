import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	Slider,
	toast,
} from "@gospeak/components";
import { clsx } from "clsx";
import {
	Ellipsis,
	Gavel,
	LogOut,
	MonitorUp,
	Volume2,
	VolumeX,
} from "lucide-react";
import { memo, useEffect, useState } from "react";
import { createMute } from "@gospeak/api-client/mute";
import { fetchUserInfo } from "@gospeak/api-client/user";
import Avatar from "@/components/common/avatar";
import ConfirmModal from "@/components/common/ConfirmModal";
import { setMutedByIdentity, setVolumeByIdentity } from "@gospeak/voice";
import { useSpeakingStore } from "@/stores/speakingStore";
import { type MemberInfo, socketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import {
	useVoiceChatActions,
	useVoiceChatStore,
} from "@/stores/voiceChatStore";
import { hasPermission } from "@/access/permissions";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

/** 禁言时长：接口要秒数、确认框要分钟，两处都从这一份派生。 */
const BAN_MUTE_MINUTES = 60;

/**
 * 成员音量/静音状态。store 与音频引擎各存一份，所有写入都在这里同时落两处 ——
 * 之前两条入口各抄一遍 setMemberMute + setMutedByIdentity，漏写就等于静音不生效。
 *
 * selector 只返回原始值：若写成 `otherMemberState[id] ?? { ... }`，
 * 每次渲染都会产生新对象，useSyncExternalStore 判定快照变化 →
 * 无限重渲染（React: Maximum update depth exceeded）。
 */
function useMemberAudioState(identity: string) {
	const volume = useVoiceChatStore(
		(s) => s.otherMemberState[identity]?.outputVolume ?? 100,
	);
	const isMuted = useVoiceChatStore(
		(s) => s.otherMemberState[identity]?.isMute ?? false,
	);
	const { setMemberOutputVolume, setMemberMute } = useVoiceChatActions();

	useEffect(() => {
		setVolumeByIdentity(identity, volume / 100);
		setMutedByIdentity(identity, isMuted);
	}, [identity, volume, isMuted]);

	return {
		volume,
		isMuted,
		setMuted: (muted: boolean) => {
			setMemberMute(identity, muted);
			setMutedByIdentity(identity, muted);
		},
		setVolume: (value: number) => {
			setMemberOutputVolume(identity, value);
			setVolumeByIdentity(identity, value / 100);
		},
	};
}

interface MemberCardProps {
	member: MemberInfo;
	menuOpen: boolean;
	onToggleMenu: (identity: string) => void;
	onCloseMenu: () => void;
	sharing: boolean;
	onWatchShare: (identity: string) => void;
	pending: boolean;
}

const MemberCard = memo(function MemberCard({
	member,
	menuOpen,
	onToggleMenu,
	onCloseMenu,
	sharing,
	onWatchShare,
	pending,
}: MemberCardProps) {
	const user = useUserStore((s) => s.user);
	const isMe = member.identity === user?.name;
	const displayName = isMe
		? user?.display_name ||
			member.display_name ||
			member.name ||
			member.identity
		: member.display_name || member.name || member.identity;

	const { volume, isMuted, setMuted, setVolume } = useMemberAudioState(
		member.identity,
	);
	const isSpeaking = useSpeakingStore((s) =>
		s.speakingIdentities.includes(member.identity),
	);

	const [confirmKick, setConfirmKick] = useState(false);
	const [confirmBanMute, setConfirmBanMute] = useState(false);
	const [muting, setMuting] = useState(false);

	const handleBanMute = async () => {
		setMuting(true);
		try {
			// 成员在线快照已带 user_uuid 时直接用；旧路径（member:joined 未 enrich）降级查询
			const userUUID =
				member.user_uuid || (await fetchUserInfo(member.identity)).uuid;
			await createMute({
				user_uuid: userUUID,
				duration: BAN_MUTE_MINUTES * 60,
				permanent: false,
				reason: "",
			});
			toast.success(t("用户已被禁言"));
		} catch (error) {
			toastActionError(error, t("禁言失败"));
		} finally {
			setMuting(false);
			setConfirmBanMute(false);
		}
	};

	return (
		<>
			<div
				className={clsx(
					"bg-muted relative flex aspect-video w-full min-w-0 items-center justify-center overflow-hidden rounded-lg transition-shadow",
					isSpeaking && "ring-2 ring-success",
				)}
			>
				<Avatar
					src={member.avatar}
					name={displayName}
					alt={member.name}
					className="size-20"
					textClass="text-xl"
				/>

				{sharing && (
					<button
						type="button"
						disabled={pending}
						className="bg-primary text-primary-foreground absolute right-2 bottom-9 flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1 text-2xs transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-80"
						aria-label={t("观看 {{displayName}} 的屏幕共享", {
							displayName: displayName,
						})}
						onClick={() => onWatchShare(member.identity)}
					>
						<MonitorUp size={12} />
						<span>{pending ? t("正在订阅共享...") : t("正在共享屏幕")}</span>
					</button>
				)}

				<div className="bg-sunken absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3 py-1.5">
					<span className="text-foreground truncate text-sm font-medium">
						{displayName}
					</span>
					{isMuted && (
						<span className="text-destructive shrink-0 text-2xs">
							{t("已静音")}
						</span>
					)}
				</div>

				{!isMe && (
					<DropdownMenu
						open={menuOpen}
						onOpenChange={(open: boolean) =>
							open ? onToggleMenu(member.identity) : onCloseMenu()
						}
					>
						<DropdownMenuTrigger asChild>
							<button
								type="button"
								className="bg-sunken text-foreground hover:bg-muted flex size-7 cursor-pointer items-center justify-center rounded-sm transition-colors"
								aria-label={t("更多操作：{{displayName}}", {
									displayName: displayName,
								})}
							>
								<Ellipsis size={16} />
							</button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem onClick={() => setMuted(!isMuted)}>
								{isMuted ? <Volume2 size={14} /> : <VolumeX size={14} />}
								<span>{isMuted ? t("取消静音") : t("静音")}</span>
							</DropdownMenuItem>
							{hasPermission("mute:manage") && (
								<DropdownMenuItem
									variant="destructive"
									onClick={() => setConfirmBanMute(true)}
								>
									<Gavel size={14} />
									<span>{t("禁言")}</span>
								</DropdownMenuItem>
							)}
							{hasPermission("signal:kick") && (
								<DropdownMenuItem
									variant="destructive"
									onClick={() => setConfirmKick(true)}
								>
									<LogOut size={14} />
									<span>{t("踢出房间")}</span>
								</DropdownMenuItem>
							)}
						</DropdownMenuContent>
					</DropdownMenu>
				)}

				{!isMe && (
					<div className="bg-sunken absolute top-2 left-2 flex w-40 items-center gap-1.5 rounded-sm px-2 py-1">
						<button
							type="button"
							className={clsx(
								"flex shrink-0 cursor-pointer items-center transition-colors",
								isMuted
									? "text-destructive hover:text-destructive"
									: "text-muted-foreground hover:text-foreground",
							)}
							onClick={() => setMuted(!isMuted)}
							aria-label={isMuted ? t("取消静音") : t("静音")}
						>
							{isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
						</button>
						<Slider
							value={[volume]}
							max={100}
							step={1}
							disabled={isMuted}
							className="w-full"
							aria-label={t("{{displayName}} 音量", {
								displayName: displayName,
							})}
							onValueChange={(value) => setVolume(value[0] ?? 0)}
						/>
						<button
							type="button"
							className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer text-2xs tabular-nums transition-colors"
							onClick={() => setVolume(100)}
							aria-label={t("{{displayName}} 音量 {{volume}}%，点击恢复 100%", {
								displayName: displayName,
								volume: volume,
							})}
						>
							{volume}%
						</button>
					</div>
				)}
			</div>

			<ConfirmModal
				open={confirmKick}
				title={t("移出语音房间")}
				message={
					<span>
						{t("确认把")}
						{displayName} {t("移出当前语音房间？对方可以重新加入。")}
					</span>
				}
				confirmText={t("移出")}
				onClose={() => setConfirmKick(false)}
				onConfirm={() => {
					const room = socketStore.currentRoom();
					if (room) socketStore.kickMember(room, member.identity);
					setConfirmKick(false);
				}}
			/>

			<ConfirmModal
				open={confirmBanMute}
				title={t("禁言用户")}
				message={t(
					"确认对「{{displayName}}」禁言 {{BAN_MUTE_MINUTES}} 分钟？该用户在禁言期间无法发言，可在禁言管理中提前解除。",
					{ displayName: displayName, BAN_MUTE_MINUTES: BAN_MUTE_MINUTES },
				)}
				confirmText={t("禁言")}
				loading={muting}
				onClose={() => setConfirmBanMute(false)}
				onConfirm={() => {
					void handleBanMute();
				}}
			/>
		</>
	);
});

export default MemberCard;
