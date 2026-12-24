import { Dialog, DialogContent, DialogTitle } from "@gospeak/components";
import MemberSidebar from "@/components/memberSidebar/memberSidebar";
import { t } from "@gospeak/i18n";

export type MembersDrawerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
} & (
	| {
			mode: "chat";
			onStartChat: (
				identity: string,
				displayName: string,
				avatar: string,
			) => void;
	  }
	| {
			mode: "room";
	  }
);

/**
 * 紧凑桌面（768–1023px）的成员抽屉。
 *
 * 复用同一份 MemberSidebar 与 Radix Dialog：焦点圈定、Esc / 遮罩关闭、
 * 关闭后焦点归还都给 Dialog 负责，不另起一套遮罩逻辑。
 */
export default function MembersDrawer(props: MembersDrawerProps) {
	const { open, onOpenChange } = props;
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				aria-describedby={undefined}
				className="fixed inset-y-0 right-0 left-auto top-0 flex h-full w-60 max-w-[85vw] translate-x-0 translate-y-0 grid-cols-1 gap-0 overflow-hidden rounded-none rounded-l-xl border-0 border-l p-0"
				onCloseAutoFocus={(event) => {
					// 抽屉开关由外部按钮控制（非 DialogTrigger），手动把焦点还给成员开关。
					event.preventDefault();
					document.querySelector<HTMLElement>("[data-members-toggle]")?.focus();
				}}
			>
				<DialogTitle className="sr-only">{t("成员")}</DialogTitle>
				{props.mode === "chat" ? (
					<MemberSidebar
						mode="chat"
						fullWidth
						onStartChat={props.onStartChat}
					/>
				) : (
					<MemberSidebar mode="room" fullWidth />
				)}
			</DialogContent>
		</Dialog>
	);
}
