/**
 * @gospeak/platform-core
 *
 * 平台层叶子模块：只承载构建期常量与跨端共享的服务器地址存储规则，
 * 不依赖任何能力包。desktop / mobile-capabilities 与 @gospeak/platform 门面
 * 都依赖本包，从而保持 workspace 依赖 DAG 无环。
 */

export {
	BUILD_TARGET,
	DESKTOP_BUILD,
	MOBILE_BUILD,
	WEB_BUILD,
	type BuildTarget,
} from "./build-target";

export {
	SERVER_BASE_URL_KEY,
	assertBaseUrl,
	createWebServerConfig,
	normalizeBaseUrl,
	readMirror,
	writeMirror,
	type ServerConfig,
} from "./server-config";