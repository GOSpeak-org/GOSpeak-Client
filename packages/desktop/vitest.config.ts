import { defineConfig } from "vitest/config";
// 条件编译常量单一事实源：与 vite 构建、其它包级 vitest 共用同一组 define。
import { createBuildDefines } from "../../web/scripts/build-defines.mjs";

/**
 * 条件编译常量随 GOSPEAK_TARGET 注入：
 *   vitest run                          → web 目标（默认）
 *   GOSPEAK_TARGET=desktop vitest run   → desktop 目标
 */
export default defineConfig(() => ({
	define: createBuildDefines(process.env),
	test: {
		environment: "node",
	},
}));
