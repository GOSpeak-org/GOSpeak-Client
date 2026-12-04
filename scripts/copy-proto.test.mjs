import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const realScript = join(
	here,
	"..",
	"packages",
	"plugin-sdk",
	"scripts",
	"copy-proto.mjs",
);

// 每份 fixture 内容不同，便于断言复制来源确实来自被选中的那条路径。
const SERVER_PROTO = 'syntax = "proto3";\n// from sibling server checkout\n';
const LEGACY_PROTO = 'syntax = "proto3";\n// from legacy app/server path\n';
const SNAPSHOT_PROTO = 'syntax = "proto3";\n// checked-in snapshot\n';
const EXPLICIT_PROTO = 'syntax = "proto3";\n// from GOSPEAK_SERVER_PROTO\n';

function write(root, relativePath, content) {
	const target = join(root, relativePath);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, content);
}

/**
 * 造一份最小目录布局：client 仓与其同级 server / 旧 app 仓，脚本从真实文件复制一份进来跑。
 */
function fixture({
	server = false,
	legacy = false,
	snapshot = false,
	explicit = false,
} = {}) {
	const root = mkdtempSync(join(tmpdir(), "gospeak-copy-proto-"));
	const script = join(
		root,
		"client",
		"packages",
		"plugin-sdk",
		"scripts",
		"copy-proto.mjs",
	);
	mkdirSync(dirname(script), { recursive: true });
	copyFileSync(realScript, script);
	if (server) {
		write(root, "server/server/plugin/proto/plugin.proto", SERVER_PROTO);
	}
	if (legacy) {
		write(root, "app/server/plugin/proto/plugin.proto", LEGACY_PROTO);
	}
	if (snapshot) {
		write(
			root,
			"client/packages/plugin-sdk/proto/plugin.proto",
			SNAPSHOT_PROTO,
		);
	}
	let explicitPath;
	if (explicit) {
		write(root, "explicit/plugin.proto", EXPLICIT_PROTO);
		explicitPath = join(root, "explicit", "plugin.proto");
	}
	return {
		root,
		script,
		explicitPath,
		destination: join(
			root,
			"client",
			"packages",
			"plugin-sdk",
			"proto",
			"plugin.proto",
		),
	};
}

function run(f) {
	const env = { ...process.env };
	delete env.GOSPEAK_SERVER_PROTO;
	if (f.explicitPath) env.GOSPEAK_SERVER_PROTO = f.explicitPath;
	return spawnSync(process.execPath, [f.script], { encoding: "utf8", env });
}

test("no proto source: exits 1 with an actionable error and copies nothing", () => {
	const f = fixture();
	try {
		const result = run(f);
		assert.equal(result.status, 1);
		assert.match(result.stderr, /GOSPEAK_SERVER_PROTO/);
		assert.match(result.stderr, /plugin\.proto/);
		assert.throws(() => readFileSync(f.destination, "utf8"));
	} finally {
		rmSync(f.root, { recursive: true, force: true });
	}
});

test("checked-in snapshot is not a silent fallback", () => {
	const f = fixture({ snapshot: true });
	try {
		const result = run(f);
		assert.equal(result.status, 1);
		assert.equal(readFileSync(f.destination, "utf8"), SNAPSHOT_PROTO);
	} finally {
		rmSync(f.root, { recursive: true, force: true });
	}
});

test("legacy app/server proto path is no longer accepted", () => {
	const f = fixture({ legacy: true });
	try {
		const result = run(f);
		assert.equal(result.status, 1);
		assert.throws(() => readFileSync(f.destination, "utf8"));
	} finally {
		rmSync(f.root, { recursive: true, force: true });
	}
});

test("explicit GOSPEAK_SERVER_PROTO wins over sibling checkout and is copied", () => {
	const f = fixture({ server: true, explicit: true });
	try {
		const result = run(f);
		assert.equal(result.status, 0, result.stderr);
		assert.equal(readFileSync(f.destination, "utf8"), EXPLICIT_PROTO);
	} finally {
		rmSync(f.root, { recursive: true, force: true });
	}
});

test("sibling server checkout is copied when no explicit path is set", () => {
	const f = fixture({ server: true });
	try {
		const result = run(f);
		assert.equal(result.status, 0, result.stderr);
		assert.equal(readFileSync(f.destination, "utf8"), SERVER_PROTO);
	} finally {
		rmSync(f.root, { recursive: true, force: true });
	}
});
