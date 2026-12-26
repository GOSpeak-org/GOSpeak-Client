import { Skeleton } from "@gospeak/components";
import { useVirtualizer } from "@tanstack/react-virtual";
import { MicOff } from "lucide-react";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import Avatar from "@/components/common/avatar";
import { LoadingRegion } from "@/components/common/Skeletons";
import MemberActionsMenu from "@/components/room/components/memberActionsMenu";
import UserInfoPopover from "@/components/room/components/userInfoPopover";
import {
	buildRosterRows,
	type RosterMember,
	useMemberRoster,
} from "@/hooks/useMemberRoster";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
import { domainStore, useDomainStore } from "@/stores/domainStore";
import { useSocketStore } from "@/stores/socketStore";
import { t } from "@gospeak/i18n";

type MemberInteraction = { member: RosterMember; x: number; y: number };

interface BaseProps {
	/** 占满父容器（移动端成员页）；默认固定 208px 侧栏。 */
	fullWidth?: boolean;
}

export type MemberSidebarProps =
	| (BaseProps & {
			mode: "chat";
			/** 聊天页：点击成员后发起私聊。 */
			onStartChat: (
				identity: string,
				displayName: string,
				avatar: string,
			) => void;
	  })
	| (BaseProps & {
			mode: "room";
	  });

interface MemberRowProps {
	member?: RosterMember;
	selected: boolean;
	loading?: boolean;
	showMuteState: boolean;
	onSelect: (member: RosterMember, x: number, y: number) => void;
	onContextMenu?: (member: RosterMember, x: number, y: number) => void;
}

const MemberRow = memo(function MemberRow({
	member,
	selected,
	loading,
	showMuteState,
	onSelect,
	onContextMenu,
}: MemberRowProps) {
	if (loading) {
		return (
			<div className="flex w-full items-center gap-1 rounded-md px-2 py-1.5">
				<div className="flex min-w-0 flex-1 items-center gap-2">
					<Skeleton className="size-6 shrink-0 rounded-full" />
					<Skeleton className="h-4 w-24 flex-1" />
				</div>
			</div>
		);
	}
	if (!member) return null;

	return (
		<button
			type="button"
			className={`group hover:bg-muted flex w-full cursor-pointer items-center gap-1 rounded-md px-2 py-1.5 text-left transition-colors ${
				selected ? "bg-selected" : ""
			} ${member.online ? "" : "text-faint-foreground"}`}
			data-active={selected || undefined}
			aria-current={selected ? "true" : undefined}
			onClick={(event) => {
				const rect = event.currentTarget.getBoundingClientRect();
				const x = event.detail === 0 ? rect.right : event.clientX;
				const y = event.detail === 0 ? rect.bottom : event.clientY;
				onSelect(member, x, y);
			}}
			onContextMenu={
				onContextMenu
					? (event) => {
							event.preventDefault();
							event.stopPropagation();
							onContextMenu(member, event.clientX, event.clientY);
						}
					: undefined
			}
		>
			<span className="relative shrink-0">
				<Avatar
					className="size-6"
					textClass="text-2xs"
					src={member.avatar}
					name={member.display_name || member.name || member.identity}
				/>
				<span
					className={`border-card absolute -right-0.5 -bottom-0.5 size-2 rounded-full border ${
						member.online ? "bg-success" : "bg-faint-foreground"
					}`}
					aria-hidden="true"
				/>
			</span>
			<span className="flex-1 truncate text-xs font-medium">
				{member.display_name || member.name || member.identity}
			</span>
			{showMuteState &&
				member.online &&
				(member.is_mic_muted || member.is_muted) && (
					<MicOff size={12} className="text-faint-foreground shrink-0" />
				)}
			{member.is_me && (
				<span className="text-faint-foreground text-2xs">{t("你")}</span>
			)}
			{!member.online && (
				<span className="text-faint-foreground text-2xs shrink-0">
					{t("离线")}
				</span>
			)}
		</button>
	);
});

/** 骨架成员行复用真实 MemberRow 的布局。 */
function MemberSkeletonRows({ rows }: { rows: number }) {
	return (
		<>
			{Array.from({ length: rows }, (_, index) => (
				<MemberRow
					// biome-ignore lint/suspicious/noArrayIndexKey: 固定数量的骨架占位行，无业务主键
					key={`skeleton-${index}`}
					loading
					selected={false}
					showMuteState={false}
					onSelect={() => {}}
				/>
			))}
		</>
	);
}

/**
 * 成员侧栏（聊天页 / 房间共用）。
 *
 * 两个入口只共享「成员列表」本身；交互按 mode 保留各自行为：
 * - chat：点击成员选中并回调 onStartChat，不弹资料卡与成员管理菜单；
 * - room：点击展开成员资料卡，右键打开成员管理菜单（需要当前房间）。
 *
 * 数据获取与虚拟滚动只有这一份实现，避免两套列表行为漂移。
 */
