import { t } from "@gospeak/i18n";
import {
	compareVersion,
	parseVersion,
	safeHttpUrl,
	truncateNotes,
} from "./version";

/**
 * 客户端更新检查的公共结果形状。
 *
 * 桌面端（宿主 CheckRelease）、移动端 / Web（GitHub Releases 直读）、
 * 服务端（/system/update/check）各自取数，但都归一成这个结构再交给 UI，
 * 组件层因此不需要知道数据从哪来。
 */
export interface ClientUpdateInfo {
	/** 当前运行版本。 */
	current: string;
	/** 最新正式版版本号；没有发布时为空。 */
	latest: string;
	/** 最新版本比当前版本新，且两者可比。 */
	available: boolean;
	/** 当前版本是否为可比较的 X.Y.Z[-pre]。 */
	comparable: boolean;
	/** 发布说明（按字符截断）。 */
	notes: string;
	/** 经过协议校验的发布页链接；来源异常时为 null。 */
	url: string | null;
}

const RELEASES_URL =
	"https://api.github.com/repos/GOSpeak-org/GOSpeak-Client/releases?per_page=30";

/** 各端发布 tag 前缀（与根仓 scripts/release/release-naming.mjs 一致）。 */
export const MOBILE_TAG_PREFIX = "gospeak-mobile-v";
export const WEB_TAG_PREFIX = "gospeak-web-v";

interface GithubRelease {
	tag_name?: string;
	body?: string;
	html_url?: string;
	draft?: boolean;
	prerelease?: boolean;
}

/**
 * 拉取最新稳定的指定组件 Release，与当前版本比较后返回可展示的信息。
 * 跳过 draft / prerelease 与非本组件前缀的条目。
 */
export async function checkGithubUpdate(
	current: string,
	tagPrefix: string,
): Promise<ClientUpdateInfo> {
	const response = await fetch(RELEASES_URL, {
		headers: { Accept: "application/vnd.github+json" },
	});
	if (!response.ok) {
		throw new Error(t("GitHub Releases 返回") + response.status);
	}
	const releases = (await response.json()) as GithubRelease[];

	let latest: GithubRelease | null = null;
	let latestVersion = "";
	for (const release of releases) {
		if (release.draft || release.prerelease) continue;
		const tag = release.tag_name ?? "";
		if (!tag.startsWith(tagPrefix)) continue;
		const version = tag.slice(tagPrefix.length);
		if (!latest || compareVersion(version, latestVersion) > 0) {
			latest = release;
			latestVersion = version;
		}
	}

	const comparable = parseVersion(current) !== null;
	return {
		current,
		latest: latestVersion,
		comparable,
		available:
			comparable &&
			Boolean(latest) &&
			compareVersion(latestVersion, current) > 0,
		notes: truncateNotes(latest?.body ?? ""),
		url: safeHttpUrl(latest?.html_url),
	};
}

/**
 * 拉取最新稳定的移动端 Release。
 * 移动端只展示版本与发布说明，不下载、不安装。
 */
export function checkMobileUpdate(current: string): Promise<ClientUpdateInfo> {
	return checkGithubUpdate(current, MOBILE_TAG_PREFIX);
}

/** 拉取最新稳定的 Web 端 Release（浏览器 / 服务端托管的前端）。 */
export function checkWebUpdate(current: string): Promise<ClientUpdateInfo> {
	return checkGithubUpdate(current, WEB_TAG_PREFIX);
}
