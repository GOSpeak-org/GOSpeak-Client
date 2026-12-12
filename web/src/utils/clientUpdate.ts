import { t } from "@/i18n";

/**
 * 移动端「检查更新」：只读展示最新正式发布，不下载、不安装。
 * 桌面端的更新检查在宿主侧完成（CheckRelease/DownloadRelease），与这里独立。
 */

const RELEASES_URL =
	"https://api.github.com/repos/GOSpeak-org/GOSpeak-Client/releases?per_page=30";
const MOBILE_TAG_PREFIX = "gospeak-mobile-v";
const NOTES_MAX = 2000;

export interface ClientUpdateInfo {
	/** 当前运行版本（来自构建注入的 __APP_VERSION__）。 */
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

interface GithubRelease {
	tag_name?: string;
	body?: string;
	html_url?: string;
	draft?: boolean;
	prerelease?: boolean;
}

interface ParsedVersion {
	core: [number, number, number];
	pre: string;
}

function parseVersion(raw: string): ParsedVersion | null {
	const value = raw.trim().replace(/^v/, "");
	const [core, ...preParts] = value.split("-");
	const parts = core.split(".");
	if (parts.length !== 3) return null;
	const nums = parts.map(Number);
	if (nums.some((n) => !Number.isInteger(n) || n < 0)) return null;
	return {
		core: [nums[0], nums[1], nums[2]],
		pre: preParts.join("-"),
	};
}

/** >0 表示 a 更新；任一版本不可解析时返回 0（调用方据此标记不可比较）。 */
function compareVersion(a: string, b: string): number {
	const pa = parseVersion(a);
	const pb = parseVersion(b);
	if (!pa || !pb) return 0;
	for (let i = 0; i < 3; i++) {
		if (pa.core[i] !== pb.core[i]) return pa.core[i] > pb.core[i] ? 1 : -1;
	}
	if (pa.pre === pb.pre) return 0;
	if (!pa.pre) return 1;
	if (!pb.pre) return -1;
	return pa.pre > pb.pre ? 1 : -1;
}

function safeHttpUrl(raw: string | undefined): string | null {
	if (!raw) return null;
	try {
		const url = new URL(raw);
		return url.protocol === "http:" || url.protocol === "https:"
			? url.href
			: null;
	} catch {
		return null;
	}
}

function truncateNotes(notes: string): string {
	const chars = Array.from(notes.trim());
	return chars.length <= NOTES_MAX
		? chars.join("")
		: chars.slice(0, NOTES_MAX - 1).join("") + "…";
}

/** 拉取最新稳定的移动端 Release，与当前版本比较后返回可展示的信息。 */
export async function checkMobileUpdate(
	current: string,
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
		if (!tag.startsWith(MOBILE_TAG_PREFIX)) continue;
		const version = tag.slice(MOBILE_TAG_PREFIX.length);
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
