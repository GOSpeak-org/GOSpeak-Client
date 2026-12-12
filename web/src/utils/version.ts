/**
 * 版本号与发布链接的单一实现。
 *
 * 桌面端（Go）、移动端（TS）、服务端（Go）各自需要比较版本，跨语言无法共享，
 * 但同一语言内只允许存在这一份：clientUpdate / 服务端更新卡片 / 关于页
 * 都从这里取 parseVersion / compareVersion / safeHttpUrl，禁止再写第二份。
 */

export interface ParsedVersion {
	core: [number, number, number];
	pre: string;
}

const NOTES_MAX = 2000;

/** 解析 `1.2.3` / `v1.2.3` / `1.2.3-rc.1`；不合法返回 null。 */
export function parseVersion(raw: string): ParsedVersion | null {
	const value = String(raw ?? "")
		.trim()
		.replace(/^v/, "");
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

/**
 * 比较两个版本号：>0 表示 a 更新，<0 表示 b 更新，0 表示相同或不可比较。
 * 调用方用 parseVersion 判定「不可比较」，不要把这个 0 当成相等。
 */
export function compareVersion(a: string, b: string): number {
	const pa = parseVersion(a);
	const pb = parseVersion(b);
	if (!pa || !pb) return 0;
	for (let i = 0; i < 3; i++) {
		if (pa.core[i] !== pb.core[i]) return pa.core[i] > pb.core[i] ? 1 : -1;
	}
	if (pa.pre === pb.pre) return 0;
	// 无预发布段 > 有预发布段（1.2.3 > 1.2.3-rc.1）
	if (!pa.pre) return 1;
	if (!pb.pre) return -1;
	return pa.pre > pb.pre ? 1 : -1;
}

/** 只放行 http/https 的发布页链接：字段来自 GitHub API，不能直接信任。 */
export function safeHttpUrl(raw: string | undefined | null): string | null {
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

/** 发布说明按字符（非字节）截断，避免切断 emoji / 多字节字符。 */
export function truncateNotes(notes: string, max = NOTES_MAX): string {
	const chars = Array.from(String(notes ?? "").trim());
	return chars.length <= max
		? chars.join("")
		: chars.slice(0, max - 1).join("") + "…";
}
