import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// 拦截器与续期逻辑读写 window.location / localStorage / sessionStorage
		environment: "jsdom",
		include: ["src/**/*.{test,spec}.ts"],
	},
});
