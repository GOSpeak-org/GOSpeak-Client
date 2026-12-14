// biome-ignore-all lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
import { Skeleton } from "@gospeak/components";
import { useVirtualizer } from "@tanstack/react-virtual";
import { MicOff } from "lucide-react";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import Avatar from "@/components/common/avatar";
import { LoadingRegion } from "@/components/common/Skeletons";
import {
	buildRosterRows,
	type RosterMember,
	useMemberRoster,
} from "@/hooks/useMemberRoster";
import { useSocketStore } from "@/stores/socketStore";
import MemberActionsMenu from "./memberActionsMenu";
import UserInfoPopover from "./userInfoPopover";
import { t } from "@gospeak/i18n";

// ---------- MemberListItem ----------
interface MemberItemProps {
	member?: RosterMember;
	loading?: boolean;
	onSelect: (member: RosterMember, x: number, y: number) => void;
	isSelected: boolean;
	onContextMenu: (member: RosterMember, x: number, y: number) => void;
}

const MemberListItem = memo(function MemberListItem(props: MemberItemProps) {
	if (props.loading) {
		return (
			<div className="flex w-full items-center gap-1 rounded-md px-2 py-1.5">
				<div className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left">
					<Skeleton className="size-6 shrink-0 rounded-full" />
					<Skeleton className="h-4 w-24 flex-1" />
				</div>
			</div>
		);
	}
	const member = props.member;
	if (!member) return null;
	const displayName = member.display_name || member.identity;

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: 成员行的右键菜单是辅助交互，不改变元素语义
		<div
			className={`group flex w-full items-center gap-1 rounded-md px-2 py-1.5 ${
				props.isSelected ? "bg-selected" : "hover:bg-muted"
			} ${member.online ? "" : "text-faint-foreground"}`}
			onContextMenu={(e) => {
				e.preventDefault();
				e.stopPropagation();
				props.onContextMenu(member, e.clientX, e.clientY);
			}}
		>
			<button
				type="button"
				className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
				onClick={(e) => {
					const rect = e.currentTarget.getBoundingClientRect();
					const x = e.detail === 0 ? rect.right : e.clientX;
					const y = e.detail === 0 ? rect.bottom : e.clientY;
					props.onSelect(member, x, y);
				}}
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
					{displayName}
				</span>
				{member.online && (member.is_mic_muted || member.is_muted) && (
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
		</div>
	);
});

/** 骨架成员行复用真实 MemberListItem 的布局。 */
function MemberSkeletonRows({ rows }: { rows: number }) {
	return (
		<>
			{Array.from({ length: rows }, (_, i) => (
				<MemberListItem
					key={i}
					loading
					isSelected={false}
					onSelect={() => {}}
					onContextMenu={() => {}}
				/>
			))}
		</>
	);
}

// ---------- MemberSidebar ----------
export default function MemberSidebar({
	fullWidth = false,
}: {
	fullWidth?: boolean;
}) {
	const [selected, setSelected] = useState<{
		identity: string;
		x: number;
		y: number;
		member: RosterMember;
	} | null>(null);
	const [contextMenu, setContextMenu] = useState<{
		member: RosterMember;
		x: number;
		y: number;
	} | null>(null);

	const closePopover = useCallback(() => setSelected(null), []);

	const handleSelect = useCallback(
		(member: RosterMember, x: number, y: number) => {
			setSelected((prev) =>
				prev?.identity === member.identity
					? null
					: { identity: member.identity, x, y, member },
			);
		},
		[],
	);

	const handleContextMenu = useCallback(
		(member: RosterMember, x: number, y: number) => {
			setSelected(null);
			setContextMenu({ member, x, y });
		},
		[],
	);

	const roster = useMemberRoster();
	const currentRoom = useSocketStore((s) => s.currentRoom);
	const hasGroups = roster.online.length > 0 || roster.offline.length > 0;
	const rows = useMemo(
		() => buildRosterRows(roster.online, roster.offline),
		[roster.online, roster.offline],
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

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: 面板禁用原生右键菜单，仅阻止默认行为
		<div
			className={`relative flex h-full flex-col overflow-hidden shrink-0 ${
				fullWidth ? "w-full border-0" : "border-border w-52 border-l"
			}`}
			onContextMenu={(e) => e.preventDefault()}
		>
			<div className="border-border text-muted-foreground flex h-10 items-center border-b px-3 text-xs font-bold">
				{t("成员 (")}
				{roster.total})
			</div>

			<div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
				{roster.loading && !hasGroups ? (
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
										<MemberListItem
											member={row.member}
											onSelect={handleSelect}
											isSelected={selected?.identity === row.member.identity}
											onContextMenu={handleContextMenu}
										/>
									)}
								</div>
							);
						})}
					</div>
				) : (
					<div className="text-faint-foreground flex h-20 items-center justify-center text-xs">
						{t("暂无成员")}
					</div>
				)}
			</div>
			{selected && (
				<UserInfoPopover
					identity={selected.identity}
					pos={{ x: selected.x, y: selected.y }}
					onClose={closePopover}
					initialMember={selected.member}
				/>
			)}
			{contextMenu && currentRoom && (
				<MemberActionsMenu
					userUUID={contextMenu.member.user_uuid}
					displayName={
						contextMenu.member.display_name || contextMenu.member.identity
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
