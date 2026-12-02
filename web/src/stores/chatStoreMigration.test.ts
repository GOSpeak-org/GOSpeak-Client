import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 阶段一解耦守卫：chatStore 兼容门面已删除，全仓不得再有任何引用。
 *
 * 这条测试是「迁移完整性」的唯一事实来源——新增文件若再 import 旧门面，
 * 会立刻在这里失败，而不是等到运行时才发现门面不存在。
 */
function walk(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, out);
		else if (/\.(ts|tsx)$/.test(name)) out.push(p);
	}
	return out;
}

const CHAT_STORE_IMPORT = "@/stores/chatStore";

describe("chatStore 迁移完整性", () => {
	it("src 下不再有 @/stores/chatStore 引用", () => {
		const offenders = walk("src")
			.filter((file) => readFileSync(file, "utf8").includes(CHAT_STORE_IMPORT))
			// 守卫测试自身会提到这个字符串（作为被禁止的常量），排除掉。
			.filter((file) => !file.endsWith("chatStoreMigration.test.ts"));
		expect(offenders).toEqual([]);
	});

	it("chatStore.ts 文件已删除", () => {
		expect(() => statSync("src/stores/chatStore.ts")).toThrow();
	});
});
