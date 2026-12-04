// ui-token-ignore-file — 缺失变量的哨兵色是解析哨兵，不是 UI 样式字面色
import { parseCssColor, toHex } from "./cssColor";

/**
 * 把 theme.css 的 CSS token 读成宿主能用的十六进制颜色。
 *
 * 颜色单一来源仍是 packages/components/src/theme.css：这里不复制任何色值，
 * 而是让浏览器的样式系统解析 var() / color-mix，再用 cssColor 做色彩空间
 * 转换（oklch → sRGB）。因此换肤、明暗切换、高对比度偏好、自定义背景玻璃层
 * 都会自动反映到原生托盘面板与覆盖层 HUD。
 */

/** 宿主 ui.Theme 需要的调色板，字段与 desktop/apptheme.go 的 ThemeTokens 一一对应。 */
export interface ThemeTokens {
	dark: boolean;
	background: string;
	surface: string;
	surfaceHover: string;
	surfacePressed: string;
	border: string;
	text: string;
	textMuted: string;
	accent: string;
	accentHover: string;
	accentPressed: string;
	accentText: string;
	danger: string;
	success: string;
	warning: string;
	radius: number;
	spacing: number;
}

/**
 * CSS 变量 → 宿主字段。左侧是本仓唯一的事实源，右侧只是宿主的字段名。
 *
 * - surface 用 --card（面板/卡片面），与 theme.css 的亮度阶梯约定一致；
 * - textMuted 用 --muted-foreground（次要文字），不再额外调透明度；
 * - accent 用 --primary（品牌主色），不是 --accent（那是青柠强调色）。
 */
const COLOR_TOKENS = {
	background: "--background",
	surface: "--card",
	border: "--border",
	text: "--foreground",
	textMuted: "--muted-foreground",
	accent: "--primary",
	accentText: "--primary-foreground",
	danger: "--destructive",
	success: "--success",
	warning: "--warning",
} as const;

const RADIUS_TOKEN = "--radius";

/**
 * 变量不存在时的哨兵色：`var(--x, <哨兵>)` 命中缺省值，读回来就是它，
 * 于是「没定义」和「定义了黑色」不会混淆。
 */
const MISSING_SENTINEL = "rgb(1 2 3)";

/** 读一个 CSS 变量在当前主题下的 sRGB 十六进制值；读不到返回空串。 */
interface ColorReader {
	read(variable: string): string;
	dispose(): void;
}

function createColorReader(): ColorReader | null {
	if (typeof document === "undefined") return null;
	const probe = document.createElement("div");
	// 探针挂在 body 上，才能继承 <html data-theme> 上的主题变量；
	// 零尺寸、不可交互，不影响布局与命中测试。
	probe.style.cssText =
		"position:fixed;left:-9999px;top:0;width:0;height:0;pointer-events:none;";
	document.body.appendChild(probe);

	return {
		read(variable) {
			// 交给样式系统展开 var() 与 color-mix，返回现代色彩空间字符串。
			probe.style.color = `var(${variable}, ${MISSING_SENTINEL})`;
			const resolved = getComputedStyle(probe).color;
			if (!resolved) return "";
			const parsed = parseCssColor(resolved);
			if (!parsed) return "";
			// 哨兵命中说明变量没定义：返回空串，宿主保留自己的默认值。
			if (parsed.r === 1 && parsed.g === 2 && parsed.b === 3) return "";
			return toHex(parsed);
		},
		dispose() {
			probe.remove();
		},
	};
}

/** 读一个像素度量（如 --radius: 8px）；解析失败返回 0，宿主用自己的默认值。 */
function readMetric(variable: string): number {
	if (typeof document === "undefined") return 0;
	const raw = getComputedStyle(document.documentElement).getPropertyValue(
		variable,
	);
	const value = Number.parseFloat(raw);
	return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * 解析当前主题的宿主调色板。
 *
 * 必须在 <html data-theme> 已切到目标主题之后调用（themeStore.applyTheme 之后），
 * 否则读到的是上一套主题的颜色。
 */
export function resolveThemeTokens(isDark: boolean): ThemeTokens | null {
	const reader = createColorReader();
	if (!reader) return null;
	try {
		const surface = reader.read(COLOR_TOKENS.surface);
		return {
			dark: isDark,
			background: reader.read(COLOR_TOKENS.background),
			surface,
			// 悬停/按下由表面派生：宿主只用它们画按钮反馈，保持同一色相。
			surfaceHover: surface,
			surfacePressed: surface,
			border: reader.read(COLOR_TOKENS.border),
			text: reader.read(COLOR_TOKENS.text),
			textMuted: reader.read(COLOR_TOKENS.textMuted),
			accent: reader.read(COLOR_TOKENS.accent),
			accentHover: reader.read(COLOR_TOKENS.accent),
			accentPressed: reader.read(COLOR_TOKENS.accent),
			accentText: reader.read(COLOR_TOKENS.accentText),
			danger: reader.read(COLOR_TOKENS.danger),
			success: reader.read(COLOR_TOKENS.success),
			warning: reader.read(COLOR_TOKENS.warning),
			radius: readMetric(RADIUS_TOKEN),
			// 宿主 ui.Theme 的间距单位就是 4，与 theme.css 无关，固定传 4。
			spacing: 4,
		};
	} finally {
		reader.dispose();
	}
}
