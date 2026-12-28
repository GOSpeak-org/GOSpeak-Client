import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@gospeak/components";
import { Moon, Sun } from "lucide-react";
import NotificationButton from "@/components/common/notificationButton";
import ConnectionIndicator from "@/components/common/connectionIndicator";
import LanguageSwitcher from "@/components/common/languageSwitcher";
import { useRouteTitle } from "@/hooks/useRouteTitle";
import { toggleDark, useThemeStore } from "@/stores/themeStore";
import { t } from "@gospeak/i18n";

interface AppTitleBarProps {
	/** 已登录页面才显示连接状态。 */
	showConnection?: boolean;
}

/** 标题是标题栏唯一依赖路由的部分；订阅隔离在这里，品牌与操作区不随切页重渲染。 */
function RouteTitle() {
	const title = useRouteTitle();
	return <span className="text-xs font-medium">{title}</span>;
}

/**
 * 窗口标题栏。整条栏是窗口拖拽区（MyGo 的 --app-region: drag），
 * 左右内边距吃 MyGo 注入的 --mygo-titlebar-inset-*，给系统窗口按钮让位：
 * macOS 红绿灯在左、Windows / Linux 按钮在右、全屏时归零，都不需要平台分支。
 */
export default function AppTitleBar({
	showConnection = false,
}: AppTitleBarProps) {
	const isDark = useThemeStore((s) => s.isDark);

	return (
		<div
			className="app-titlebar bg-background text-foreground relative flex shrink-0 select-none items-center gap-2 overflow-hidden text-xs [--app-region:drag]"
			style={{
				height: "var(--mygo-titlebar-height, 28px)",
				// 系统按钮的 inset 之外再留 12px，字标不贴红绿灯 / Windows 按钮
				paddingLeft: "calc(var(--mygo-titlebar-inset-left, 0px) + 12px)",
				paddingRight: "calc(var(--mygo-titlebar-inset-right, 0px) + 12px)",
				boxShadow: "inset 0 -1px 0 var(--border)",
			}}
		>
			<div className="flex shrink-0 items-center gap-1.5">
				<img
					src="/favicon-256.png"
					alt="GOSpeak"
					className="border-foreground/10 size-4 rounded-sm border"
				/>
				<span className="text-xs font-semibold tracking-wide">
					GO<span className="text-primary">Speak</span>
				</span>
			</div>
			<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
				<RouteTitle />
			</div>
			{/* 右侧操作区显式 no-drag：MyGo 只自动排除 button / a / input 这类交互元素，
			    区块内的留白和状态点仍会被当成拖拽区，点下去会误拖窗口。
			    栏的其余部分（字标、标题、空白）保持 --app-region: drag，
			    窗口照样靠标题栏拖动。 */}
			<div className="ml-auto flex shrink-0 items-center gap-1 [--app-region:no-drag]">
				{showConnection && <ConnectionIndicator />}
				<NotificationButton />
				<LanguageSwitcher />
				<TooltipProvider delayDuration={150}>
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								type="button"
								className="hover:bg-muted flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1 text-xs transition-colors"
								onClick={() => toggleDark()}
								aria-label={isDark ? t("切换到浅色") : t("切换到深色")}
							>
								<span className="text-muted-foreground text-xs">
									{isDark ? t("深色") : t("浅色")}
								</span>
								{isDark ? (
									<Moon className="size-4" />
								) : (
									<Sun className="size-4" />
								)}
							</button>
						</TooltipTrigger>
						<TooltipContent side="bottom">
							{isDark ? t("切换到浅色") : t("切换到深色")}
						</TooltipContent>
					</Tooltip>
				</TooltipProvider>
			</div>
		</div>
	);
}
