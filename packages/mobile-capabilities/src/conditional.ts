import { MOBILE_BUILD } from "@gospeak/platform-core";

/**
 * 构建期常量与 BuildTarget 类型的唯一事实源是 @gospeak/platform-core，这里只做
 * re-export，保持 @gospeak/mobile-capabilities 既有 API 不变。
 *
 * 运行时检测 isCapacitor() 兜底「Web 构建被原生壳打开」的 dev 场景；
 * inMobile() 是两者的合成，用于 UI 条件渲染，模块级裁剪写 __GOSPEAK_MOBILE__。
 */
export {
	BUILD_TARGET,
	DESKTOP_BUILD,
	MOBILE_BUILD,
	WEB_BUILD,
} from "@gospeak/platform-core";
export type { BuildTarget } from "@gospeak/platform-core";

interface CapacitorGlobal {
	Capacitor?: { isNativePlatform?: () => boolean };
}

export function isCapacitor(): boolean {
	const holder = globalThis as CapacitorGlobal;
	const native = holder.Capacitor;
	if (!native || typeof native.isNativePlatform !== "function") return false;
	try {
		return native.isNativePlatform() === true;
	} catch {
		return false;
	}
}

export function inMobile(): boolean {
	if (MOBILE_BUILD) return true;
	return isCapacitor();
}
