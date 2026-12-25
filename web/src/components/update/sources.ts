import { MOBILE_BUILD, createUpdater, inDesktop } from "@gospeak/platform";
import {
	checkMobileUpdate,
	checkWebUpdate,
	type ClientUpdateInfo,
} from "@/utils/clientUpdate";
import {
	checkServerUpdate,
	getServerVersion,
	type ServerUpdateInfo,
} from "@gospeak/api-client/system";
import { compareVersion, parseVersion, safeHttpUrl } from "@/utils/version";
import type { UpdateCheckResult, UpdateSource } from "./types";

/** ClientUpdateInfo → UpdateCheckResult。 */
function fromClientInfo(info: ClientUpdateInfo): UpdateCheckResult {
	return {
		current: info.current,
		latest: info.latest,
		available: info.available,
		comparable: info.comparable,
		notes: info.notes,
		url: info.url,
	};
}

/** 当前前端构建版本（Web / 移动端共用，由 vite define 注入）。 */
function buildVersion(): string {
	return __APP_VERSION__;
}

/**
 * 桌面端客户端更新：取数走宿主（GitHub Releases + 平台安装包筛选），
 * 支持下载安装包到 ~/Downloads，并用系统浏览器打开发布页。
 */
const desktopSource: UpdateSource = {
	currentVersion: async () => {
		// 宿主的 version 才是 CheckRelease 用来比较的值；取不到时回退到前端构建版本
		const version = await createUpdater()
			.currentVersion()
			.catch(() => "");
		return version || buildVersion();
	},
	check: async (current) => {
		const info = await createUpdater().checkRelease();
		return {
			current: info.current || current,
			latest: info.version,
			available: info.available,
			// 宿主用同一套比较规则，available 为真即视为可比
			comparable: parseVersion(info.current || current) !== null,
			notes: info.notes ?? "",
			url: safeHttpUrl(
				"https://github.com/GOSpeak-org/GOSpeak-Client/releases?q=gospeak-desktop-v",
			),
			assetName: info.assetName,
			assetUrl: safeHttpUrl(info.url) ?? undefined,
		};
	},
	onProgress: (handler) => createUpdater().onProgress(handler),
	install: async (result) => {
		if (!result.assetUrl) throw new Error("没有可用的安装包地址");
		await createUpdater().downloadRelease(result.assetUrl);
		return result.assetName ?? "";
	},
	openReleasePage: () => createUpdater().openReleasePage(),
};

/** 移动端客户端更新：直读 GitHub Releases，只展示不安装。 */
const mobileSource: UpdateSource = {
	currentVersion: async () => buildVersion(),
	check: async (current) => fromClientInfo(await checkMobileUpdate(current)),
};

/** Web 客户端更新：直读 GitHub Releases，只展示不安装。 */
const webSource: UpdateSource = {
	currentVersion: async () => buildVersion(),
	check: async (current) => fromClientInfo(await checkWebUpdate(current)),
};

/** ServerUpdateInfo → UpdateCheckResult。 */
function fromServerInfo(info: ServerUpdateInfo): UpdateCheckResult {
	return {
		current: info.current,
		latest: info.latest,
		available: info.available,
		comparable: parseVersion(info.current) !== null && Boolean(info.latest),
		notes: info.notes ?? "",
		url: safeHttpUrl(info.url),
	};
}

/** 服务端更新：读后端 /system/update，仅展示不安装。 */
export const serverUpdateSource: UpdateSource = {
	currentVersion: async () => {
		const info = await getServerVersion().catch(() => null);
		return info?.version ?? "";
	},
	check: async () => fromServerInfo(await checkServerUpdate()),
};

/** 按当前运行环境选择客户端更新源。 */
export function clientUpdateSource(): UpdateSource {
	if (inDesktop()) return desktopSource;
	if (MOBILE_BUILD) return mobileSource;
	return webSource;
}

/** 版本比较工具（服务端卡片等外部调用方复用同一实现）。 */
export { compareVersion };
