// ui-token-ignore-file — 颜色解析器测试，字面颜色是测试输入而非 UI 样式
import { describe, expect, it } from "vitest";
import { parseCssColor, toHex } from "./cssColor";

/**
 * 期望值全部来自真实 Chrome：把同一个颜色喂给 canvas 画一个像素读回 sRGB。
 * 解析器必须和浏览器算出同一个值，否则原生面板会和页面串色。
 */
const CASES: Record<string, string> = {
	// theme.css 实际用到的 oklch（亮色）
	"oklch(98% 0 0)": "#f8f8f8",
	"oklch(0% 0 0)": "#000000",
	"oklch(51.1% 0.262 276.966)": "#4f39f6",
	"oklch(98% 0.005 277)": "#f7f8fc",
	"oklch(0% 0 0 / 60%)": "#00000099",
	"oklch(91% 0 0)": "#e1e1e1",
	"oklch(83.41% 0 0)": "#c8c8c8",
	"oklch(89% 0 0)": "#dbdbdb",
	"oklch(92.78% 0.264 122.962)": "#c8ff00",
	"oklch(18.556% 0.052 122.962)": "#0f1600",
	// theme.css 实际用到的 oklch（暗色）
	"oklch(21% 0.006 277)": "#17181b",
	"oklch(24% 0.008 277)": "#1e1f23",
	"oklch(94% 0.006 277)": "#eaebef",
	"oklch(94% 0.006 277 / 56%)": "#eaebef8f",
	"oklch(56.5% 0.205 277)": "#5d5fea",
	"oklch(30.5% 0.008 277)": "#2e2f33",
	// 色域边界：这三个超出 sRGB，浏览器裁到色域内
	"oklch(64.84% 0.293 29.349)": "#ff0000",
	"oklch(85.72% 0.266 158.53)": "#00ff8a",
	"oklch(91.01% 0.212 100.5)": "#ffe200",
	// 其它色彩空间
	"oklab(0.5 0.1 -0.1)": "#81459a",
	"oklch(0.6 0.2 345)": "#cd3f9b",
	"color(srgb 0.5 0 0.5)": "#800080",
	"hsl(0 100% 50%)": "#ff0000",
	"hsl(120deg 100% 50% / 40%)": "#00ff0066",
	// 传统语法
	"rgb(1 2 3)": "#010203",
	"rgb(1, 2, 3)": "#010203",
	"#abc": "#aabbcc",
	"#abcd": "#aabbccdd",
	"#aabbccdd": "#aabbccdd",
	white: "#ffffff",
	black: "#000000",
	transparent: "#00000000",
};

describe("parseCssColor", () => {
	it.each(Object.entries(CASES))("%s → %s", (input, expected) => {
		const parsed = parseCssColor(input);
		expect(parsed, input).not.toBeNull();
		expect(toHex(parsed as NonNullable<typeof parsed>)).toBe(expected);
	});

	it("按 8 位量化，不做 canvas 那种预乘", () => {
		// canvas 读回 rgb(1 2 3 / 50%) 会得到 #02020480（预乘再还原的误差）。
		expect(toHex(parseCssColor("rgb(1 2 3 / 50%)") as never)).toBe("#01020380");
	});

	it("无法解析时返回 null，调用方保留自己的默认值", () => {
		for (const input of [
			"",
			"currentcolor",
			"not-a-color",
			"color-mix(in oklab, red, blue)",
			"oklch(60% 0.2)",
			"rgb(1 2)",
		]) {
			expect(parseCssColor(input), input).toBeNull();
		}
	});
});
