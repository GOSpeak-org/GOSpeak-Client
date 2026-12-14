import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// 语言探测与持久化依赖 localStorage / document，语言切换测试需要 DOM
		environment: "jsdom",
		setupFiles: ["./vitest.setup.ts"],
		include: ["src/**/*.{test,spec}.{ts,tsx}"],
	},
});
