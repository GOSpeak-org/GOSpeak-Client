import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@gospeak/components";
import type { ReactNode } from "react";
import { t } from "@gospeak/i18n";

/** 空态容器：class 与管理页既有空态逐字一致，视觉回归基线依赖该字符串。 */
export function ManageEmpty({ children }: { children: ReactNode }) {
	return (
		<div className="border-border bg-muted/40 text-faint-foreground m-4 rounded-lg border border-dashed py-10 text-center text-sm">
			{children}
		</div>
	);
}

/**
 * 骨架区块外壳：加载态补 status 语义与 sr-only 文案，非加载态只输出 className。
 * className 由调用方逐字传入，避免改写既有 DOM / 视觉基线。
 */
export function ManageSkeletonRegion({
	label,
	ariaLabel,
	className,
	children,
}: {
	label?: string;
	ariaLabel?: string;
	className?: string;
	children: ReactNode;
}) {
	if (!label) {
		return <div className={className}>{children}</div>;
	}
	return (
		<div
			role="status"
			aria-live="polite"
			aria-busy="true"
			className={className}
			aria-label={ariaLabel}
		>
			<span className="sr-only">{label}</span>
			{children}
		</div>
	);
}

/** 统一骨架表格：表头/占位行由调用方传入，复用 manageTableHeadClass / manageTableRowClass。 */
export function ManageSkeletonTable({
	label,
	ariaLabel,
	head,
	children,
}: {
	label: string;
	ariaLabel?: string;
	head: ReactNode;
	children: ReactNode;
}) {
	return (
		<ManageSkeletonRegion
			label={label}
			ariaLabel={ariaLabel}
			className="overflow-x-auto"
		>
			<table className="w-full min-w-max text-sm">
				<thead>{head}</thead>
				<tbody>{children}</tbody>
			</table>
		</ManageSkeletonRegion>
	);
}

/** 可选每页条数。上限 100 与服务端分页上限一致，超出会被服务端截断。 */
export const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;

/**
 * 统一分页：按钮样式与 users 管理页一致，文案为「第 x / y 页」（传 total 时追加「共 N 条」）。
 *
 * 每页条数默认由调用方决定；传入 pageSize + onPageSizeChange 时才渲染页大小选择器，
 * 避免不需要切换的列表多出一个控件。
 */
export function ManagePagination({
	page,
	totalPages,
	total,
	totalUnit = t("条"),
	pageSize,
	pageSizeOptions = PAGE_SIZE_OPTIONS,
	onPageChange,
	onPageSizeChange,
}: {
	page: number;
	totalPages: number;
	/** 可选总数：需要保留「共 N 条」文案的列表传值。 */
	total?: number;
	/** 总数单位，如「人」。 */
	totalUnit?: string;
	/** 当前每页条数；与 onPageSizeChange 同时提供才渲染选择器。 */
	pageSize?: number;
	pageSizeOptions?: readonly number[];
	onPageChange: (page: number) => void;
	onPageSizeChange?: (size: number) => void;
}) {
	const pageBtnClass =
		"hover:bg-muted inline-flex h-7 max-md:min-h-11 cursor-pointer items-center rounded-sm px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50";
	return (
		<div className="border-border flex items-center justify-between gap-3 border-t px-4 py-3">
			<span className="text-faint-foreground text-xs">
				{t("第 {{page}} / {{totalPages}} 页", { page, totalPages })}
				{total !== undefined &&
					t("，共 {{total}} {{totalUnit}}", { total, totalUnit })}
			</span>
			<div className="flex items-center gap-1.5">
				{pageSize !== undefined && onPageSizeChange && (
					<Select
						value={String(pageSize)}
						onValueChange={(value) => onPageSizeChange(Number(value))}
					>
						<SelectTrigger
							className="h-7 w-auto gap-1 px-2 text-xs max-md:min-h-11"
							aria-label={t("每页条数")}
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{pageSizeOptions.map((size) => (
								<SelectItem key={size} value={String(size)}>
									{t("每页")}
									{size} {t("条")}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				)}
				<button
					type="button"
					className={pageBtnClass}
					disabled={page <= 1}
					onClick={() => onPageChange(page - 1)}
				>
					{t("上一页")}
				</button>
				<button
					type="button"
					className={pageBtnClass}
					disabled={page >= totalPages}
					onClick={() => onPageChange(page + 1)}
				>
					{t("下一页")}
				</button>
			</div>
		</div>
	);
}