export default function MemberSidebar(props: MemberSidebarProps) {
	const { mode, fullWidth = false } = props;
	const chatMode = mode === "chat";
	const onStartChat = mode === "chat" ? props.onStartChat : undefined;

	const [selected, setSelected] = useState<MemberInteraction | null>(null);
	const [contextMenu, setContextMenu] = useState<MemberInteraction | null>(
		null,
	);

	const connected = useSocketStore((s) => s.connected);
	const currentRoom = useSocketStore((s) => s.currentRoom);
	const roster = useMemberRoster();
	const myDomainDetails = useDomainStore((s) => s.myDomainDetails);
	const activeDomainUUID = useDomainStore((s) => s.currentDomainUUID);
	// 与 useMemberRoster 的回退顺序一致：无 last domain 时取第一个已加入域。
	const domainUUID = activeDomainUUID ?? myDomainDetails[0]?.uuid ?? null;
	const showDomainPicker = chatMode && myDomainDetails.length > 1;

	// 聊天模式此前只看连接态：冷启动时域尚未解析完、成员请求在途也会先闪一下「暂无成员」。
	// 现在聊天模式同样尊重 roster.loading，等成员真正回来（或确认失败/为空）再定稿。
	const loading = chatMode ? !connected || roster.loading : roster.loading;
	const hasGroups = roster.online.length > 0 || roster.offline.length > 0;
	const rows = useMemo(
		() => buildRosterRows(roster.online, roster.offline),
		[roster.online, roster.offline],
	);

	const handleSelect = useCallback(
		(member: RosterMember, x: number, y: number) => {
			if (chatMode) {
				setSelected({ member, x, y });
				onStartChat?.(
					member.identity,
					member.display_name || member.name || member.identity,
					member.avatar,
				);
				return;
			}
			setSelected((prev) =>
				prev?.member.identity === member.identity ? null : { member, x, y },
			);
		},
		[chatMode, onStartChat],
	);

	const handleContextMenu = useCallback(
		(member: RosterMember, x: number, y: number) => {
			setSelected(null);
			setContextMenu({ member, x, y });
		},
		[],
	);

	const scrollRef = useRef<HTMLDivElement>(null);
	const virtualizer = useVirtualizer({
		count: hasGroups ? rows.length : 0,
		getScrollElement: () => scrollRef.current,
		estimateSize: (index) => (rows[index]?.kind === "member" ? 34 : 24),
		overscan: 8,
		getItemKey: (index) => {
			const row = rows[index];
			if (!row) return index;
			if (row.kind === "member") return `member:${row.member.identity}`;
			return `${row.kind}:${row.kind === "group" ? row.title : row.text}`;
		},
	});

	const emptyText = chatMode
		? connected
			? t("暂无成员")
			: t("正在连接服务器，成员列表加载中…")
		: t("暂无成员");

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: 面板禁用原生右键菜单，仅阻止默认行为
		<div
			className={`relative flex h-full shrink-0 flex-col overflow-hidden ${
				// 桌面成员栏是独立卡片（聊天页与域工作区共用同一套卡片外壳）
				fullWidth
					? "w-full border-0"
					: "border-border bg-card w-52 rounded-xl border shadow-sm"
			}`}
			onContextMenu={chatMode ? undefined : (event) => event.preventDefault()}
		>
			<div className={`${cardHeaderClass} text-muted-foreground px-3`}>
				{chatMode ? t("域成员 (") : t("成员 (")}
				{roster.total})
				{showDomainPicker && (
					<select
						aria-label={t("选择成员所属域")}
						className="border-border bg-card text-foreground ml-auto min-w-0 max-w-[92px] cursor-pointer rounded-sm border px-1 py-1 text-2xs font-medium"
						value={domainUUID ?? ""}
						onChange={(e) => domainStore.setCurrentDomain(e.target.value)}
					>
						{myDomainDetails.map((d) => (
							<option key={d.uuid} value={d.uuid}>
								{d.name}
							</option>
						))}
					</select>
				)}
			</div>

			<div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
				{loading && !hasGroups ? (
					<LoadingRegion label={t("正在加载成员")}>
						<MemberSkeletonRows rows={6} />
					</LoadingRegion>
				) : hasGroups ? (
					<div
						className="relative w-full"
						style={{ height: virtualizer.getTotalSize() }}
					>
						{virtualizer.getVirtualItems().map((virtualRow) => {
							const row = rows[virtualRow.index];
							if (!row) return null;
							return (
								<div
									key={virtualRow.key}
									data-index={virtualRow.index}
									ref={virtualizer.measureElement}
									className="absolute top-0 left-0 w-full"
									style={{ transform: `translateY(${virtualRow.start}px)` }}
								>
									{row.kind === "group" ? (
										<div className="text-faint-foreground flex items-center gap-1 px-2 py-1 text-2xs font-bold">
											<span>{row.title}</span>
											<span>— {row.count}</span>
										</div>
									) : row.kind === "hint" ? (
										<div className="text-faint-foreground px-2 py-1 text-2xs">
											{row.text}
										</div>
									) : (
										<MemberRow
											member={row.member}
											selected={
												selected?.member.identity === row.member.identity
											}
											showMuteState={!chatMode}
											onSelect={handleSelect}
											onContextMenu={chatMode ? undefined : handleContextMenu}
										/>
									)}
								</div>
							);
						})}
					</div>
				) : (
					<div className="text-faint-foreground flex h-20 items-center justify-center text-xs">
						{emptyText}
					</div>
				)}
			</div>
			{!chatMode && selected && (
				<UserInfoPopover
					identity={selected.member.identity}
					pos={{ x: selected.x, y: selected.y }}
					onClose={() => setSelected(null)}
					initialMember={selected.member}
				/>
			)}
			{!chatMode && contextMenu && currentRoom && (
				<MemberActionsMenu
					userUUID={contextMenu.member.user_uuid}
					displayName={
						contextMenu.member.display_name ||
						contextMenu.member.name ||
						contextMenu.member.identity
					}
					isSelf={contextMenu.member.is_me}
					room={currentRoom}
					pos={{ x: contextMenu.x, y: contextMenu.y }}
					onClose={() => setContextMenu(null)}
				/>
			)}
		</div>
	);
}
