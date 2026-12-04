import { existsSync, copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "..");
const repoRoot = resolve(packageRoot, "../..");
const destination = resolve(packageRoot, "proto/plugin.proto");

// proto 单一事实源只认服务端检出：GOSPEAK_SERVER_PROTO 显式指定优先，其次同级 server 仓。
// 旧 app/server 路径与仓内快照都不再是来源；找不到就失败，不再静默退回。
const candidates = [
	process.env.GOSPEAK_SERVER_PROTO,
	resolve(repoRoot, "../server/server/plugin/proto/plugin.proto"),
].filter((candidate) => typeof candidate === "string" && candidate.length > 0);

const source = candidates.find((candidate) => existsSync(candidate));

if (!source) {
	console.error(
		"plugin.proto source missing: set GOSPEAK_SERVER_PROTO to the server checkout's server/plugin/proto/plugin.proto, or place the server checkout at ../server/",
	);
	process.exit(1);
}

mkdirSync(dirname(destination), { recursive: true });
copyFileSync(source, destination);
console.log(`copied plugin.proto from ${source} (single source of truth)`);
