// ui-token-ignore-file — CSS 颜色解析器，注释里的字面颜色是解析样例而非 UI 样式
/**
 * CSS 颜色解析：把浏览器算出的颜色字符串解析成 sRGB 分量。
 *
 * 为什么需要它：theme.css 用 oklch 定义 token，派生的还有 color-mix。
 * `getComputedStyle(el).color` 只负责展开 var() 与 color-mix，序列化结果仍是
 * 现代色彩空间（`oklch(0.24 0.008 277)`、`oklab(...)`、`color(srgb ...)`），
 * 而宿主 ui.Hex 只接受 sRGB 十六进制。这里做最后一步：色彩空间转换 + 8 位量化。
 *
 * 不用 canvas 读像素：canvas 按预乘 alpha 存储，带透明度的颜色读回来是错的
 * （`rgb(1 2 3 / 50%)` 会读成 `#02020480`），而 token 里 --muted-foreground 这类
 * 半透明值很常见。
 */

export interface Rgba {
	/** 0-255 */
	r: number;
	/** 0-255 */
	g: number;
	/** 0-255 */
	b: number;
	/** 0-1 */
	a: number;
}

/** 把颜色格式化成 `#rrggbb`，带透明度时是 `#rrggbbaa`。 */
export function toHex({ r, g, b, a }: Rgba): string {
	const byte = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 255);
	const hex = (n: number) => byte(n).toString(16).padStart(2, "0");
	const rgb = `#${hex(r / 255)}${hex(g / 255)}${hex(b / 255)}`;
	const alpha = byte(a);
	return alpha === 255 ? rgb : `${rgb}${alpha.toString(16).padStart(2, "0")}`;
}

/** 解析一个 CSS 颜色；无法解析（未知函数、`currentcolor` 等）返回 null。 */
export function parseCssColor(input: string): Rgba | null {
	const text = input.trim().toLowerCase();
	if (!text) return null;
	if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

	if (text.startsWith("#")) return parseHex(text.slice(1));
	// theme.css 与浏览器序列化只会用到这两个具名色；其它具名色不该出现在
	// token 里，遇到就当作无法解析，让调用方保留自己的默认值。
	if (text === "white") return { r: 255, g: 255, b: 255, a: 1 };
	if (text === "black") return { r: 0, g: 0, b: 0, a: 1 };

	const call = /^([a-z-]+)\(([\s\S]*)\)$/.exec(text);
	if (!call) return null;
	const [, name, body] = call;
	const [main, alphaPart] = splitAlpha(body);
	const alpha = alphaPart === undefined ? 1 : parseAlpha(alphaPart);
	if (alpha === null) return null;
	const parts = splitComponents(main);

	switch (name) {
		case "rgb":
		case "rgba": {
			const channels = parseRgbChannels(parts);
			return channels && { ...channels, a: alpha };
		}
		case "hsl":
		case "hsla": {
			const hsl = parseHsl(parts);
			return hsl && { ...hslToRgb(hsl), a: alpha };
		}
		case "hwb": {
			const hwb = parseHwb(parts);
			return hwb && { ...hwbToRgb(hwb), a: alpha };
		}
		case "oklab":
		case "oklch": {
			const lab = parseOklab(name, parts);
			return lab && { ...oklabToRgb(lab), a: alpha };
		}
		case "lab":
		case "lch": {
			const lab = parseLab(name, parts);
			return lab && { ...labToRgb(lab), a: alpha };
		}
		case "color": {
			const rgb = parseColorFunction(parts);
			return rgb && { ...rgb, a: alpha };
		}
		default:
			return null;
	}
}

function parseHex(hex: string): Rgba | null {
	if (!/^[0-9a-f]+$/.test(hex)) return null;
	const expand = (s: string) => (s.length === 1 ? s + s : s);
	switch (hex.length) {
		case 3:
		case 4: {
			const [r, g, b, a = "ff"] = hex.split("").map(expand);
			return fromBytes(r, g, b, a);
		}
		case 6:
		case 8: {
			const bytes = hex.match(/.{2}/g);
			if (!bytes) return null;
			return fromBytes(bytes[0], bytes[1], bytes[2], bytes[3] ?? "ff");
		}
		default:
			return null;
	}
}

function fromBytes(r: string, g: string, b: string, a: string): Rgba {
	return {
		r: Number.parseInt(r, 16),
		g: Number.parseInt(g, 16),
		b: Number.parseInt(b, 16),
		a: Number.parseInt(a, 16) / 255,
	};
}

