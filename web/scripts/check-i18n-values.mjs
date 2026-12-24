#!/usr/bin/env node
/**
 * 检查 locale 里「文案值等于 key 本身」的漏翻条目。
 *
 * zh-CN 以中文原文作为 key（中文 key 的 value === key 是正常写法），
 * 所以这里只检查 ASCII 形态的 key（例如 notFound.backHome、language.switch）：
 * 这类 key 的值如果原样等于 key，说明忘记补文案，界面会直接暴露开发 key。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const localeDir = path.resolve(here, "../../packages/i18n/src/locales");
const files = ["zh-CN.json", "en-US.json"];
const ASCII_KEY = /^[\x20-\x7e]+$/;

let failed = false;
for (const file of files) {
	const data = JSON.parse(
		readFileSync(path.join(localeDir, file), "utf8"),
	);
	const offenders = Object.entries(data)
		.filter(
			([key, value]) =>
				typeof value === "string" &&
				ASCII_KEY.test(key) &&
				value.trim() === key.trim(),
		)
		.map(([key]) => key);
	if (offenders.length > 0) {
		failed = true;
		console.error(
			`✗ ${file}: 以下 key 的文案等于 key 本身（疑似漏翻）:\n  - ${offenders.join("\n  - ")}`,
		);
	} else {
		console.log(`✓ ${file}: 无 ASCII key 值等于自身`);
	}
}
process.exit(failed ? 1 : 0);