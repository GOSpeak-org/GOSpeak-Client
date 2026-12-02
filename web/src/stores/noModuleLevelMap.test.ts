import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 发送状态机守卫：nonce 状态必须由 `createSendMachine()` 承载，不得用裸 Map。
 *
 * 裸 Map 没有 generation，切房/切会话无法一次性作废在途 nonce；也没有 forget
 * 回收，长会话下线性增长。历史上 chatStore 的 `pendingNonces` 与
 * directMessageStore 的 `pmPendingNonces` 都是裸 Map，两次都靠 review 才发现。
 *
 * 判定口径刻意收窄到「**发送 nonce 状态**」这一类：
 * 模块级 Map 本身不是原罪（如 domainStore 的 `loadGenerations` 是域加载作废
 * 计数，语义不同、用途正当），因此按变量名 + 值类型双重判定，避免误伤。
 */

function walk(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, out);
		else if (/\.(ts|tsx)$/.test(name)) out.push(p);
	}
	return out;
}

/**
 * 命中条件（同时满足）：
 *  1. 模块顶层声明（第 0 列 const/let/var xxx = new Map(...)）；
 *  2. 变量名或 Map 值类型带有 nonce / pending 语义。
 */
function isNonceStateMap(line: string): boolean {
	const m = line.match(
		/^(?:const|let|var)\s+(\w+)\s*=\s*new\s+Map\s*<([^>]*)>/,
	);
	if (!m) return false;
	const [, name, valueType] = m;
	const haystack = `${name} ${valueType}`.toLowerCase();
	return /nonce/.test(haystack) || /pending/.test(haystack);
}

describe("发送 nonce 状态必须走 createSendMachine", () => {
	it("src/stores/*.ts 中无模块级 nonce/pending Map", () => {
		const offenders: string[] = [];
		for (const file of walk("src/stores")) {
			if (/\.(test|spec)\.(ts|tsx)$/.test(file)) continue;
			const lines = readFileSync(file, "utf8").split("\n");
			lines.forEach((line, idx) => {
				if (isNonceStateMap(line)) {
					offenders.push(`${file}:${idx + 1}  ${line.trim()}`);
				}
			});
		}
		expect(
			offenders,
			`nonce 状态必须改用 createSendMachine()：\n${offenders.join("\n")}`,
		).toEqual([]);
	});

	it("directMessageStore 与 textRoomStore 都不再声明裸 nonce Map", () => {
		for (const file of [
			"src/stores/directMessageStore.ts",
			"src/stores/textRoomStore.ts",
		]) {
			const src = readFileSync(file, "utf8");
			// 允许出现在注释里（说明历史），但不允许是真实声明
			const decl = src
				.split("\n")
				.filter((l) => /^(?:const|let|var)\s+\w+\s*=\s*new\s+Map/.test(l));
			expect(decl, `${file} 不应有模块级 Map 声明`).toEqual([]);
		}
	});
});
