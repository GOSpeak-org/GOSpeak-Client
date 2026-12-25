import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 分层守卫：components 不得直接依赖 socket/lifecycle。
 * 连接动作与事件订阅统一经 @/hooks/useConnection 门面；pages/layouts 仍可直接使用 lifecycle。
 */
function walk(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, out);
		else if (/\.(ts|tsx)$/.test(name)) out.push(p);
	}
	return out;
}

const LIFECYCLE_IMPORT =
	/(?:from|import)\s*\(?\s*["'](?:@\/socket\/lifecycle|(?:\.\.\/)+socket\/lifecycle)["']/;

describe("components 分层：连接生命周期只经 hooks 门面", () => {
	it("非测试文件不 import @/socket/lifecycle", () => {
		const offenders: string[] = [];
		for (const file of walk("src/components")) {
			if (/\.(test|spec)\.(ts|tsx)$/.test(file)) continue;
			readFileSync(file, "utf8")
				.split("\n")
				.forEach((line, idx) => {
					if (LIFECYCLE_IMPORT.test(line)) {
						offenders.push(`${file}:${idx + 1}  ${line.trim()}`);
					}
				});
		}
		expect(
			offenders,
			`components 只能经 @/hooks/useConnection 访问连接生命周期：\n${offenders.join("\n")}`,
		).toEqual([]);
	});
});
