import { Badge, TOOLTIP_CONTENT_CLASS, cn } from "@gospeak/components";
import clsx from "clsx";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { t } from "@gospeak/i18n";

/**
 * 按钮的连续曲率圆角（squircle，iOS 图标档）。
 *
 * border-radius 画的是圆弧，直边与圆弧交界处曲率突变（G1 不连续）；
 * corner-shape 让曲率从 0 连续增长，四角过渡不再生硬。
 * CSS 的 superellipse(K) 是 x^(2K) + y^(2K) = 1：K=1 为圆弧，K=2 即关键字 squircle（取它对齐 iOS）。
 * 半径取 --radius-3xl（24px）：按钮是 48px 方块，大半径才能显出圆润，且跟随主题圆角 token。
 * corner-shape 目前只有 Chromium 与 Safari 27.3+ 支持，其余浏览器自动退回普通圆角。
 * 写成内联 style 是因为需要覆盖同元素上的 rounded-xl，由 tailwind-merge 合并。
 */
export const SQUIRCLE_STYLE = {
	borderRadius: "var(--radius-3xl)",
	cornerShape: "superellipse(2)",
} as const;

/**
 * 选中态的边缘高亮 + 呼吸。
 *
 * 用 box-shadow 而不是 border：边框会撑开盒模型（48px 变 51px）导致按钮错位，
 * 阴影不参与布局，且轮廓会跟着 corner-shape 的曲线走。
 * 只做厚度 2px 的实心描边、不做向外扩张的光晕；呼吸是描边浓度的缓变，不改变外扩范围。
 * prefers-reduced-motion 时走 platform.css 的全局兜底。
 */
const ACTIVE_HIGHLIGHT = "sidebar-tile-breathe 2.6s ease-in-out infinite";

/** 方块视觉基底：侧栏按钮与域头像共用，避免两套圆角/配色各自漂移。 */
const TILE_CLASS =
	"bg-accent text-accent-foreground relative flex size-12 shrink-0 select-none items-center justify-center rounded-xl p-0";

const INTERACTIVE_TILE_CLASS = clsx(
	"cursor-pointer touch-manipulation",
	// 位移 / 明度 / 阴影同一条曲线，按下 75ms 收紧、松开 150ms 回弹
	"transition-[transform,filter,background-color,box-shadow,opacity] duration-150 ease-out",
	// 悬停：轻微压暗 + 一圈淡描边，预告可点
	"hover:brightness-95 hover:shadow-[0_0_0_2px_color-mix(in_oklab,var(--ring)_30%,transparent)]",
	// 按下反馈：轻微缩小 + 适度压暗，够看出来又不发黑
	"active:scale-[0.96] active:brightness-90 active:duration-75",
	"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none",
	"motion-reduce:transition-none motion-reduce:active:scale-100 motion-reduce:animate-none",
);

interface OptionSquareProps {
	className?: string;
	children: ReactNode;
	label?: string;
	onClick?: () => void | Promise<void>;
	active?: boolean;
	onDoubleClick?: () => void | Promise<void>;
	requiresDoubleClick?: boolean;
	actionHint?: string;
	/** 右上角未读徽章数量；0 或不传则不渲染 */
	badge?: number;
	/** 纯展示场景（外层已有交互元素）渲染 span，视觉与按钮完全一致 */
	interactive?: boolean;
}

export default function OptionSquare({
	className,
	children,
	label,
	onClick,
	active,
	onDoubleClick,
	requiresDoubleClick,
	actionHint,
	badge,
	interactive = true,
}: OptionSquareProps) {
	const [tooltip, setTooltip] = useState<{ x: number; y: number } | null>(null);
	const [tooltipText, setTooltipText] = useState<string | undefined>(label);
	const buttonRef = useRef<HTMLButtonElement>(null);

	// 以按钮当前几何为锚点，tooltip 与按钮垂直居中；滚动/布局变化后重新计算，
	// 避免 tooltip 停在鼠标进入时的旧坐标上（侧栏滚动后与按钮错位）。
	const updateTooltipPosition = useCallback(() => {
		const el = buttonRef.current;
		if (!el) return;
		const rect = el.getBoundingClientRect();
		const x = rect.right + 8;
		const y = rect.top + rect.height / 2;
		setTooltip((prev) =>
			prev && prev.x === x && prev.y === y ? prev : { x, y },
		);
	}, []);

	const tooltipOpen = tooltip !== null;
	useEffect(() => {
		if (!tooltipOpen) return;
		window.addEventListener("scroll", updateTooltipPosition, true);
		window.addEventListener("resize", updateTooltipPosition);
		return () => {
			window.removeEventListener("scroll", updateTooltipPosition, true);
			window.removeEventListener("resize", updateTooltipPosition);
		};
	}, [tooltipOpen, updateTooltipPosition]);

	const showTooltip = (text?: string) => {
		setTooltipText(text ?? label ?? actionHint ?? t("双击进入"));
		updateTooltipPosition();
	};

	const hideTooltip = () => {
		setTooltip(null);
		setTooltipText(label);
	};

	if (!interactive) {
		return (
			<span style={SQUIRCLE_STYLE} className={cn(TILE_CLASS, className)}>
				{children}
			</span>
		);
	}

	return (
		<div className="relative">
			<button
				ref={buttonRef}
				type="button"
				onClick={() => {
					if (requiresDoubleClick) {
						showTooltip(actionHint ?? t("双击进入"));
						return;
					}
					void onClick?.();
				}}
				onDoubleClick={() => {
					if (requiresDoubleClick) void onDoubleClick?.();
				}}
				onKeyDown={(event) => {
					if (
						requiresDoubleClick &&
						(event.key === "Enter" || event.key === " ")
					) {
						event.preventDefault();
						void onDoubleClick?.();
					}
				}}
				onMouseEnter={() => showTooltip(label)}
				onMouseLeave={hideTooltip}
				onFocus={() => showTooltip(label)}
				onBlur={hideTooltip}
				aria-current={active ? "true" : undefined}
				aria-label={label}
				style={
					active
						? { ...SQUIRCLE_STYLE, animation: ACTIVE_HIGHLIGHT }
						: SQUIRCLE_STYLE
				}
				className={cn(
					TILE_CLASS,
					INTERACTIVE_TILE_CLASS,
					// 选中：2px 实心描边（阴影不占布局，故选它而非 border），浓度由呼吸动效驱动
					active && "shadow-[0_0_0_2px_var(--ring)]",
					className,
				)}
			>
				{children}
				{badge && badge > 0 ? (
					<span className="absolute -top-1 -right-1">
						<Badge count={badge} />
					</span>
				) : null}
			</button>
			{label && tooltip && (
				<div
					aria-hidden="true"
					className={TOOLTIP_CONTENT_CLASS}
					style={{
						position: "fixed",
						zIndex: 999,
						left: `${tooltip.x}px`,
						top: `${tooltip.y}px`,
						transform: "translateY(-50%)",
					}}
				>
					{tooltipText}
				</div>
			)}
		</div>
	);
}