/** 按 CSS 语法拆出 `/ alpha` 部分；返回值里的 undefined 表示没有 alpha。 */
function splitAlpha(body: string): [string, string | undefined] {
	const at = body.lastIndexOf("/");
	if (at < 0) return [body, undefined];
	return [body.slice(0, at), body.slice(at + 1)];
}

/** 拆出各分量：兼容逗号语法与空格语法。 */
function splitComponents(body: string): string[] {
	return body
		.trim()
		.split(/[\s,]+/)
		.filter(Boolean);
}

function parseAlpha(text: string): number | null {
	const value = parseNumberOrPercent(text.trim());
	if (value === null) return null;
	return Math.min(1, Math.max(0, value));
}

/** 解析数字或百分比；`%` 按 0-1 归一（调用方决定量纲）。 */
function parseNumberOrPercent(text: string): number | null {
	const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%?)$/.exec(text);
	if (!match) return null;
	const value = Number.parseFloat(match[1] as string);
	if (!Number.isFinite(value)) return null;
	return match[2] === "%" ? value / 100 : value;
}

/** 解析角度：支持 deg / grad / rad / turn，无单位按 deg。 */
function parseAngle(text: string): number | null {
	const match =
		/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)?$/.exec(text);
	if (!match) return null;
	const value = Number.parseFloat(match[1] as string);
	if (!Number.isFinite(value)) return null;
	switch (match[2]) {
		case "grad":
			return (value * 360) / 400;
		case "rad":
			return (value * 180) / Math.PI;
		case "turn":
			return value * 360;
		default:
			return value;
	}
}

function parseRgbChannels(
	parts: string[],
): { r: number; g: number; b: number } | null {
	if (parts.length !== 3) return null;
	const [r, g, b] = parts.map(parseNumberOrPercent);
	if (r === null || g === null || b === null) return null;
	// 百分比按 0-100% 映射到 0-255。
	const scale = (raw: string, value: number) =>
		raw.endsWith("%") ? value * 255 : value;
	return {
		r: clampByte(scale(parts[0] as string, r)),
		g: clampByte(scale(parts[1] as string, g)),
		b: clampByte(scale(parts[2] as string, b)),
	};
}

function clampByte(value: number): number {
	return Math.min(255, Math.max(0, value));
}

interface Hsl {
	h: number;
	s: number;
	w: number;
}

function parseHsl(parts: string[]): Hsl | null {
	if (parts.length !== 3) return null;
	const h = parseAngle(parts[0] as string);
	const s = parseNumberOrPercent(parts[1] as string);
	const l = parseNumberOrPercent(parts[2] as string);
	if (h === null || s === null || l === null) return null;
	return { h, s: Math.min(1, Math.max(0, s)), w: Math.min(1, Math.max(0, l)) };
}

function hslToRgb({ h, s, w }: Hsl): { r: number; g: number; b: number } {
	const hue = ((h % 360) + 360) % 360;
	const chroma = (1 - Math.abs(2 * w - 1)) * s;
	const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
	const m = w - chroma / 2;
	const [r, g, b] =
		hue < 60
			? [chroma, x, 0]
			: hue < 120
				? [x, chroma, 0]
				: hue < 180
					? [0, chroma, x]
					: hue < 240
						? [0, x, chroma]
						: hue < 300
							? [x, 0, chroma]
							: [chroma, 0, x];
	return {
		r: clampByte((r + m) * 255),
		g: clampByte((g + m) * 255),
		b: clampByte((b + m) * 255),
	};
}

interface Hwb {
	h: number;
	w: number;
	b: number;
}

function parseHwb(parts: string[]): Hwb | null {
	if (parts.length !== 3) return null;
	const h = parseAngle(parts[0] as string);
	const w = parseNumberOrPercent(parts[1] as string);
	const b = parseNumberOrPercent(parts[2] as string);
	if (h === null || w === null || b === null) return null;
	return { h, w: Math.min(1, Math.max(0, w)), b: Math.min(1, Math.max(0, b)) };
}

function hwbToRgb({ h, w, b }: Hwb): { r: number; g: number; b: number } {
	if (w + b >= 1) {
		const gray = (w / (w + b)) * 255;
		return { r: gray, g: gray, b: gray };
	}
	const pure = hslToRgb({ h, s: 1, w: 0.5 });
	const mix = (channel: number) => (channel / 255) * (1 - w - b) + w;
	return {
		r: clampByte(mix(pure.r) * 255),
		g: clampByte(mix(pure.g) * 255),
		b: clampByte(mix(pure.b) * 255),
	};
}

interface Oklab {
	l: number;
	a: number;
	b: number;
}

