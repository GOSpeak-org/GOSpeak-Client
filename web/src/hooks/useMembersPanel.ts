import { useCallback, useEffect } from "react";
import { useWideViewport } from "@/hooks/useWideViewport";
import { useWorkspaceUiStore } from "@/stores/workspaceUiStore";

export interface MembersPanelState {
	/** 是否处于紧凑模式（成员栏以右侧抽屉呈现，而非常驻侧栏） */
	isOverlay: boolean;
	/** 成员面板当前是否可见（宽屏=常驻侧栏，紧凑=抽屉） */
	open: boolean;
	toggle: () => void;
	setOpen: (open: boolean) => void;
	close: () => void;
}

/**
 * 成员面板的统一状态入口：宽屏读持久化的 membersOpen，紧凑模式读不持久化的
 * membersDrawerOpen，避免 localStorage 里的「侧栏默认打开」在平板上自动弹出抽屉。
 */
export function useMembersPanel(): MembersPanelState {
	const isWide = useWideViewport();
	const dockedOpen = useWorkspaceUiStore((s) => s.membersOpen);
	const drawerOpen = useWorkspaceUiStore((s) => s.membersDrawerOpen);
	const toggleMembers = useWorkspaceUiStore((s) => s.toggleMembers);
	const toggleMembersDrawer = useWorkspaceUiStore((s) => s.toggleMembersDrawer);
	const setMembersDrawerOpen = useWorkspaceUiStore(
		(s) => s.setMembersDrawerOpen,
	);
	const closeMembersDrawer = useWorkspaceUiStore((s) => s.closeMembersDrawer);

	// 跨过断点回到宽屏时收起抽屉，避免以后回到窄屏时旧抽屉状态突然弹出。
	useEffect(() => {
		if (isWide) closeMembersDrawer();
	}, [isWide, closeMembersDrawer]);

	const setDockedOpen = useCallback(
		(next: boolean) => {
			if (next !== dockedOpen) toggleMembers();
		},
		[dockedOpen, toggleMembers],
	);

	return {
		isOverlay: !isWide,
		open: isWide ? dockedOpen : drawerOpen,
		toggle: isWide ? toggleMembers : toggleMembersDrawer,
		setOpen: isWide ? setDockedOpen : setMembersDrawerOpen,
		close: closeMembersDrawer,
	};
}
