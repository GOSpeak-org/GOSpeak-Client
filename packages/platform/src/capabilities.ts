import { MOBILE_BUILD, type ServerConfig } from "@gospeak/platform-core";
import { createServerConfig as createDesktopServerConfig } from "@gospeak/desktop";
import {
	createPush as createMobilePush,
	createServerConfig as createMobileServerConfig,
	type Push,
} from "@gospeak/mobile-capabilities";

/**
 * 跨端统一能力门面的分派层。
 *
 * 依赖方向：`@gospeak/platform` → desktop / mobile-capabilities → platform-core。
 * 具体能力保留在各能力包内（同时保持桥接校验脚本的扫描覆盖），门面只按
 * 构建期常量与运行期宿主做选择；换平台实现只需改这里的分派。
 */
export function createServerConfig(): ServerConfig {
	if (MOBILE_BUILD) return createMobileServerConfig();
	// desktop 实现内部使用 inDesktop()：DESKTOP_BUILD 恒 native，
	// Web 构建被桌面宿主打开时由运行期 isMyGo() 兜底，否则 localStorage 降级。
	return createDesktopServerConfig();
}

/**
 * 推送能力目前只有移动端原生实现；web/desktop 构建下移动包内按
 * `__GOSPEAK_MOBILE__` 降级为惰性 no-op（权限 denied），行为与迁移前一致。
 */
export function createPush(): Push {
	return createMobilePush();
}