function parseOklab(name: string, parts: string[]): Oklab | null {
	if (parts.length !== 3) return null;
	const l = parseNumberOrPercent(parts[0] as string);
	if (l === null) return null;
	if (name === "oklab") {
		const a = parseNumberOrPercent(parts[1] as string);
		const b = parseNumberOrPercent(parts[2] as string);
		if (a === null || b === null) return null;
		return { l, a, b };
	}
	const chroma = parseNumberOrPercent(parts[1] as string);
	const hue = parseAngle(parts[2] as string);
	if (chroma === null || hue === null) return null;
	const radians = (hue * Math.PI) / 180;
	return { l, a: chroma * Math.cos(radians), b: chroma * Math.sin(radians) };
}

interface Lab {
	l: number;
	a: number;
	b: number;
}

function parseLab(name: string, parts: string[]): Lab | null {
	if (parts.length !== 3) return null;
	const l = parseNumberOrPercent(parts[0] as string);
	if (l === null) return null;
	if (name === "lab") {
		const a = parseNumberOrPercent(parts[1] as string);
		const b = parseNumberOrPercent(parts[2] as string);
		if (a === null || b === null) return null;
		return { l, a, b };
	}
	const chroma = parseNumberOrPercent(parts[1] as string);
	const hue = parseAngle(parts[2] as string);
	if (chroma === null || hue === null) return null;
	const radians = (hue * Math.PI) / 180;
	return { l, a: chroma * Math.cos(radians), b: chroma * Math.sin(radians) };
}

/** Oklab → 线性 sRGB → gamma 编码，越界按浏览器行为裁到色域内。 */
function oklabToRgb({ l, a, b }: Oklab): { r: number; g: number; b: number } {
	const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
	const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
	const s_ = l - 0.0894841775 * a - 1.291485548 * b;
	const ll = l_ * l_ * l_;
	const mm = m_ * m_ * m_;
	const ss = s_ * s_ * s_;
	return linearToRgb(
		4.0767416621 * ll - 3.3077115913 * mm + 0.2309699292 * ss,
		-1.2684380046 * ll + 2.6097574011 * mm - 0.3413193965 * ss,
		-0.0041960863 * ll - 0.7034186147 * mm + 1.707614701 * ss,
	);
}

/** CIE Lab/LCH（D50 白点，CSS 规定）→ XYZ(D50) → 适应到 D65 → sRGB。 */
function labToRgb({ l, a, b }: Lab): { r: number; g: number; b: number } {
	const fy = (l + 16) / 116;
	const fx = fy + a / 500;
	const fz = fy - b / 200;
	const inverse = (t: number) => {
		const t3 = t * t * t;
		return t3 > 216 / 24389 ? t3 : (116 * t - 16) / 903.3;
	};
	// D50 参考白
	const x50 = 0.3457 / 0.3585;
	const y50 = 1;
	const z50 = (1 - 0.3457 - 0.3585) / 0.3585;
	const xyzD50 = {
		x: inverse(fx) * x50,
		y: inverse(fy) * y50,
		z: inverse(fz) * z50,
	};
	// Bradford 适应 D50 → D65
	const x =
		0.9554734215 * xyzD50.x - 0.0230985303 * xyzD50.y + 0.0632592327 * xyzD50.z;
	const y =
		-0.02836971 * xyzD50.x + 1.0099950352 * xyzD50.y + 0.0210414056 * xyzD50.z;
	const z =
		0.0123140122 * xyzD50.x - 0.0205076494 * xyzD50.y + 1.3303659261 * xyzD50.z;
	return linearToRgb(
		3.2409699419 * x - 1.5373831776 * y - 0.4986107603 * z,
		-0.9692436363 * x + 1.8759675015 * y + 0.0415550574 * z,
		0.0556300797 * x - 0.2039769589 * y + 1.0569715142 * z,
	);
}

/** 线性 sRGB → 8 位 sRGB，裁掉色域外的分量。 */
function linearToRgb(r: number, g: number, b: number) {
	const encode = (value: number) => {
		const c = Math.min(1, Math.max(0, value));
		return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
	};
	return {
		r: clampByte(encode(r) * 255),
		g: clampByte(encode(g) * 255),
		b: clampByte(encode(b) * 255),
	};
}

function parseColorFunction(
	parts: string[],
): { r: number; g: number; b: number } | null {
	const [space, ...rest] = parts;
	if (space !== "srgb" || rest.length !== 3) return null;
	const channels = rest.map(parseNumberOrPercent);
	if (channels.some((c) => c === null)) return null;
	return {
		r: clampByte((channels[0] as number) * 255),
		g: clampByte((channels[1] as number) * 255),
		b: clampByte((channels[2] as number) * 255),
	};
}
