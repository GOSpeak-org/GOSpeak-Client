import { Skeleton } from "@gospeak/components";
import { isRoomPasswordError, localizedApiMessage } from "@gospeak/api-client";
import { Volume2 } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import AsyncState from "@/components/common/AsyncState";
import MemberCard from "@/components/room/components/memberCard";
import PasswordModal from "@/components/room/components/passwordModal";
import ScreenShareStage from "@/components/room/ScreenShareStage";
import StageControlBar from "@/components/room/StageControlBar";
import {
	type ShareEntry,
	useScreenShareSelection,
} from "@/components/room/hooks/useScreenShareSelection";
import { useVoiceSessionContext } from "@/components/room/VoiceSessionProvider";
import {
	type MemberInfo,
	socketStore,
	useSocketStore,
} from "@/stores/socketStore";
import { type UserInfo, useUserStore } from "@/stores/userStore";
import { t } from "@gospeak/i18n";

/** 空成员列表保持同一引用，让 sortedMembers 的 useMemo 真正生效。 */
const NO_MEMBERS: MemberInfo[] = [];

/** 共享者的显示信息：本人优先本机资料，远端回落到成员快照。 */
function sharerInfo(
	entry: ShareEntry,
	members: MemberInfo[],
	me: UserInfo | null,
) {
	if (entry.isLocal) {
		return {
			displayName: me?.display_name || me?.name || t("我"),
			avatar: me?.avatar,
		};
	}
	const member = members.find((item) => item.identity === entry.identity);
	return {
		displayName: member?.display_name || member?.name || entry.identity,
		avatar: member?.avatar,
	};
}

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

	const memberCard = (member: MemberInfo, compact = false) => (
		<MemberCard
			key={member.identity}
			member={member}
			compact={compact}
			menuOpen={openMemberMenu === member.identity}
			onToggleMenu={toggleMemberMenu}
			onCloseMenu={closeMemberMenu}
			sharing={sharingIdentities.has(member.identity)}
			onWatchShare={handleWatchShare}
			pending={pendingIdentity === member.identity}
		/>
	);

	// 房间级控制（共享 / 断开）只渲染一份：共享时贴右下，普通舞台时随成员卡成组吸底
	const controlBar = isJoined && (
		<StageControlBar
			side={activeEntry ? "right" : "center"}
			volumeTarget={
				activeEntry && !activeEntry.isLocal
					? {
							identity: activeEntry.identity,
							displayName: sharerInfo(activeEntry, roomMembers, me).displayName,
						}
					: undefined
			}
		/>
	);

	return (
		<div className="relative flex h-full w-full min-w-0 flex-col select-none">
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
				<>
					<ScreenShareStage
						active={{
							key: activeEntry.key,
							isLocal: activeEntry.isLocal,
							track: activeEntry.track,
							displayName: sharerInfo(activeEntry, roomMembers, me).displayName,
						}}
						targets={shareEntries.map((item) => ({
							key: item.key,
							identity: item.identity,
							...sharerInfo(item, roomMembers, me),
						}))}
						pendingIdentity={pendingIdentity}
						onSwitch={switchToShare}
						onExit={exitShareView}
						rail={
							<aside className="flex w-52 shrink-0 flex-col gap-1.5">
								<div className="text-muted-foreground text-2xs font-bold">
									{t("成员 · {{p0}}", { p0: roomMembers.length })}
								</div>
								<div className="ds-scroll flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
									{sortedMembers.map((member) => memberCard(member, true))}
								</div>
							</aside>
						}
					/>
					{controlBar}
				</>
			) : (
				<div className="ds-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
					{/* 成员卡与底部控制胶囊成组居中：m-auto 在内容超出时自动归零，从顶部开始滚动；
					    列宽封顶 360px，避免单人时 16:9 卡片被拉满整列、头像与渐变留白比例失衡；
					    胶囊 sticky 吸底，成员多时仍始终可点。 */}
					<div className="m-auto flex w-full flex-col items-center gap-6">
						<div
							className="box-border grid w-full gap-4"
							style={{
								gridTemplateColumns:
									"repeat(auto-fit, minmax(min(100%, 240px), 360px))",
								justifyContent: "center",
							}}
							ref={containerRef}
						>
							{roomMembers.length > 0 ? (
								sortedMembers.map((member) => memberCard(member))
							) : (
								<div className="text-faint-foreground col-span-full flex h-32 items-center justify-center text-xs">
									{t("已连接，等待成员加入")}
								</div>
							)}
						</div>
						{controlBar}
					</div>
				</div>
			)}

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
