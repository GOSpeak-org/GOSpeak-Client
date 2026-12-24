import type { RemoteVideoTrackLike } from "@gospeak/sfu-client/types";
import { cn } from "@gospeak/components";
import type { ReactNode } from "react";
import Avatar from "@/components/common/avatar";
import ScreenSharePlayer from "./ScreenSharePlayer";
import { t } from "@gospeak/i18n";

/** 可切换的共享目标：显示名与头像由房间层解析，舞台只负责排布。 */
interface ShareTarget {
	key: string;
	identity: string;
	displayName: string;
	avatar?: string;
}

interface ScreenShareStageProps {
	/** 主画面正在播放的共享 */
	active: {
		key: string;
		isLocal: boolean;
		track: RemoteVideoTrackLike;
		displayName: string;
	};
	/** 可切换的共享（含当前项）；多于一项才出现切换条 */
	targets: ShareTarget[];
	/** 正在订阅的共享者：目标按钮置灰并显示进度 */
	pendingIdentity: string | null;
	onSwitch: (identity: string, key: string) => void;
	onExit: () => void;
	/** 右侧成员列：成员卡的全部交互由房间层持有，这里只给位置 */
	rail?: ReactNode;
}

/**
 * 共享屏幕舞台：主画面 + 右侧成员列。
 *
 * 与改造前的区别只在排布：以前观看共享会把整个成员网格换掉（看共享就看不到人），
 * 现在画面与成员卡同屏，成员卡压成缩略档后复用同一个 MemberCard。
 * track 订阅、切换与退出的时机全部留在 useScreenShareSelection，这里不持有状态。
 */
export default function ScreenShareStage({
	active,
	targets,
	pendingIdentity,
	onSwitch,
	onExit,
	rail,
}: ScreenShareStageProps) {
	return (
		<div className="flex min-h-0 flex-1 gap-3 p-3">
			<div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
				<ScreenSharePlayer
					track={active.track}
					label={
						active.isLocal
							? t("你正在共享屏幕")
							: t("{{p0}} 正在共享屏幕", { p0: active.displayName })
					}
					onExit={onExit}
					exitLabel={active.isLocal ? t("退出预览") : t("退出共享")}
				/>

				{targets.length > 1 && (
					<div className="bg-popover border-border absolute bottom-3 left-3 flex max-w-[calc(100%-170px)] gap-1 overflow-x-auto rounded-full border p-1">
						{targets.map((target) => {
							const isActive = target.key === active.key;
							const pending = pendingIdentity === target.identity;
							// 订阅中禁用整条：只禁用被点的那一个，其余目标仍可点，
							// 两次 switchToShare 并发会互相覆盖 pending 与主画面。
							const switching = pendingIdentity !== null;
							return (
								<button
									key={target.key}
									type="button"
									disabled={switching}
									aria-label={t("切换到 {{p0}} 的共享", {
										p0: target.displayName,
									})}
									aria-pressed={isActive}
									className={cn(
										"flex shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-2 py-1 text-xs transition-colors disabled:cursor-default disabled:opacity-60",
										isActive
											? "bg-selected text-foreground"
											: "text-muted-foreground hover:bg-muted hover:text-foreground",
									)}
									onClick={() => onSwitch(target.identity, target.key)}
								>
									<Avatar
										src={target.avatar}
										name={target.displayName}
										className="size-5"
										textClass="text-2xs"
									/>
									<span className="max-w-24 truncate">
										{pending ? t("正在订阅...") : target.displayName}
									</span>
								</button>
							);
						})}
					</div>
				)}
			</div>

			{rail}
		</div>
	);
}
