import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, "preload_clientlog.js"), "utf8");

const tick = () => new Promise((resolve) => setImmediate(resolve));

/**
 * 在沙箱里执行 preload。window.mygo 用最小的假 runtime 顶替：
 * call(name, ...args) 记录调用，按需成功或失败。
 */
function loadPreload({ failFirst = false, withoutRuntime = false } = {}) {
	const calls = [];
	const timers = [];
	const failures = failFirst ? 1 : 0;
	let remainingFailures = failures;

	const call = async (name, ...args) => {
		calls.push({ name, args });
		if (remainingFailures > 0) {
			remainingFailures -= 1;
			throw new Error("host not ready");
		}
		return undefined;
	};

	const window = withoutRuntime ? {} : { mygo: { call } };
	const context = vm.createContext({
		window,
		setTimeout: (fn, ms) => {
			const timer = { fn, ms, cancelled: false };
			timers.push(timer);
			return timer;
		},
		clearTimeout: (timer) => {
			if (timer) timer.cancelled = true;
		},
		Object,
	});
	vm.runInContext(source, context, { filename: "preload_clientlog.js" });
	return { window, calls, timers };
}

test("exposes one frozen namespace and no bare global hooks", () => {
	const { window } = loadPreload();

	assert.deepEqual(Object.getOwnPropertyNames(window).sort(), [
		"__gospeakHostLog",
		"mygo",
	]);
	// 旧的全局崩溃钩子已经移除：页面主世界不再多一个可调用的宿主函数。
	assert.equal(window.__gospeakReportFatal, undefined);

	const bridge = window.__gospeakHostLog;
	assert.equal(Object.isFrozen(bridge), true);
	assert.deepEqual(Object.keys(bridge).sort(), ["enqueue", "reportFatal"]);
	assert.equal(typeof bridge.enqueue, "function");
	assert.equal(typeof bridge.reportFatal, "function");

	const descriptor = Object.getOwnPropertyDescriptor(window, "__gospeakHostLog");
	assert.equal(descriptor.writable, false);
	assert.equal(descriptor.configurable, false);
	assert.equal(descriptor.enumerable, false);
});

test("does not widen window.mygo", () => {
	const { window } = loadPreload();
	assert.deepEqual(Object.getOwnPropertyNames(window.mygo), ["call"]);
});

test("does nothing when the MyGo runtime is missing", () => {
	const { window } = loadPreload({ withoutRuntime: true });
	assert.deepEqual(Object.getOwnPropertyNames(window), []);
});

test("appends queued entries through ClientLog.Append", async () => {
	const { window, calls } = loadPreload();
	const entry = { id: "1", ts: 1, level: "error", scope: "window.error", message: "boom" };

	window.__gospeakHostLog.enqueue(entry);
	await tick();
	await tick();

	assert.equal(calls.length, 1);
	assert.equal(calls[0].name, "ClientLog.Append");
	assert.deepEqual(calls[0].args, [entry]);
});

test("retries a failed append instead of stranding the entry", async () => {
	const { window, calls, timers } = loadPreload({ failFirst: true });
	const entry = { id: "2", ts: 2, level: "warn", scope: "ui", message: "slow host" };

	window.__gospeakHostLog.enqueue(entry);
	await tick();
	await tick();

	assert.equal(calls.length, 1, "the first append was attempted");
	assert.equal(timers.length, 1, "a retry was scheduled after the failure");
	assert.equal(timers[0].ms, 2000);
	assert.equal(timers[0].cancelled, false);

	// 没有新的日志：只有定时器能把滞留的条目送出去。
	timers[0].fn();
	await tick();
	await tick();

	assert.equal(calls.length, 2, "the retry reached the host");
	assert.deepEqual(calls[1].args, [entry]);
	assert.equal(timers.length, 1, "a successful retry schedules nothing new");
});

test("sends the fatal report through the host binding", async () => {
	const { window, calls } = loadPreload();

	window.__gospeakHostLog.reportFatal("页面挂了", "白屏超过 10s");
	await tick();

	assert.equal(calls.length, 1);
	assert.equal(calls[0].name, "ClientLog.ReportFatal");
	assert.deepEqual(calls[0].args, ["页面挂了", "白屏超过 10s"]);
});
