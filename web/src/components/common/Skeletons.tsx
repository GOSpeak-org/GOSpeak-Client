import { Skeleton } from "@gospeak/components";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "@gospeak/i18n";

/** 加载区域的语义外壳：role=status + sr-only 文案，骨架块自身对读屏隐藏。 */
export function LoadingRegion({
	label = t("加载中"),
	className,
	children,
}: {
	label?: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<div
			role="status"
			aria-live="polite"
			aria-busy="true"
			aria-label={label}
			className={`h-full w-full ${className ?? ""}`}
		>
			<span className="sr-only">{label}</span>
			{children}
		</div>
	);
}

/**
 * 应用级启动等待动画：路由 beforeLoad / chunk 加载时居中显示。
 * 桌面端标题栏高度由 --mygo-titlebar-height 扣掉，转圈始终落在可视区正中。
 */
export function AppLoadingSpinner() {
	return (
		<div
			role="status"
			aria-label={t("正在加载")}
			className="flex min-h-[calc(100dvh-var(--mygo-titlebar-height,0px))] w-full items-center justify-center"
		>
			<LoaderCircle className="text-primary size-8 animate-spin" />
			<span className="sr-only">{t("正在加载")}</span>
		</div>
	);
}

/** 整页骨架：Suspense fallback，保留既有 aria-label 契约。 */
export function SkeletonPage() {
	return (
		<LoadingRegion label={t("页面加载中")} className="h-full p-4">
			<div className="flex h-full w-full flex-col gap-3">
				<Skeleton className="h-6 w-40" />
				<Skeleton className="h-24 w-full rounded-lg" />
				<Skeleton className="h-24 w-full rounded-lg" />
				<div className="flex gap-3">
					<Skeleton className="h-16 flex-1 rounded-lg" />
					<Skeleton className="h-16 flex-1 rounded-lg" />
				</div>
			</div>
		</LoadingRegion>
	);
}
