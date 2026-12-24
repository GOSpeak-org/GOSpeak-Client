import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import Avatar from "@/components/common/avatar";
import MicControl from "@/components/chat/micControl";
import SpeakerControl from "@/components/chat/speakerControl";
import UserCard from "@/components/modal/userCard";
import { roleLabel } from "@/utils/roleLabel";
import { setMasterMuted, setMasterVolume } from "@gospeak/voice";
import { useSocketStore, socketStore } from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import {
	useVoiceChatStore,
	useVoiceChatActions,
} from "@/stores/voiceChatStore";

interface UserBarPropsType {
	className?: string;
	/** 打开设置弹窗回调 */
	onOpenSettings?: () => void;
	/** 嵌在聊天页的 bg-card 卡片里：内层改用 bg-muted，不再叠一层边框 */
	embedded?: boolean;
}

export default function UserBar({
	className,
	onOpenSettings,
	embedded,
}: UserBarPropsType) {
	const user = useUserStore((s) => s.user);
	const displayName = user?.display_name || user?.name || "?";
	const speechRestricted = useSocketStore((s) => s.speechRestricted);
	const speechRestrictionInfo = useSocketStore((s) => s.speechRestrictionInfo);
	const connected = useSocketStore((s) => s.connected);
	const isSpeechRestricted = speechRestricted;
	const speechRestrictionReason = speechRestrictionInfo?.reason;

	const { outputVolume, inputVolume, isOutMute, isInputMute } =
		useVoiceChatStore(
			useShallow((s) => ({
				outputVolume: s.outputVolume,
				inputVolume: s.inputVolume,
				isOutMute: s.isOutMute,
				isInputMute: s.isInputMute,
			})),
		);
	const { setOutputVolume, setInputVolume, setIsInputMute, setIsOutMute } =
		useVoiceChatActions();

	const [showCard, setShowCard] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const cardRef = useRef<HTMLDivElement>(null);

	const closeCard = useCallback(() => {
		setShowCard(false);
		// 键盘/读屏用户关闭后焦点不能掉回 body：还原到触发按钮
		triggerRef.current?.focus();
	}, []);

	// 打开时把焦点移进卡片；Esc 关闭（遮罩只是鼠标用的视觉层）。
	useEffect(() => {
		if (!showCard) return;
		cardRef.current?.focus();
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			closeCard();
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [showCard, closeCard]);

	return (
		<div
			className={clsx(
				"flex items-center justify-between px-2 select-none",
				embedded ? "pb-2" : "pb-1.5",
				className,
			)}
		>
			<div
				className={clsx(
					"border-border relative flex w-full items-center justify-between rounded-lg border p-2",
					embedded ? "bg-muted" : "bg-card",
				)}
			>
				{/* 用户信息按钮 + 弹出卡片 */}
				<div className="relative min-w-0 flex-1">
					<button
						ref={triggerRef}
						className="hover:bg-selected flex h-11 min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-1.5 text-left transition-colors"
						type="button"
						aria-haspopup="dialog"
						aria-expanded={showCard}
						aria-label={`打开用户卡片：${displayName}`}
						onClick={() => setShowCard((open) => !open)}
					>
						<span className="relative shrink-0">
							<Avatar
								src={user?.avatar}
								name={displayName}
								alt={user?.name}
								className="size-10"
							/>
							{connected && (
								<span
									aria-hidden="true"
									className={clsx(
										"bg-success absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2",
										embedded ? "border-muted" : "border-card",
									)}
								/>
							)}
						</span>
						<span className="flex min-w-0 flex-col items-start">
							<span className="text-foreground truncate text-sm font-semibold">
								{displayName}
							</span>
							<span className="text-muted-foreground text-2xs">
								{roleLabel(user?.role)}
							</span>
						</span>
					</button>

					{/* 弹出卡片 */}
					{showCard && (
						<>
							{/* 遮罩层：只处理鼠标点击；键盘关闭走 Esc。对读屏隐藏，
							    避免再出现一个没有名字的假按钮。 */}
							<div
								className="fixed inset-0 z-40"
								aria-hidden="true"
								onClick={closeCard}
							/>
							<div
								ref={cardRef}
								role="dialog"
								aria-label="用户卡片"
								tabIndex={-1}
								className="absolute bottom-full left-0 z-50 mb-2 outline-none"
							>
								<UserCard
									onClose={closeCard}
									onOpenSettings={() => {
										closeCard();
										onOpenSettings?.();
									}}
								/>
							</div>
						</>
					)}
				</div>

				<div className="flex shrink-0 items-center gap-1">
					<SpeakerControl
						volume={outputVolume}
						onChange={(v) => {
							setOutputVolume(v);
							setMasterVolume(v / 100);
						}}
						isMute={isOutMute}
						onCheck={(checked) => {
							setIsOutMute(checked);
							setMasterMuted(checked);
						}}
					/>
					<MicControl
						volume={inputVolume}
						onChange={setInputVolume}
						isMute={isInputMute}
						disabled={isSpeechRestricted}
						disabledTip={
							speechRestrictionReason
								? `已被禁言：${speechRestrictionReason}`
								: "已被禁言，仅收听模式"
						}
						onCheck={(checked) => {
							setIsInputMute(checked);
							const roomName = socketStore.currentRoom();
							const myName = user?.name;
							if (roomName && myName) {
								socketStore.emitMicState(roomName, checked);
							}
						}}
					/>
				</div>
			</div>
			{isSpeechRestricted && (
				<div className="text-warning mt-1 px-3 text-2xs">
					当前为仅收听模式，已禁止发布麦克风
					{speechRestrictionReason ? `：${speechRestrictionReason}` : ""}
				</div>
			)}
		</div>
	);
}
