/**
 * 异步视图的通用状态推导：loading → error → empty → ready-with-error/ready。
 *
 * 表格 / 预览卡片此前各写一份同构函数，新增错误态时已出现分叉风险。
 * 这里收敛为唯一实现，各视图保留自己的状态类型别名以兼容既有 import。
 */

export type AsyncViewStatus =
	| "loading"
	| "error"
	| "empty"
	| "ready"
	| "ready-with-error";

/**
 * 从「是否有数据 + 是否加载中 + 是否有错误」推导视图状态。
 * hasData 传 false 且无错误时视为 empty。
 */
export function getAsyncViewStatus({
	hasData,
	loading,
	error,
}: {
	hasData: boolean;
	loading: boolean;
	error: string | null | undefined;
}): AsyncViewStatus {
	if (!hasData && loading) return "loading";
	if (!hasData && error) return "error";
	if (!hasData) return "empty";
	return error ? "ready-with-error" : "ready";
}

/** 列表是否处于忙碌态（首次加载或刷新中）。 */
export function isBusy(loading: boolean, refreshing: boolean): boolean {
	return loading || refreshing;
}
