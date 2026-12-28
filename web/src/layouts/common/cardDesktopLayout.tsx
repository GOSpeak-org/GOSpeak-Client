import type { CSSProperties, ReactNode, RefObject } from "react";
import VoiceStatusBar from "@/components/room/VoiceStatusBar";
import UserBar from "@/components/userBar";
import DynamicRender from "./dynamicRender";
import Main from "./main";
import Sidebar from "./sidebar";
import { MAX_SPLIT_WIDTH, MIN_SPLIT_WIDTH } from "./splitLayout";

interface CardDesktopLayoutProps {
	children: ReactNode;
	onOpenSettings: () => void;
	settingsOpen: boolean;
	splitDragRef: RefObject<HTMLDivElement | null>;
	splitWidth: string;
}

/**
 * 聊天页与域工作区共用的桌面卡片外壳（按已确认原型）。
 *
 * 四张卡：图标轨 / 列表（会话或房间，含语音状态条与用户条）/ 主区 / 成员栏。
 * 页面底色是 bg-muted，卡片是 bg-card，四边间距与卡间由 --card-gap 统一控制。
 *
 * 兼容自定义外观：
 * - 所有表面走 bg-card / bg-muted / border token，不写色值；
 *   html.bg-custom 下 token 自动变成半透明（不透明度滑杆），八套主题同样生效。
 * - 毛玻璃只在 body::before 模糊一次（theme.css），卡片与外壳不再挂 backdrop-filter，
 *   避免每张卡各自采样背景造成左右色差。
 * - 不写死任何阴影以外的视觉效果，也没有 rgba/hsl 硬编码。
 *
 * 卡片之间的间隙本身就是拖拽热区（hover/focus 才显示分隔线，
 * 默认看起来就是纯间距），沿用原来的 splitWidth 状态与键盘操作。
 */
export default function CardDesktopLayout({
	children,
	onOpenSettings,
	settingsOpen,
	splitDragRef,
	splitWidth,
}: CardDesktopLayoutProps) {
	return (
		<div className="flex h-full min-h-0 flex-1 overflow-hidden">
			<div className="bg-muted flex h-full min-h-0 min-w-0 flex-1 p-[var(--card-gap)]">
				<div className="border-border bg-card mr-[var(--card-gap)] h-full shrink-0 overflow-hidden rounded-xl border shadow-sm">
					<Sidebar
						onOpenSettings={onOpenSettings}
						settingsOpen={settingsOpen}
					/>
				</div>
				<div
					// 宽屏按用户拖拽宽度；紧凑桌面（<1024px）收窄到 240–32vw，给主区让出空间（R3-5）
					className="border-border bg-card flex h-full min-h-0 shrink-0 flex-col overflow-hidden rounded-xl border shadow-sm w-[var(--split-width)] max-lg:mr-[var(--card-gap)] max-lg:w-[clamp(240px,32vw,var(--split-width))]"
					style={{ "--split-width": splitWidth } as CSSProperties}
				>
					<div className="min-h-0 flex-1">
						<DynamicRender />
					</div>
					<VoiceStatusBar />
					<UserBar embedded onOpenSettings={onOpenSettings} />
				</div>
				<div
					ref={splitDragRef}
					role="separator"
					aria-orientation="vertical"
					aria-valuenow={Number.parseInt(splitWidth, 10) || MIN_SPLIT_WIDTH}
					aria-valuemin={MIN_SPLIT_WIDTH}
					aria-valuemax={MAX_SPLIT_WIDTH}
					aria-label="拖动调整列表宽度"
					tabIndex={0}
					className="group hidden w-[var(--card-gap)] shrink-0 cursor-col-resize touch-none items-stretch justify-center focus-visible:outline-none lg:flex"
					title="拖动调整列表宽度（←/→ 微调，Shift 加速）"
				>
					<span className="group-hover:bg-primary group-focus-visible:bg-primary w-0.5 rounded-full transition-colors" />
				</div>
				<Main>{children}</Main>
			</div>
		</div>
	);
}
