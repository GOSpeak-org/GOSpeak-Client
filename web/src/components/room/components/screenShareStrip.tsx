import { clsx } from "clsx";
import { LogOut } from "lucide-react";
import Avatar from "@/components/common/avatar";
import type { MemberInfo } from "@/stores/socketStore";
import type { UserInfo } from "@/stores/userStore";
import ScreenShareView from "../ScreenShareView";
import type { ShareEntry } from "../hooks/useScreenShareSelection";
import { t } from "@gospeak/i18n";

interface ScreenShareStripProps {
	/** 主画面正在播放的共享 */
	entry: ShareEntry;
	/** 可切换的共享（含当前项）；多于一项才出现切换行 */
	entries: ShareEntry[];
	/** 正在订阅的共享者，对应按钮置灰并显示进度 */
	pendingIdentity: string | null;
	/** identity → 头像 / 显示名的解析来源 */
	members: MemberInfo[];
	/** 本人的共享名与头像取自本机资料，成员快照可能还没带上自己 */
	me: UserInfo | null;
	onSwitch: (identity: string, key: string) => void;
	onExit: () => void;
}

/** 共享者的显示名与成员快照：本人优先用本机资料，远端回落到成员信息。 */
function resolveSharer(
	entry: ShareEntry,
	members: MemberInfo[],
	me: UserInfo | null,
) {
	if (entry.isLocal) {
		return {
			member: undefined,
			displayName: me?.display_name || me?.name || t("我"),
		};
	}
	const member = members.find((item) => item.identity === entry.identity);
	return {
		member,
		displayName: member?.display_name || member?.name || entry.identity,
	};
}

/**
 * 屏幕共享观看条：主画面 + 退出入口 + 多人共享时的切换行。
 *
 * 这里只负责呈现，选中谁、何时切换由 useScreenShareSelection 持有 ——
 * 成员网格里的共享角标与这条观看条必须对应同一份选择状态。
 */
export default function ScreenShareStrip({
	entry,
	entries,
	pendingIdentity,
	members,
	me,
	onSwitch,
	onExit,
}: ScreenShareStripProps) {
	const activeSharer = resolveSharer(entry, members, me);

	return (
		<div className="bg-sunken flex min-h-0 flex-1 flex-col p-3">
			<div className="relative flex min-h-0 flex-1 items-center justify-center">
				<ScreenShareView track={entry.track} className="rounded-lg" />
				<div className="bg-card border-border text-foreground absolute top-3 left-3 rounded-md border px-2 py-1 text-xs shadow-sm">
					{entry.isLocal
						? t("你正在共享屏幕")
						: t("{{p0}} 正在共享屏幕", { p0: activeSharer.displayName })}
				</div>
			</div>
			<div className="mt-3 flex shrink-0 justify-end">
				<button
					type="button"
					className="bg-card border-border text-foreground hover:bg-muted flex cursor-pointer items-center gap-1.5 rounded-sm border px-3 py-1.5 text-sm transition-colors"
					onClick={onExit}
				>
					<LogOut size={14} />
					<span>{entry.isLocal ? t("退出预览") : t("退出共享")}</span>
				</button>
			</div>
			{entries.length > 1 && (
				<div className="ds-scroll mt-3 flex shrink-0 gap-2 overflow-x-auto">
					{entries.map((item) => {
						const sharer = resolveSharer(item, members, me);
						const active = item.key === entry.key;
						const pending = pendingIdentity === item.identity;
						return (
							<button
								key={item.key}
								type="button"
								disabled={pending}
								aria-label={t("切换到 {{p0}} 的共享", {
									p0: sharer.displayName,
								})}
								aria-pressed={active}
								className={clsx(
									"bg-card border-border text-foreground flex shrink-0 cursor-pointer items-center gap-2 rounded-sm border px-2 py-1.5 text-sm transition-colors disabled:cursor-default disabled:opacity-80",
									active ? "bg-selected" : "hover:bg-muted",
								)}
								onClick={() => onSwitch(item.identity, item.key)}
							>
								<Avatar
									src={item.isLocal ? me?.avatar : sharer.member?.avatar}
									name={sharer.displayName}
									className="size-6"
									textClass="text-2xs"
								/>
								<span className="max-w-24 truncate">
									{pending ? t("正在订阅...") : sharer.displayName}
								</span>
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}
