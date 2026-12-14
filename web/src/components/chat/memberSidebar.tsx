// biome-ignore-all lint/suspicious/noArrayIndexKey: 骨架占位行数量固定，无业务主键
import { Skeleton } from "@gospeak/components";
import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import Avatar from "@/components/common/avatar";
import { LoadingRegion } from "@/components/common/Skeletons";
import {
	buildRosterRows,
	type RosterMember,
	useMemberRoster,
} from "@/hooks/useMemberRoster";
import { useSocketStore } from "@/stores/socketStore";
import { t } from "@gospeak/i18n";

interface MemberSidebarProps {
	onStartChat: (identity: string, display_name: string, avatar: string) => void;
}

const MemberRow = memo(function MemberRow({
	member,
	selected,
	onSelect,
	loading,
}: {
	member?: RosterMember;
	selected: boolean;
	onSelect?: (member: RosterMember) => void;
	loading?: boolean;
}) {
	if (loading) {
		return (
			<div className="flex w-full items-center gap-2 rounded-md px-2 py-1.5">
				<Skeleton className="size-6 shrink-0 rounded-full" />
				<Skeleton className="h-4 w-24 flex-1" />
			</div>
		);
	}
	if (!member) return null;
	return (
		<button
			type="button"
			className={`hover:bg-muted flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
				member.online ? "" : "text-faint-foreground"
			} ${selected ? "bg-selected" : ""}`}
			data-active={selected || undefined}
			aria-current={selected ? "true" : undefined}
			onClick={() => onSelect?.(member)}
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
			{Array.from({ length: rows }, (_, i) => (
				<MemberRow key={i} loading selected={false} />
			))}
		</>
	);
}

export default function MemberSidebar({ onStartChat }: MemberSidebarProps) {
	const [selectedIdentity, setSelectedIdentity] = useState<string | null>(null);
	const connected = useSocketStore((s) => s.connected);
	const roster = useMemberRoster();

	const hasGroups = roster.online.length > 0 || roster.offline.length > 0;
	const rows = useMemo(
		() => buildRosterRows(roster.online, roster.offline),
		[roster.online, roster.offline],
	);

	const handleClick = useCallback(
		(member: RosterMember) => {
			setSelectedIdentity(member.identity);
			onStartChat(
				member.identity,
				member.display_name || member.name || member.identity,
				member.avatar,
			);
		},
		[onStartChat],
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
		<div className="border-border ml-auto flex h-full w-52 shrink-0 flex-col overflow-hidden border-l">
			<div className="border-border text-muted-foreground flex h-10 items-center border-b px-3 text-xs font-bold">
				{t("成员 (")}
				{roster.total})
			</div>
			<div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-1 py-1">
				{!connected && !hasGroups ? (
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
											selected={row.member.identity === selectedIdentity}
											onSelect={handleClick}
										/>
									)}
								</div>
							);
						})}
					</div>
				) : (
					<div className="text-faint-foreground flex h-20 items-center justify-center text-xs">
						{connected ? t("暂无成员") : t("正在连接服务器，成员列表加载中…")}
					</div>
				)}
			</div>
		</div>
	);
}
