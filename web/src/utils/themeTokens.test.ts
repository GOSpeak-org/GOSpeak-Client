// ui-token-ignore-file — 主题 token 测试，字面 oklch 是测试输入而非 UI 样式
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveThemeTokens } from "./themeTokens";

/**
 * token 读取层的行为：它不复制任何色值，而是让样式系统解析后交给解析器转换。
 * 断言落在「读到了什么 / 读不到怎么办」，而不是具体色值 —— 色值由 theme.css
 * 决定，抄一份到测试里就变成了第二个事实源。
 */
const TOKENS = [
	"--background",
	"--card",
	"--border",
	"--foreground",
	"--muted-foreground",
	"--primary",
	"--primary-foreground",
	"--destructive",
	"--success",
	"--warning",
];

afterEach(() => {
	for (const name of TOKENS) {
		document.documentElement.style.removeProperty(name);
	}
	document.documentElement.style.removeProperty("--radius");
});

describe("resolveThemeTokens", () => {
	it("把每个 token 都读成 sRGB 十六进制", () => {
		const values: Record<string, string> = {
			"--background": "oklch(98% 0 0)",
			"--card": "oklch(24% 0.008 277)",
			"--border": "oklch(30.5% 0.008 277)",
			"--foreground": "oklch(94% 0.006 277)",
			"--muted-foreground": "oklch(94% 0.006 277 / 56%)",
			"--primary": "oklch(51.1% 0.262 276.966)",
			"--primary-foreground": "oklch(98% 0.005 277)",
			"--destructive": "oklch(64.84% 0.293 29.349)",
			"--success": "oklch(85.72% 0.266 158.53)",
			"--warning": "oklch(91.01% 0.212 100.5)",
		};
		for (const [name, value] of Object.entries(values)) {
			document.documentElement.style.setProperty(name, value);
		}
		document.documentElement.style.setProperty("--radius", "8px");

		const tokens = resolveThemeTokens(true);
		expect(tokens).not.toBeNull();
		expect(tokens?.dark).toBe(true);
		expect(tokens?.surface).toMatch(/^#([0-9a-f]{6}|[0-9a-f]{8})$/);
		expect(tokens?.textMuted).toMatch(/^#([0-9a-f]{6}|[0-9a-f]{8})$/);
		expect(tokens?.radius).toBe(8);
		expect(tokens?.spacing).toBe(4);
	});

	it("变量没定义时留空，宿主保留自己的默认调色板", () => {
		const tokens = resolveThemeTokens(false);
		expect(tokens?.surface).toBe("");
		expect(tokens?.accent).toBe("");
		expect(tokens?.radius).toBe(0);
	});

	it("color-mix 派生的半透明表面也能读出来", () => {
		// 自定义背景玻璃层就是这种写法（theme.css 的 html.bg-custom）。
		document.documentElement.style.setProperty(
			"--card",
			"color-mix(in oklab, oklch(24% 0.008 277) 68%, transparent)",
		);
		const tokens = resolveThemeTokens(true);
		// 68% 不透明度：alpha 通道必须真的带出来，而不是被压成不透明。
		expect(tokens?.surface).toMatch(/^#[0-9a-f]{6}[0-9a-f]{2}$/);
		expect(tokens?.surface.slice(7)).not.toBe("ff");
	});

	it("没有 DOM 时返回 null，宿主保持自己的默认调色板", () => {
		vi.stubGlobal("document", undefined);
		try {
			expect(resolveThemeTokens(false)).toBeNull();
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
