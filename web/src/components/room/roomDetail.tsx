import { Skeleton } from "@gospeak/components";
import { isRoomPasswordError, localizedApiMessage } from "@gospeak/api-client";
import { Volume2 } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import AsyncState from "@/components/common/AsyncState";
import MemberCard from "@/components/room/components/memberCard";
import PasswordModal from "@/components/room/components/passwordModal";
import ScreenShareStrip from "@/components/room/components/screenShareStrip";
import { useScreenShareSelection } from "@/components/room/hooks/useScreenShareSelection";
import { useVoiceSessionContext } from "@/components/room/VoiceSessionProvider";
import {
	type MemberInfo,
	socketStore,
	useSocketStore,
} from "@/stores/socketStore";
import { useUserStore } from "@/stores/userStore";
import { t } from "@gospeak/i18n";

/** 空成员列表保持同一引用，让 sortedMembers 的 useMemo 真正生效。 */
const NO_MEMBERS: MemberInfo[] = [];

/** Discord 语音频道视图：参与者卡片网格 + 屏幕共享观看条 */
export default function RoomDetail() {
	// 语音会话由常驻 Provider 持有，切到文字频道不会中断通话
	const { selectedRoom, phase, phaseLabel, isJoined, isLoading, error, retry } =
		useVoiceSessionContext();

	const me = useUserStore((s) => s.user);
	const myName = me?.name;

	// 直接派生目标房间的 members 引用：无关房间事件只换 rooms 数组，
	// 这里取到的数组引用不变，sortedMembers 的 useMemo 就不会反复失效。
	const roomMembers = useSocketStore((s) => {
		const domainUUID = socketStore.currentDomainUUID();
		return (
			s.rooms.find(
				(r) =>
					r.name === s.currentRoom &&
					(r.domain_uuid || "") === (domainUUID || ""),
			)?.members ?? NO_MEMBERS
		);
	});

	const sortedMembers = useMemo(
		() =>
			[...roomMembers].sort((a, b) => {
				if (a.identity === myName) return -1;
				if (b.identity === myName) return 1;
				return 0;
			}),
		[roomMembers, myName],
	);

	const containerRef = useRef<HTMLDivElement>(null);
	// 成员操作菜单的展开状态提到父层：同一时刻只允许一个卡片展开菜单。
	const [openMemberMenu, setOpenMemberMenu] = useState<string | null>(null);
	const closeMemberMenu = useCallback(() => setOpenMemberMenu(null), []);
	const toggleMemberMenu = useCallback((identity: string) => {
		setOpenMemberMenu((current) => (current === identity ? null : identity));
	}, []);

	// 共享候选与选中项：成员卡片角标、观看条、切换动作都读这一份
	const {
		sharingIdentities,
		shareEntries,
		activeEntry,
		pendingIdentity,
		switchToShare,
		handleWatchShare,
		exitShareView,
	} = useScreenShareSelection(myName);

	// 密码错时允许重新输入：此前"重试"只是用同一个错误密码再发一次，必然再失败
	const [reenterPassword, setReenterPassword] = useState(false);
	const failedMessage = error
		? localizedApiMessage({ response: { data: { msg: error } } }, error)
		: "";
	const needsPassword = isRoomPasswordError({
		response: { data: { msg: error ?? "" } },
	});

	return (
		<div className="flex h-full w-full min-w-0 flex-col select-none">
			{!selectedRoom ? (
				<div className="text-faint-foreground flex h-full flex-col items-center justify-center gap-2 text-xs">
					<Volume2 size={32} strokeWidth={1.5} />
					<span>{t("请从左侧选择一个房间")}</span>
				</div>
			) : !isJoined ? (
				/* 未加入时状态直接作为面板内容，而不是盖在成员网格上的浮层卡片：
				   房间页此时还没有成员可看，浮层只会多一层阴影和一块背景。 */
				<JoinStatus
					roomName={selectedRoom.name}
					failed={phase === "failed"}
					message={failedMessage || phaseLabel}
					loadingLabel={isLoading ? phaseLabel : t("准备加入...")}
					needsPassword={needsPassword}
					onRetry={retry}
					onReenterPassword={() => setReenterPassword(true)}
				/>
			) : activeEntry ? (
				<ScreenShareStrip
					entry={activeEntry}
					entries={shareEntries}
					pendingIdentity={pendingIdentity}
					members={roomMembers}
					me={me}
					onSwitch={switchToShare}
					onExit={exitShareView}
				/>
			) : (
				<div className="ds-scroll min-h-0 flex-1 overflow-y-auto p-4">
					<div
						className="box-border grid h-full min-h-[180px] w-full place-content-center gap-4"
						style={{
							gridTemplateColumns:
								"repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
						}}
						ref={containerRef}
					>
						{roomMembers.length > 0 ? (
							sortedMembers.map((member) => (
								<MemberCard
									key={member.identity}
									member={member}
									menuOpen={openMemberMenu === member.identity}
									onToggleMenu={toggleMemberMenu}
									onCloseMenu={closeMemberMenu}
									sharing={sharingIdentities.has(member.identity)}
									onWatchShare={handleWatchShare}
									pending={pendingIdentity === member.identity}
								/>
							))
						) : (
							<div className="text-faint-foreground col-span-full flex h-32 items-center justify-center text-xs">
								{t("已连接，等待成员加入")}
							</div>
						)}
					</div>
				</div>
			)}

			{/* 断开统一在左下语音状态条；麦克风/扬声器在左下用户栏，
			    文字聊天在频道标题栏，主区内不再重复放置控制按钮 */}

			{reenterPassword && selectedRoom && (
				<PasswordModal
					room={selectedRoom}
					onClose={() => {
						setReenterPassword(false);
						// 新密码已写入 selectedRoomInfo，重新取 token 才会带上它
						retry();
					}}
				/>
			)}
		</div>
	);
}

/**
 * 加入中的状态视图：房间名 + 进度 / 失败原因 + 重试。
 *
 * 直接铺在房间面板里（0.4.0 的加载样式），不做卡片、不加阴影 —— 它本来就是
 * 这个面板唯一的内容，而不是盖在内容上的对话框。
 */
function JoinStatus({
	roomName,
	failed,
	message,
	loadingLabel,
	needsPassword,
	onRetry,
	onReenterPassword,
}: {
	roomName: string;
	failed: boolean;
	message: string;
	loadingLabel: string;
	needsPassword: boolean;
	onRetry: () => void;
	onReenterPassword: () => void;
}) {
	return (
		<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
			<div className="text-foreground text-lg font-bold">{roomName}</div>
			<AsyncState
				loading={!failed}
				loadingText={loadingLabel}
				skeleton={
					<>
						<Skeleton className="h-7 w-40" />
						<div className="text-muted-foreground text-sm">{loadingLabel}</div>
					</>
				}
				error={failed ? message : null}
				onRetry={onRetry}
				retryText={t("重试")}
			/>
			{/* 密码错误时只点「重试」会继续用旧密码，保留重新输入入口 */}
			{failed && needsPassword && (
				<button
					type="button"
					className="bg-primary text-primary-foreground inline-flex h-9 cursor-pointer items-center rounded-sm px-4 text-sm font-medium hover:opacity-90"
					onClick={onReenterPassword}
				>
					{t("重新输入密码")}
				</button>
			)}
		</div>
	);
}
