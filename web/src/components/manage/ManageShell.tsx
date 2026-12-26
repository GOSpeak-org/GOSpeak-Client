import { Skeleton } from "@gospeak/components";
import type { ReactNode } from "react";
import { LoadingRegion } from "@/components/common/Skeletons";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
import { t } from "@gospeak/i18n";

/** 管理页主卡片：与语音域主区同规格（圆角卡片 + 44px 标题栏），自身滚动 */
export function ManagePage({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`border-border bg-card h-full min-h-0 w-full min-w-0 overflow-y-auto rounded-xl border shadow-sm ${className ?? ""}`}
		>
			{children}
		</div>
	);
}

/** 页内加载占位：骨架屏而非 spinner，保留页头时使用，避免整页闪白与高度跳变。 */
export function ManageLoading({
	className,
	label,
}: {
	className?: string;
	label?: string;
}) {
	return (
		<LoadingRegion
			label={label ?? t("加载中")}
			className={`py-2 ${className ?? ""}`}
		>
			<div className="flex flex-col gap-3">
				<Skeleton className="h-5 w-40" />
				<Skeleton className="h-24 w-full rounded-lg" />
				<Skeleton className="h-24 w-full rounded-lg" />
			</div>
		</LoadingRegion>
	);
}

/** 卡片标题栏：图标 + 标题 + 副标题 + 右侧操作，与其他卡片 44px 标题栏齐平 */
export function ManageHeader({
	icon,
	title,
	description,
	actions,
}: {
	icon?: ReactNode;
	title: string;
	description?: string;
	actions?: ReactNode;
}) {
	return (
		<div
			className={`${cardHeaderClass} bg-card sticky top-0 z-10 gap-2.5 px-4 md:px-5`}
		>
			{icon && <span className="text-muted-foreground shrink-0">{icon}</span>}
			<span className="truncate">{title}</span>
			{description && (
				<span className="text-muted-foreground hidden truncate text-xs font-normal sm:inline">
					{description}
				</span>
			)}
			{actions && (
				<div className="ml-auto flex shrink-0 items-center gap-2">
					{actions}
				</div>
			)}
		</div>
	);
}

/** 主卡片内分区：44px 标题栏与内容，不再嵌套独立卡片 */
export function ManageSection({
	title,
	description,
	actions,
	children,
	className,
	bodyClass,
	padded = true,
}: {
	title?: string;
	description?: string;
	actions?: ReactNode;
	children?: ReactNode;
	className?: string;
	bodyClass?: string;
	padded?: boolean;
}) {
	return (
		<section className={`flex min-h-0 flex-col ${className ?? ""}`}>
			{(title || actions) && (
				<div
					className={`${cardHeaderClass} gap-2.5 px-4 md:px-5 ${!children ? "border-b-0" : ""}`}
				>
					<div className="flex min-w-0 items-baseline gap-2">
						{title && <span className="truncate">{title}</span>}
						{description && (
							<span className="text-muted-foreground hidden truncate text-xs font-normal sm:inline">
								{description}
							</span>
						)}
					</div>
					{actions && (
						<div className="ml-auto flex shrink-0 items-center gap-2">
							{actions}
						</div>
					)}
				</div>
			)}
			<div
				className={`min-h-0 flex-1 ${padded ? "p-4 md:p-5" : ""} ${bodyClass ?? ""}`}
			>
				{children}
			</div>
		</section>
	);
}

/** 中性提示条 */
export function ManageNotice({
	children,
	tone = "neutral",
	icon,
}: {
	children: ReactNode;
	tone?: "neutral" | "warning" | "info";
	icon?: ReactNode;
}) {
	const toneClass =
		tone === "warning"
			? "border-warning/20 bg-warning/10"
			: tone === "info"
				? "border-border bg-muted/40"
				: "border-border bg-card shadow-sm";
	return (
		<div
			className={`text-muted-foreground flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${toneClass}`}
		>
			{icon && (
				<span className="text-faint-foreground mt-0.5 shrink-0">{icon}</span>
			)}
			<div className="min-w-0 flex-1">{children}</div>
		</div>
	);
}

/** 统一白底标签，不做颜色区分 */
export function ManageTag({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<span
			className={`border-border bg-card text-muted-foreground inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${className ?? ""}`}
		>
			{children}
		</span>
	);
}

/** 表格头统一样式 */
export const manageTableHeadClass =
	"border-border bg-muted/50 text-muted-foreground border-b text-xs font-semibold tracking-wide";

export const manageTableRowClass =
	"border-border text-foreground hover:bg-muted/40 border-b";

/** 表格 / 骨架 / 空态 / 分页四件套的统一下沉出口。 */
export {
	ManageEmpty,
	ManagePagination,
	ManageSkeletonRegion,
	ManageSkeletonTable,
} from "./ManageTable";
