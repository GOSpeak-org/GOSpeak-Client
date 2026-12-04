import { readFileSync } from "node:fs";

/**
 * 构建期条件编译常量的单一事实源。
 *
 * vite.config.ts（web/vitest.config.ts 经 mergeConfig 继承）与两个包级 vitest.config.ts
 * 都从这里取 define：
 * 目标解析、移动端平台判定、版本号读取只在这一处发生。
 * env 显式传参（默认 process.env），便于隔离测试与 CI 注入。
 *
 * @param {NodeJS.ProcessEnv} env 构建环境变量
 * @returns {Record<string, string>} 可直接交给 vite / vitest 的 define 对象
 */
export function createBuildDefines(env = process.env) {
  const rawTarget = env.GOSPEAK_TARGET;
  const gospeakTarget =
    rawTarget === "desktop" ? "desktop" : rawTarget === "mobile" ? "mobile" : "web";

  // 仅 mobile 构建区分平台；未设置时默认 android。
  const mobilePlatform = env.GOSPEAK_MOBILE_PLATFORM === "ios" ? "ios" : "android";
  const isIos = gospeakTarget === "mobile" && mobilePlatform === "ios";
  const isAndroid = gospeakTarget === "mobile" && mobilePlatform === "android";

  return {
    __GOSPEAK_TARGET__: JSON.stringify(gospeakTarget),
    __GOSPEAK_DESKTOP__: String(gospeakTarget === "desktop"),
    __GOSPEAK_MOBILE__: String(gospeakTarget === "mobile"),
    __GOSPEAK_IOS__: String(isIos),
    __GOSPEAK_ANDROID__: String(isAndroid),
    // 导出日志的版本头用；与 package.json 的 version 同步。
    __APP_VERSION__: JSON.stringify(
      JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version,
    ),
  };
}
