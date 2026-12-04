import { bridge, command } from "../bridge";
import { isDesktop } from "../runtime";

/**
 * 原生界面（托盘面板、覆盖层 HUD）使用的调色板。
 *
 * 单一事实源是 `packages/components/src/theme.css`：Web 侧用 canvas 把 CSS 变量
 * 解析成十六进制再推给宿主（见 web/src/utils/themeTokens.ts），这里只负责传输。
 * 字段与 desktop/apptheme.go 的 ThemeTokens 一一对应。
 */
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

/** 原生界面的主题桥。 */
export interface AppTheme {
	/** 推送当前主题的调色板；宿主用它构造 ui.Theme。 */
	setTokens(tokens: ThemeTokens): Promise<void>;
}

const webFallback: AppTheme = {
	async setTokens() {},
};

const native: AppTheme = {
	setTokens: (tokens) =>
		bridge.invoke(command("AppTheme", "SetTokens"), tokens),
};

/** 桌面宿主里返回原生主题桥，浏览器里返回空实现。 */
export function createAppTheme(): AppTheme {
	return isDesktop() ? native : webFallback;
}
