import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// 诊断设施读写 window / IndexedDB，日志文案断言需要固定中文 locale
		environment: "jsdom",
		setupFiles: ["./vitest.setup.ts"],
		include: ["src/**/*.{test,spec}.ts"],
	},
});
