import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// 音频图要靠 Web Audio / window 手势监听，测试里用假 AudioContext 顶替
		environment: "jsdom",
		include: ["src/**/*.{test,spec}.ts"],
	},
});
