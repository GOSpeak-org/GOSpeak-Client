import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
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

import {
	checkVersions,
	collectDrifts,
	derivedVersions,
	readDeclaredVersion,
	resolveVersionCheck,
} from "./check-version.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "check-version.mjs");

const VERSION = "1.4.0-rc.1";
const VERSION_CODE = "10400";

function write(root, path, content) {
	const target = join(root, path);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, content);
}

/**
 * 造一个最小的仓库快照：三份声明文件 + 各自的派生副本，全部一致。
 * 参数用来制造单点漂移。
 */
function fixture(overrides = {}) {
	const root = mkdtempSync(join(tmpdir(), "gospeak-check-version-"));
	const version = overrides.version ?? VERSION;
	const code = overrides.versionCode ?? VERSION_CODE;

	write(
		root,
		".github/versions/web.yaml",
		`version: "${overrides.web ?? version}"\n`,
	);
	write(
		root,
		".github/versions/desktop.yaml",
		`version: "${overrides.desktop ?? version}"\n`,
	);
	write(
		root,
		".github/versions/mobile.yaml",
		`version: "${overrides.mobile ?? version}"\n`,
	);

	write(
		root,
		"web/package.json",
		`{\n  "version": "${overrides.webPackage ?? version}"\n}\n`,
	);
	write(
		root,
		"desktop/package.json",
		`{\n  "version": "${overrides.desktopPackage ?? version}"\n}\n`,
	);
	write(
		root,
		"mobile/package.json",
		`{\n  "version": "${overrides.mobilePackage ?? version}"\n}\n`,
	);
	write(
		root,
		"mobile/android/app/build.gradle",
		[
			"android {",
			"    defaultConfig {",
			`        versionCode ${overrides.gradleCode ?? code}`,
			`        versionName "${overrides.gradleName ?? version}"`,
			"    }",
			"}",
			"",
		].join("\n"),
	);
	const marketing = overrides.marketing ?? version;
	const current = overrides.currentProject ?? code;
	write(
		root,
		"mobile/ios/App/App.xcodeproj/project.pbxproj",
		[
			"/* Debug */",
			`\t\t\t\tMARKETING_VERSION = ${marketing};`,
			`\t\t\t\tCURRENT_PROJECT_VERSION = ${current};`,
			"/* Release */",
			`\t\t\t\tMARKETING_VERSION = ${marketing};`,
			`\t\t\t\tCURRENT_PROJECT_VERSION = ${current};`,
			"",
		].join("\n"),
	);
	return root;
}

test("readDeclaredVersion reads the yaml single source of truth", () => {
	const root = fixture();
	try {
		assert.equal(readDeclaredVersion(root, "mobile"), VERSION);
		assert.equal(readDeclaredVersion(root, "web"), VERSION);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("checkVersions accepts a repository whose copies agree", () => {
	const root = fixture();
	try {
		const { drifts, versions } = checkVersions({ rootDir: root });
		assert.deepEqual(drifts, []);
		assert.equal(versions.mobile, VERSION);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("checkVersions reports every drifting copy", () => {
	const root = fixture({
		mobilePackage: "1.3.0",
		gradleCode: "10401",
		marketing: "1.3.9",
		webPackage: "1.3.0",
	});
	try {
		const { drifts } = checkVersions({ rootDir: root });
		const text = drifts.join("\n");
		assert.match(text, /mobile\/package\.json version = 1\.3\.0/);
		assert.match(text, /build\.gradle versionCode = 10401/);
		assert.match(text, /MARKETING_VERSION = 1\.3\.9/);
		assert.match(text, /web\/package\.json version = 1\.3\.0/);
		assert.equal(drifts.length, 4, drifts.join("\n"));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("collectDrifts maps an android versionCode from the declared semver", () => {
	const root = fixture();
	try {
		const checks = derivedVersions(root, "mobile", VERSION);
		const codeCheck = checks.find((check) =>
			check.label.endsWith("versionCode"),
		);
		assert.equal(codeCheck.want, VERSION_CODE);
		assert.equal(codeCheck.got, VERSION_CODE);
		assert.deepEqual(collectDrifts(root, "mobile", VERSION), []);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("collectDrifts treats a missing pbxproj as drift instead of passing", () => {
	const root = fixture();
	try {
		rmSync(join(root, "mobile/ios/App/App.xcodeproj/project.pbxproj"));
		const drifts = collectDrifts(root, "mobile", VERSION).join("\n");
		assert.match(drifts, /MARKETING_VERSION = \(missing\)/);
		assert.match(drifts, /CURRENT_PROJECT_VERSION = \(missing\)/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("resolveVersionCheck accepts a tag matching the declared version", () => {
	const root = fixture();
	try {
		const result = resolveVersionCheck({
			rootDir: root,
			tag: `gospeak-mobile-v${VERSION}`,
			component: "mobile",
		});
		assert.deepEqual(result.components, ["mobile"]);
		assert.equal(result.versions.mobile, VERSION);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("resolveVersionCheck rejects a tag whose version is not declared", () => {
	const root = fixture();
	try {
		assert.throws(
			() =>
				resolveVersionCheck({
					rootDir: root,
					tag: "gospeak-mobile-v9.9.9",
					component: "mobile",
				}),
			/carries 9\.9\.9/,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("resolveVersionCheck rejects a tag for another component", () => {
	const root = fixture();
	try {
		assert.throws(
			() =>
				resolveVersionCheck({
					rootDir: root,
					tag: `gospeak-mobile-v${VERSION}`,
					component: "desktop",
				}),
			/belongs to mobile/,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("resolveVersionCheck rejects a tag outside the naming convention", () => {
	const root = fixture();
	try {
		assert.throws(
			() => resolveVersionCheck({ rootDir: root, tag: "1.4.0-rc.1" }),
			/not a release tag/,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("resolveVersionCheck skips components this repository does not declare", () => {
	const root = fixture();
	try {
		const result = resolveVersionCheck({ rootDir: root });
		assert.deepEqual(result.components.sort(), ["desktop", "mobile", "web"]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("check-version.mjs runs as a CLI gate", () => {
	const root = fixture();
	try {
		const ok = spawnSync(
			process.execPath,
			[script, root, `gospeak-mobile-v${VERSION}`, "mobile"],
			{
				encoding: "utf8",
			},
		);
		assert.equal(ok.status, 0, ok.stderr);
		assert.match(ok.stdout, /version check ok: mobile 1\.4\.0-rc\.1/);

		write(root, "mobile/package.json", `{\n  "version": "0.0.1"\n}\n`);
		const drifted = spawnSync(process.execPath, [script, root], {
			encoding: "utf8",
		});
		assert.equal(drifted.status, 1);
		assert.match(
			drifted.stderr,
			/::error::version drift: mobile\/package\.json/,
		);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("check-version.mjs is readable as CI invokes it", () => {
	// client CI 与 release meta job 直接跑 `node scripts/check-version.mjs .`：
	// 文件必须存在且带 node shebang，否则发版会在 MODULE_NOT_FOUND 处中断。
	const source = readFileSync(script, "utf8");
	assert.match(source, /^#!\/usr\/bin\/env node/);
	assert.match(source, /export function checkVersions/);
});
