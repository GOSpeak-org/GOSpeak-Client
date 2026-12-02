#!/usr/bin/env node
// 版本一致性门禁：以 .github/versions/<component>.yaml 为单一事实源。
//
// 每个组件的申明版本只有一个来源，其余都是它的派生副本，由
// scripts/mobile-version.mjs 等写入、由本脚本校验漂移：
//
//   web     .github/versions/web.yaml      -> web/package.json
//   desktop .github/versions/desktop.yaml  -> desktop/package.json
//   mobile  .github/versions/mobile.yaml   -> mobile/package.json
//                                             mobile/android/app/build.gradle
//                                             mobile/ios/App/App.xcodeproj/project.pbxproj
//
// 用法（CI 在正式发版路径上带 tag 调用，tag 与声明版本必须一致）：
//   node scripts/check-version.mjs
//   node scripts/check-version.mjs .
//   node scripts/check-version.mjs . gospeak-mobile-v1.4.0-rc.1 mobile
//   node scripts/check-version.mjs gospeak-desktop-v1.4.0-rc.1 desktop
//
// 退出码：0 = 全部一致；1 = 有漂移或参数不合法。

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { androidVersionCode } from "./mobile-version.mjs";
import { RELEASE_COMPONENTS, parseReleaseTag } from "./release-naming.mjs";

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const GRADLE_PATH = "mobile/android/app/build.gradle";
const PBXPROJ_PATH = "mobile/ios/App/App.xcodeproj/project.pbxproj";

function readText(rootDir, path) {
	return readFileSync(resolve(rootDir, path), "utf8");
}

// 派生副本缺失不是"没法校验"，而是一条漂移：发版前文件被删/被改名必须拦下来。
function readTextOrNull(rootDir, path) {
	const full = resolve(rootDir, path);
	return existsSync(full) ? readFileSync(full, "utf8") : null;
}

function fail(message) {
	throw new Error(message);
}

/** 读取 .github/versions/<component>.yaml 的声明版本。 */
export function readDeclaredVersion(rootDir, component) {
	if (!RELEASE_COMPONENTS.includes(component)) {
		fail(
			`unknown component ${JSON.stringify(component)}; expected one of ${RELEASE_COMPONENTS.join(", ")}`,
		);
	}
	const path = `.github/versions/${component}.yaml`;
	if (!existsSync(resolve(rootDir, path))) {
		fail(
			`${path} is missing; ${component} declares its version somewhere else`,
		);
	}
	const match = readText(rootDir, path).match(
		/^version:\s*["']?([^\s#"']+)["']?\s*(?:#.*)?$/m,
	);
	if (!match) fail(`${path} must declare a top-level version`);
	return match[1];
}

function packageVersion(rootDir, path) {
	const text = readTextOrNull(rootDir, path);
	if (text === null) return "";
	const parsed = JSON.parse(text);
	return String(parsed?.version ?? "").trim();
}

/** 收集 path 里 pattern 的所有捕获组（pbxproj 有 Debug/Release 两份配置）。 */
function allMatches(rootDir, path, pattern) {
	const text = readTextOrNull(rootDir, path);
	if (text === null) return [];
	return [...text.matchAll(pattern)].map((match) => match[1]);
}

function compare(label, want, got) {
	return { label, want, got };
}

/**
 * 某组件全部派生副本的期望值与实际值。
 * 文件缺失/字段缺失都会以 got = "" 的形式变成一条漂移，而不是静默跳过。
 */
export function derivedVersions(rootDir, component, version) {
	switch (component) {
		case "web":
			return [
				compare(
					"web/package.json version",
					version,
					packageVersion(rootDir, "web/package.json"),
				),
			];
		case "desktop":
			return [
				compare(
					"desktop/package.json version",
					version,
					packageVersion(rootDir, "desktop/package.json"),
				),
			];
		case "mobile": {
			const code = String(androidVersionCode(version));
			const checks = [
				compare(
					"mobile/package.json version",
					version,
					packageVersion(rootDir, "mobile/package.json"),
				),
			];
			const names = allMatches(
				rootDir,
				GRADLE_PATH,
				/versionName\s+"([^"]*)"/g,
			);
			if (names.length === 0) {
				checks.push(compare(`${GRADLE_PATH} versionName`, version, ""));
			}
			for (const got of names) {
				checks.push(compare(`${GRADLE_PATH} versionName`, version, got));
			}
			const codes = allMatches(rootDir, GRADLE_PATH, /versionCode\s+(\d+)/g);
			if (codes.length === 0) {
				checks.push(compare(`${GRADLE_PATH} versionCode`, code, ""));
			}
			for (const got of codes) {
				checks.push(compare(`${GRADLE_PATH} versionCode`, code, got));
			}
			const marketing = allMatches(
				rootDir,
				PBXPROJ_PATH,
				/MARKETING_VERSION = ([^;]+);/g,
			);
			const current = allMatches(
				rootDir,
				PBXPROJ_PATH,
				/CURRENT_PROJECT_VERSION = ([^;]+);/g,
			);
			if (marketing.length === 0) {
				checks.push(compare(`${PBXPROJ_PATH} MARKETING_VERSION`, version, ""));
			}
			for (const got of marketing) {
				checks.push(
					compare(`${PBXPROJ_PATH} MARKETING_VERSION`, version, got.trim()),
				);
			}
			if (current.length === 0) {
				checks.push(
					compare(`${PBXPROJ_PATH} CURRENT_PROJECT_VERSION`, code, ""),
				);
			}
			for (const got of current) {
				checks.push(
					compare(`${PBXPROJ_PATH} CURRENT_PROJECT_VERSION`, code, got.trim()),
				);
			}
			return checks;
		}
		default:
			return fail(`unknown component ${component}`);
	}
}

