import { useSyncExternalStore } from "react";

/**
 * 桌面四卡布局的下界：与 Tailwind `lg`（1024px）对齐。
 * 768–1023px 仍走桌面外壳，但成员栏改用抽屉，见 useMembersPanel。
 */
export const WIDE_VIEWPORT_QUERY = "(min-width: 1024px)";

function getMediaQueryList(): MediaQueryList | null {
	if (
		typeof window === "undefined" ||
		typeof window.matchMedia !== "function"
	) {
		return null;
	}
	return window.matchMedia(WIDE_VIEWPORT_QUERY);
}

function subscribe(onStoreChange: () => void): () => void {
	const mql = getMediaQueryList();
	if (!mql) return () => {};
	mql.addEventListener("change", onStoreChange);
	return () => mql.removeEventListener("change", onStoreChange);
}

function getSnapshot(): boolean {
	const mql = getMediaQueryList();
	// 拿不到 matchMedia（SSR / 极简测试环境）时按宽屏处理，保持四卡默认体验。
	return mql ? mql.matches : true;
}

function getServerSnapshot(): boolean {
	return true;
}

/** 当前视口是否 ≥1024px（桌面四卡常驻布局）。 */
export function useWideViewport(): boolean {
	return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
