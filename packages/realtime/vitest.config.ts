import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// 传输层读写 WebSocket / BroadcastChannel / navigator.locks，需要浏览器环境
		environment: "jsdom",
		include: ["src/**/*.{test,spec}.ts"],
	},
});
