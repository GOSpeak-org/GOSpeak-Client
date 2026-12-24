import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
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
import { memo, useState } from "react";
import { createMute } from "@gospeak/api-client/mute";
import { fetchUserInfo } from "@gospeak/api-client/user";
import Avatar from "@/components/common/avatar";
import ConfirmModal from "@/components/common/ConfirmModal";
import MemberVolumePopover from "./memberVolumePopover";
import { useMemberAudioState } from "../hooks/useMemberAudioState";
import { useSpeakingStore } from "@/stores/speakingStore";
import { type MemberInfo, socketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import { hasPermission } from "@/access/permissions";
import { toastActionError } from "@/utils/toast";
import { t } from "@gospeak/i18n";

/** 禁言时长：接口要秒数、确认框要分钟，两处都从这一份派生。 */
const BAN_MUTE_MINUTES = 60;

interface MemberCardProps {
	member: MemberInfo;
	menuOpen: boolean;
	onToggleMenu: (identity: string) => void;
	onCloseMenu: () => void;
	sharing: boolean;
	onWatchShare: (identity: string) => void;
	pending: boolean;
	/** 缩略档：共享屏幕时右侧成员列用，只缩尺寸，交互位置不变。 */
	compact?: boolean;
}

const MemberCard = memo(function MemberCard({
	member,
	menuOpen,
	onToggleMenu,
	onCloseMenu,
	sharing,
	onWatchShare,
	pending,
	compact = false,
}: MemberCardProps) {
	const user = useUserStore((s) => s.user);
	const isMe = member.identity === user?.name;
	const displayName = isMe
		? user?.display_name ||
			member.display_name ||
			member.name ||
			member.identity
		: member.display_name || member.name || member.identity;

	// 音量写入由 MemberVolumePopover 内部同源 hook 负责，这里只取展示用的读数与静音开关
	const { volume, isMuted, setMuted } = useMemberAudioState(member.identity);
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
					"group relative flex aspect-video w-full min-w-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted transition-colors",
					!compact && "shadow-sm",
					!compact && !isSpeaking && "hover:border-foreground/20",
					isSpeaking && "border-success",
				)}
			>
				{/* 舞台柔光：中心一层极淡的主色光晕，给卡片一点层次（拿不到背景图时也不发灰） */}
				{!compact && (
					<span
						aria-hidden="true"
						className="pointer-events-none absolute inset-0"
						style={{
							backgroundImage:
								"radial-gradient(120% 95% at 50% 36%, color-mix(in oklab, var(--primary) 16%, transparent), transparent 68%)",
						}}
					/>
				)}

				<Avatar
					src={member.avatar}
					name={displayName}
					alt={member.name}
					className={clsx(
						"relative z-10 transition-shadow",
						compact ? "size-8" : "size-16",
						isSpeaking && "ring-4 ring-success",
					)}
					textClass={compact ? "text-xs" : "text-xl"}
				/>

				{/* 缩略档（共享右侧成员列）里卡片很窄，这个方形角标会与右下音量 chip 打架：
				    改由名字栏左侧的「共享中」小字提示，切换共享走舞台底部的切换条。 */}
				{sharing && !compact && (
					<button
						type="button"
						disabled={pending}
						className="bg-primary text-primary-foreground absolute top-2 left-2 z-10 flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-2xs transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-80"
						aria-label={t("观看 {{displayName}} 的屏幕共享", {
							displayName: displayName,
						})}
						onClick={() => onWatchShare(member.identity)}
					>
						<MonitorUp size={12} />
						<span>{pending ? t("正在订阅共享...") : t("正在共享屏幕")}</span>
					</button>
				)}

				{/* 底部信息行：名字 / 状态在左，音量 + 更多操作在右 */}
				<div
					className={clsx(
						"absolute inset-x-0 bottom-0 z-10 flex items-center gap-2",
						compact ? "px-1.5 pb-1" : "px-3 pb-2.5",
					)}
				>
					<span className="flex min-w-0 flex-1 items-center gap-1.5">
						<span
							className={clsx(
								"text-foreground truncate font-semibold",
								compact ? "text-2xs" : "text-sm",
							)}
						>
							{displayName}
						</span>
						{isMe && !compact && (
							<span className="text-muted-foreground shrink-0 text-2xs">
								{t("你")}
							</span>
						)}
						{compact && sharing && (
							<span className="text-primary shrink-0 text-2xs font-semibold">
								{t("共享中")}
							</span>
						)}
						{isMuted && (
							<span className="text-destructive flex shrink-0 items-center gap-1 text-2xs">
								<VolumeX size={12} />
								<span>{t("已静音")}</span>
							</span>
						)}
					</span>

					{!isMe && (
						/* 成员操作收在右下同一组：喇叭＝一键静音、百分比＝音量面板、
						   ⋯＝静音/禁言/踢出。 */
						<div
							className={clsx(
								"bg-popover border-border flex shrink-0 items-center gap-0.5 rounded-md border shadow-sm",
								compact ? "px-1 py-0.5" : "px-1 py-1",
							)}
						>
							{/* 命中区：正常卡 32×32（R4-4），共享缩略档 24×24 以保住窄列宽度 */}
							<button
								type="button"
								className={clsx(
									"flex shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-muted",
									compact ? "size-6" : "size-8",
									isMuted
										? "text-destructive hover:text-destructive"
										: "text-muted-foreground hover:text-foreground",
								)}
								onClick={() => setMuted(!isMuted)}
								aria-label={isMuted ? t("取消静音") : t("静音")}
							>
								{isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
							</button>
							<MemberVolumePopover
								identity={member.identity}
								displayName={displayName}
								align="end"
								trigger={
									<button
										type="button"
										className={clsx(
											"text-muted-foreground hover:text-foreground flex shrink-0 cursor-pointer items-center justify-center rounded-md text-2xs tabular-nums transition-colors hover:bg-muted",
											compact ? "h-6 min-w-6 px-0.5" : "h-8 min-w-8 px-1",
										)}
										aria-label={t("调整 {{displayName}} 的音量", {
											displayName: displayName,
										})}
									>
										{volume}%
									</button>
								}
							/>
							<span className="bg-border mx-0.5 h-3 w-px shrink-0" />
							<DropdownMenu
								open={menuOpen}
								onOpenChange={(open: boolean) =>
									open ? onToggleMenu(member.identity) : onCloseMenu()
								}
							>
								<DropdownMenuTrigger asChild>
									<button
										type="button"
										className={clsx(
											"text-muted-foreground hover:text-foreground flex shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-muted",
											compact ? "size-6" : "size-8",
										)}
										aria-label={t("更多操作：{{displayName}}", {
											displayName: displayName,
										})}
									>
										<Ellipsis size={14} />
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
						</div>
					)}
				</div>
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
