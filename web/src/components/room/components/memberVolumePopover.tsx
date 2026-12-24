import { Popover, PopoverContent, PopoverTrigger } from "@gospeak/components";
import {
	cloneElement,
	isValidElement,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { ReactElement, ReactNode } from "react";
import { useCoarsePointer } from "@/hooks/useCoarsePointer";
import { useMemberAudioState } from "../hooks/useMemberAudioState";
import MemberVolumeControl from "./memberVolumeControl";

/** 悬停多久后展开 / 移开多久后收起：太急会误触，太慢会觉得没反应。 */
const HOVER_OPEN_DELAY = 120;
const HOVER_CLOSE_DELAY = 200;

type Timer = { current: ReturnType<typeof setTimeout> | null };

/** 清理定时器。放模块层：组件内定义会让每个 effect/callback 多一个不稳定的依赖。 */
function clear(timer: Timer) {
	if (timer.current) clearTimeout(timer.current);
	timer.current = null;
}

interface MemberVolumePopoverProps {
	identity: string;
	displayName: string;
	/** 触发元素：卡片里的百分比、胶囊里的喇叭按钮等，各入口只给按钮，逻辑共用 */
	trigger: ReactNode;
	align?: "start" | "center" | "end";
}

/**
 * 成员音量浮层：hover 或点击展开，内容由 MemberVolumeControl 渲染。
 *
 * hover 与点击并存：桌面用户悬停即看、触屏用户点开；触屏不走 hover，避免点一下
 * 就永久展开。收起延迟存在的意义是从触发元素移到面板上时不至于闪断。
 *
 * 状态写入仍只走 useMemberAudioState（store + 引擎双写），这里只管「什么时候展开」。
 */
export default function MemberVolumePopover({
	identity,
	displayName,
	trigger,
	align = "start",
}: MemberVolumePopoverProps) {
	const { volume, isMuted, setMuted, setVolume } =
		useMemberAudioState(identity);
	const coarsePointer = useCoarsePointer();
	const [open, setOpen] = useState(false);
	const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(
		() => () => {
			clear(openTimer);
			clear(closeTimer);
		},
		[],
	);

	const scheduleOpen = useCallback(() => {
		if (coarsePointer) return;
		clear(closeTimer);
		clear(openTimer);
		openTimer.current = setTimeout(() => setOpen(true), HOVER_OPEN_DELAY);
	}, [coarsePointer]);

	const scheduleClose = useCallback(() => {
		if (coarsePointer) return;
		clear(openTimer);
		clear(closeTimer);
		closeTimer.current = setTimeout(() => setOpen(false), HOVER_CLOSE_DELAY);
	}, [coarsePointer]);

	// 触发元素必须直接作为 PopoverTrigger 的 asChild 节点（真实布局盒）。
	// 之前套了一层 display:contents 的 span，没有盒模型，Radix Popper 量到的
	// anchor 是 0×0，浮层跑到窗口左上角。hover 事件改为 clone 到触发元素本身上。
	const triggerNode = isValidElement(trigger)
		? cloneElement(
				trigger as ReactElement<{
					onPointerEnter?: () => void;
					onPointerLeave?: () => void;
				}>,
				{
					onPointerEnter: scheduleOpen,
					onPointerLeave: scheduleClose,
				},
			)
		: trigger;

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>{triggerNode}</PopoverTrigger>
			<PopoverContent
				align={align}
				className="w-auto p-2.5"
				onPointerEnter={() => clear(closeTimer)}
				onPointerLeave={scheduleClose}
			>
				<MemberVolumeControl
					displayName={displayName}
					volume={volume}
					isMuted={isMuted}
					onVolumeChange={setVolume}
					onToggleMute={() => setMuted(!isMuted)}
				/>
			</PopoverContent>
		</Popover>
	);
}
