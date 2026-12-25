import { DESKTOP_BUILD } from "@gospeak/platform-core";
import { isDesktop } from "./runtime";

/**
 * 构建期常量与 BuildTarget 类型的唯一事实源是 @gospeak/platform-core，这里只做
 * re-export，保证 web/src/main.tsx 等既有调用方无需改 import 路径。
 *
 * 编译期常量由打包器 define 注入字面量，在调用处写 if 即可常量折叠；
 * 运行时检测 isDesktop() 用于「Web 构建被桌面宿主打开」的 dev 场景。
 */
export {
	BUILD_TARGET,
	DESKTOP_BUILD,
	MOBILE_BUILD,
	WEB_BUILD,
} from "@gospeak/platform-core";
export type { BuildTarget } from "@gospeak/platform-core";

/**
 * 综合判断当前是否处于桌面环境：桌面构建恒 true（打包后折叠）；
 * 否则回退到运行时 MyGo 检测。用于 UI 条件渲染；模块级裁剪用 token。
 */
export function inDesktop(): boolean {
	if (DESKTOP_BUILD) return true;
	return isDesktop();
}
