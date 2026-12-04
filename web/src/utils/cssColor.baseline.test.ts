// ui-token-ignore-file — 颜色解析器对照测试，字面 oklch 是测试输入而非 UI 样式
import { describe, expect, it } from "vitest";
import { BROWSER_SRGB_BASELINE } from "./__fixtures__/browserColorBaseline";
import { parseCssColor, toHex } from "./cssColor";

/**
 * 解析器 vs 真实浏览器。
 *
 * 基准是 Chrome 输出的 `color(srgb r g b / a)` 浮点值（未量化），所以比的是
 * **色彩空间转换本身**。色域外的颜色（如 oklch(85.72% 0.266 158.53)）浏览器
 * 会序列化成负值或大于 1 的分量，最终渲染时裁到色域内，这里同样先裁再比。
 *
 * 判定标准：
 * 1. 未量化偏差 < 半个量化步（0.5/255）—— 转换本身对得上，不是四舍五入掩盖的；
 * 2. 量化后最大差 ≤ 1 级 —— 落在 .5 边界的颜色会差 1，人眼看不出。
 */

/** 半个 8 位量化步长，在 0-255 空间。 */
const HALF_STEP = 0.5;

/** 量化后允许的最大差：1 级是 .5 边界上的舍入方向不同。 */
const MAX_BYTE_DIFF = 1;

interface Oracle {
	r: number;
	g: number;
	b: number;
	a: number;
}

/** 把基准的 `color(srgb ...)` 字符串读成 0-255 分量。 */
function readOracle(value: string): Oracle | null {
	const match =
		/^color\(srgb ([\d.eE+-]+) ([\d.eE+-]+) ([\d.eE+-]+)(?: \/ ([\d.eE+-]+))?\)$/.exec(
			value.trim(),
		);
	if (!match) return null;
	return {
		r: Number.parseFloat(match[1] as string) * 255,
		g: Number.parseFloat(match[2] as string) * 255,
		b: Number.parseFloat(match[3] as string) * 255,
		a: match[4] === undefined ? 1 : Number.parseFloat(match[4]),
	};
}

/** 浏览器最终渲染时会把色域外的分量裁掉。 */
function clampChannel(value: number): number {
	return Math.min(255, Math.max(0, value));
}

const ENTRIES = Object.entries(BROWSER_SRGB_BASELINE);

describe("parseCssColor 对齐浏览器", () => {
	it("覆盖 theme.css 的全部颜色", () => {
		expect(ENTRIES.length).toBeGreaterThan(100);
	});

	it("未量化偏差小于半个量化步", () => {
		let worst = 0;
		let worstCase = "";
		for (const [input, oracle] of ENTRIES) {
			const parsed = parseCssColor(input);
			const expected = readOracle(oracle);
			expect(parsed, input).not.toBeNull();
			expect(expected, oracle).not.toBeNull();
			if (!parsed || !expected) continue;

			for (const channel of ["r", "g", "b"] as const) {
				const diff = Math.abs(
					parsed[channel] - clampChannel(expected[channel]),
				);
				if (diff > worst) {
					worst = diff;
					worstCase = input;
				}
			}
			const alphaDiff = Math.abs(parsed.a - expected.a) * 255;
			if (alphaDiff > worst) {
				worst = alphaDiff;
				worstCase = input;
			}
		}
		expect(worst, `最大偏差出现在 ${worstCase}`).toBeLessThan(HALF_STEP);
	});

	it("量化后与浏览器最多差 1 级", () => {
		let worst = 0;
		let worstCase = "";
		for (const [input, oracle] of ENTRIES) {
			const parsed = parseCssColor(input);
			const expected = readOracle(oracle);
			if (!parsed || !expected) continue;

			const ours = toHex(parsed);
			const want = ["r", "g", "b"]
				.map((channel) =>
					Math.round(clampChannel(expected[channel as "r" | "g" | "b"]))
						.toString(16)
						.padStart(2, "0"),
				)
				.join("");

			// 只比 RGB 三个字节：alpha 由 theme.css 原样给出，不参与色彩空间转换。
			for (let i = 0; i < 3; i += 1) {
				const diff = Math.abs(
					Number.parseInt(ours.slice(1 + i * 2, 3 + i * 2), 16) -
						Number.parseInt(want.slice(i * 2, i * 2 + 2), 16),
				);
				if (diff > worst) {
					worst = diff;
					worstCase = input;
				}
			}
		}
		expect(worst, `最大差出现在 ${worstCase}`).toBeLessThanOrEqual(
			MAX_BYTE_DIFF,
		);
	});
});
