/**
 * bundler 注入的构建目标 token。
 *
 * 本包不直接读这些 token，但会通过 `@gospeak/platform` 门面编译
 * desktop / mobile-capabilities 的源码；ambient 声明不随 import 传递，
 * 消费方必须各自声明（同 web/types/gospeak-build.d.ts、packages/api-client/src/globals.d.ts）。
 */
declare const __GOSPEAK_TARGET__: "web" | "desktop" | "mobile";
declare const __GOSPEAK_DESKTOP__: boolean;
declare const __GOSPEAK_MOBILE__: boolean;
