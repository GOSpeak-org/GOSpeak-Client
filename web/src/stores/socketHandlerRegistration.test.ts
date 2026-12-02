import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 事件处理器注册唯一性守卫（F2）。
 *
 * socketStore 的三个事件 setter 都是**单槽赋值**（`messageCreatedHandler = handler`
 * 这种），不是多播。两个模块都注册时谁后 import 谁生效，先注册的被静默顶掉——
 * 单测里因为 vi.mock 了 setter 完全看不出来，只有线上表现为「消息不推送」。
 *
 * 当前全仓各恰好一处注册，位置固定：
 *   1. `setMessageCreatedHandler` → textRoomStore.ts（文字房 message:created 入口）
 *   2. `setPrivateNewHandler`     → directMessageStore.ts（私聊 private:new 入口）
 *   3. `setAnnouncementHandler`   → notificationStore.ts（公告推送入口）
 *
 * 这条守卫把这个隐性约束变成可执行契约：注册点数量或位置一变就红。
 */

function walk(dir: string, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) walk(p, out);
		else if (/\.(ts|tsx)$/.test(name)) out.push(p);
	}
	return out;
}

interface Registration {
	file: string;
	line: number;
	text: string;
}

/** 收集某个 setter 在**生产代码**里的注册点（排除测试文件与定义行）。 */
function findRegistrations(setterName: string): Registration[] {
	const hits: Registration[] = [];
	for (const file of walk("src")) {
		// 测试文件里的 vi.mock 替身不算注册点。
		if (/\.(test|spec)\.(ts|tsx)$/.test(file)) continue;
		const lines = readFileSync(file, "utf8").split("\n");
		lines.forEach((text, idx) => {
			if (!text.includes(`${setterName}(`)) return;
			// 跳过定义处：export function setXxx(...) / function setXxx(...)
			if (/^\s*export\s+function\s+/.test(text)) return;
			if (/^\s*function\s+/.test(text)) return;
			// 跳过注释行
			if (/^\s*(\/\/|\*|\/\*)/.test(text)) return;
			hits.push({ file, line: idx + 1, text: text.trim() });
		});
	}
	return hits;
}

function expectSingleRegistration(setterName: string, expectedFile: string) {
	const hits = findRegistrations(setterName);
	const detail = hits.map((h) => `  ${h.file}:${h.line}  ${h.text}`).join("\n");

	// 数量断言：多一处（双注册复发）或少一处（副作用丢失）都必须红。
	expect(
		hits.length,
		`${setterName} 生产注册点应恰好 1 处，实际 ${hits.length} 处：\n${detail}`,
	).toBe(1);

	// 位置断言：必须落在约定的那个 store 里，防止注册点被搬到别处。
	expect(
		hits[0]?.file,
		`${setterName} 应注册在 ${expectedFile}\n${detail}`,
	).toBe(expectedFile);
}

describe("socket 事件处理器注册唯一性", () => {
	it("setMessageCreatedHandler 生产注册点恰好 1 处，且位于 textRoomStore.ts", () => {
		expectSingleRegistration(
			"setMessageCreatedHandler",
			"src/stores/textRoomStore.ts",
		);
	});

	it("setPrivateNewHandler 生产注册点恰好 1 处，且位于 directMessageStore.ts", () => {
		expectSingleRegistration(
			"setPrivateNewHandler",
			"src/stores/directMessageStore.ts",
		);
	});

	it("setAnnouncementHandler 生产注册点恰好 1 处，且位于 notificationStore.ts", () => {
		expectSingleRegistration(
			"setAnnouncementHandler",
			"src/stores/notificationStore.ts",
		);
	});

	it("socketStore 自身只定义不注册（定义行被正确排除）", () => {
		const created = findRegistrations("setMessageCreatedHandler");
		const priv = findRegistrations("setPrivateNewHandler");
		expect(created.map((h) => h.file)).not.toContain(
			"src/stores/socketStore.ts",
		);
		expect(priv.map((h) => h.file)).not.toContain("src/stores/socketStore.ts");
	});
});
