/**
 * bundler 注入的构建目标 token。
 *
 * 语义唯一来源是 `@gospeak/platform-core`（`BUILD_TARGET` / `DESKTOP_BUILD` / `MOBILE_BUILD`），
 * 这里只是让本包的 tsc 程序能编译 platform-core 入口——ambient 声明不随 import 传递，
 * 消费方必须各自声明（同 web/types/gospeak-build.d.ts、packages/desktop/src/globals.d.ts）。
 */
declare const __GOSPEAK_TARGET__: "web" | "desktop" | "mobile";
