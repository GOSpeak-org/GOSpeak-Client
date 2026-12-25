/**
 * @gospeak/platform
 *
 * 跨端统一能力门面：web 页面只从这里引入平台能力，不直接依赖
 * @gospeak/desktop 或 @gospeak/mobile-capabilities。
 *
 * 依赖方向：
 *   web / diagnostics → @gospeak/platform → desktop / mobile-capabilities
 *                                          → @gospeak/platform-core
 *   api-client 等叶子包直接依赖 @gospeak/platform-core 共享构建期常量
 *
 * - 构建期常量、ServerConfig 存储核心等共享叶子能力来自 @gospeak/platform-core；
 * - 平台专用能力从 concrete 能力包重导出；
 * - createServerConfig / createPush 在这里按构建目标分派；
 * - createClipboard / inDesktop 由 desktop 实现（DESKTOP_BUILD 优先、isMyGo 兜底）。
 */

export {
	BUILD_TARGET,
	DESKTOP_BUILD,
	MOBILE_BUILD,
	SERVER_BASE_URL_KEY,
	WEB_BUILD,
	assertBaseUrl,
	createWebServerConfig,
	normalizeBaseUrl,
	readMirror,
	writeMirror,
	type BuildTarget,
	type ServerConfig,
} from "@gospeak/platform-core";

export { createPush, createServerConfig } from "./capabilities";

export {
	bridge,
	checkScreenRecording,
	createAppConfig,
	createAppTheme,
	createAutoStart,
	createBrowser,
	createClientLog,
	createClipboard,
	createDesktop,
	createOverlay,
	createSystemTray,
	createUpdater,
	createWindowControls,
	getInitialDeepLink,
	guideScreenRecording,
	inDesktop,
	isDesktop,
	onDeepLink,
	openFileDialog,
	requestNotificationPermission,
	saveFileDialog,
	showMessageBox,
	showNotification,
	type AppConfig,
	type AppTheme,
	type AutoStart,
	type Browser,
	type ClientLog,
	type Clipboard,
	type CloseAction,
	type Desktop,
	type DesktopBridge,
	type HostLogEntry,
	type MessageBoxOptions,
	type NotificationHandle,
	type NotificationOptions,
	type OpenDialogOptions,
	type Overlay,
	type OverlayConfig,
	type OverlayMember,
	type OverlayPolicy,
	type OverlaySnapshot,
	type ReleaseInfo,
	type SaveDialogOptions,
	type ScreenRecordingStatus,
	type SystemTray,
	type ThemeTokens,
	type TrayAction,
	type TrayMenuItem,
	type TrayVoiceState,
	type Updater,
	type WindowControls,
} from "@gospeak/desktop";

export {
	createAudioRoute,
	createAudioSession,
	createBackButton,
	createDeepLink,
	createKeyboard,
	createLifecycle,
	createLocalNotification,
	createMediaControl,
	createMobile,
	getPlugin,
	inMobile,
	isAppState,
	isAudioRouteKind,
	isMediaAction,
	listenPlugin,
	normalizeDeepLink,
	normalizePushData,
	pluginMethod,
	type AppState,
	type AudioRoute,
	type AudioRouteKind,
	type AudioRouteOption,
	type AudioSession,
	type BackButton,
	type DeepLink,
	type Keyboard,
	type KeyboardInfo,
	type Lifecycle,
	type LocalNotification,
	type LocalNotificationOptions,
	type MediaAction,
	type MediaControl,
	type MediaMetadata,
	type Mobile,
	type Push,
} from "@gospeak/mobile-capabilities";