/** 派生副本与声明版本的漂移，空数组表示一致。 */
export function collectDrifts(rootDir, component, version) {
	const drifts = derivedVersions(rootDir, component, version)
		.filter((check) => check.want !== check.got)
		.map(
			(check) =>
				`${check.label} = ${check.got === "" ? "(missing)" : check.got}, declared ${check.want}`,
		);
	// pbxproj 的 Debug/Release 两份配置报同一条漂移，别在日志里刷两遍。
	return [...new Set(drifts)];
}

/**
 * 解析本次要校验的组件与版本：
 *  - 给了 tag：tag 必须符合命名规范，且版本与 .github/versions/<component>.yaml 一致；
 *  - 只给组件：只校验该组件的声明版本与派生副本；
 *  - 都没给：校验全部组件。
 */
export function resolveVersionCheck({
	rootDir = DEFAULT_ROOT,
	tag = "",
	component = "",
} = {}) {
	const trimmedTag = String(tag ?? "").trim();
	let target = String(component ?? "").trim();

	if (trimmedTag !== "") {
		const parsed = parseReleaseTag(trimmedTag);
		if (!parsed) {
			fail(
				`not a release tag under the naming convention: ${JSON.stringify(trimmedTag)}`,
			);
		}
		if (target !== "" && target !== parsed.component) {
			fail(`tag ${trimmedTag} belongs to ${parsed.component}, not ${target}`);
		}
		target = parsed.component;
		const declared = readDeclaredVersion(rootDir, target);
		if (declared !== parsed.version) {
			fail(
				`tag ${trimmedTag} carries ${parsed.version}, but .github/versions/${target}.yaml declares ${declared}`,
			);
		}
		return { components: [target], versions: { [target]: declared } };
	}

	if (target !== "") {
		return {
			components: [target],
			versions: { [target]: readDeclaredVersion(rootDir, target) },
		};
	}

	// 只校验本仓库真正声明了的组件：server 的版本文件在 server 子仓库里，
	// 这里跳过而不是报"文件缺失"，否则任意一次无参数调用都会失败。
	const versions = {};
	const components = [];
	for (const name of RELEASE_COMPONENTS) {
		if (!existsSync(resolve(rootDir, `.github/versions/${name}.yaml`)))
			continue;
		versions[name] = readDeclaredVersion(rootDir, name);
		components.push(name);
	}
	if (components.length === 0) {
		fail(`no .github/versions/*.yaml under ${rootDir}`);
	}
	return { components, versions };
}

/** 校验入口：返回 { versions, drifts }，drifts 为空表示一致。 */
export function checkVersions(options = {}) {
	const rootDir = options.rootDir ?? DEFAULT_ROOT;
	const { components, versions } = resolveVersionCheck({ ...options, rootDir });
	const drifts = [];
	for (const component of components) {
		drifts.push(...collectDrifts(rootDir, component, versions[component]));
	}
	return { versions, drifts };
}

function main() {
	const [first, second, third] = process.argv.slice(2);
	let rootDir = DEFAULT_ROOT;
	let tag = "";
	let component = "";

	if (first?.startsWith("gospeak-")) {
		// 省略 root 的写法：node scripts/check-version.mjs <tag> [component]
		tag = first;
		component = second ?? "";
	} else {
		if (first) rootDir = resolve(first);
		tag = second ?? "";
		component = third ?? "";
	}

	let result;
	try {
		result = checkVersions({ rootDir, tag, component });
	} catch (error) {
		process.stderr.write(
			`::error::${error instanceof Error ? error.message : error}\n`,
		);
		process.exitCode = 1;
		return;
	}

	if (result.drifts.length > 0) {
		for (const drift of result.drifts) {
			process.stderr.write(`::error::version drift: ${drift}\n`);
		}
		process.exitCode = 1;
		return;
	}

	const summary = Object.entries(result.versions)
		.map(([name, version]) => `${name} ${version}`)
		.join(", ");
	const suffix = tag ? ` (tag ${tag})` : "";
	console.log(`version check ok: ${summary}${suffix}`);
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(process.argv[1]).href
) {
	main();
}
