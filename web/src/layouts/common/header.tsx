import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@gospeak/components";
import { Moon, Sun } from "lucide-react";
import { t } from "@gospeak/i18n";
import { memo, useEffect } from "react";
import LanguageSwitcher from "@/components/common/languageSwitcher";
import NotificationButton from "@/components/common/notificationButton";
import { useRouteTitle } from "@/hooks/useRouteTitle";
import { initTheme, toggleDark, useThemeStore } from "@/stores/themeStore";
import ConnectionIndicator from "@/components/common/connectionIndicator";

/** 标题是顶栏唯一依赖路由的部分；订阅隔离在这个节点，按钮区不随切页重渲染。 */
function HeaderTitle() {
	const title = useRouteTitle();
	return (
		<span className="min-w-0 truncate text-center text-xs font-medium">
			{title}
		</span>
	);
}

function Header() {
	const isDark = useThemeStore((s) => s.isDark);

	useEffect(() => {
		initTheme();
	}, []);

	return (
		<div className="bg-muted surface-glass text-foreground grid select-none grid-cols-[1fr_auto_1fr] items-center gap-2 overflow-hidden px-2 py-0.5 text-xs">
			{/* 窄屏隐藏字标文案，只留图标，把宽度让给标题 */}
			<div className="flex shrink-0 items-center gap-1.5">
				<img
					src="/favicon-256.png"
					alt="GOSpeak"
					className="border-foreground/10 size-4 rounded-sm border"
				/>
				<span className="hidden text-xs font-bold tracking-tight sm:inline">
					GO<span className="text-primary">Speak</span>
				</span>
			</div>
			{/* 左右两条 1fr 轨道等宽：中间标题永远在整条 Header 的几何中心（不再随左右宽度差偏左）；
			    标题过长只在自己的轨道里省略，不会把两侧按钮挤到换行 */}
			<HeaderTitle />
			<div className="flex min-w-0 items-center justify-end gap-0.5 sm:gap-1.5">
				<ConnectionIndicator />
				<NotificationButton />
				<LanguageSwitcher />
				<TooltipProvider delayDuration={150}>
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								type="button"
								className="hover:bg-muted flex min-h-8 min-w-8 max-md:min-h-11 max-md:min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2 py-1 text-xs transition-colors"
								onClick={() => toggleDark()}
								aria-label={isDark ? t("切换到浅色") : t("切换到深色")}
							>
								<span className="text-muted-foreground hidden text-xs sm:inline">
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

export default memo(Header);
