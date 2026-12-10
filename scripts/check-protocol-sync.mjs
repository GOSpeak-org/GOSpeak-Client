#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// P2-4：golden 是仓库内的单一事实源。旧实现从远端 release 拉取，
// 本地已更新协议但远端 golden 未同步时 --fix 会用旧内容覆盖生成物。
const GOLDEN_DIR = join(
	ROOT,
	"..",
	"server",
	"server",
	"internal",
	"genprotocol",
	"testdata",
	"golden",
);
const FILES = ["events.ts", "payloads.ts", "envelope.ts"];

async function main() {
	const fix = process.argv.includes("--fix");
	let drift = 0;

	for (const file of FILES) {
		const goldenPath = join(GOLDEN_DIR, file);
		let golden = "";
		try {
			golden = readFileSync(goldenPath, "utf8");
		} catch (error) {
			console.error(
				`::error::failed to read local golden ${goldenPath}: ${error.message}`,
			);
			process.exitCode = 1;
			continue;
		}

		const localPath = join(
			ROOT,
			"packages",
			"protocol",
			"src",
			"generated",
			file,
		);
		let local = "";
		try {
			local = readFileSync(localPath, "utf8");
		} catch {
			local = "";
		}
		if (local === golden) {
			console.log(`${file}: in sync with local golden`);
		} else {
			drift++;
			console.log(`${file}: drift from local golden`);
			if (fix) {
				writeFileSync(localPath, golden);
				console.log(`${file}: fixed`);
			}
		}
	}

	if (drift > 0 && !fix) {
		console.error(
			"::error::protocol generated files are out of sync with local golden; run node scripts/check-protocol-sync.mjs --fix",
		);
		process.exitCode = 1;
	}
}

main();
