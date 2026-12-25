import { MicOff } from "lucide-react";
import type { MemberInfo } from "@gospeak/realtime/types";
import Avatar from "../../common/avatar";

interface MemberItemButtonPropsType {
	member: MemberInfo;
	onSelectMember: (identity: string, x: number, y: number) => void;
}

export default function MemberItemButton({
	member,
	onSelectMember,
}: MemberItemButtonPropsType) {
	const name = member.display_name || member.name || member.identity;
	return (
		<button
			type="button"
			className="hover:bg-muted flex min-h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-1 py-1 text-xs transition-colors"
			onClick={(e) => {
				const rect = e.currentTarget.getBoundingClientRect();
				const x = e.detail === 0 ? rect.right : e.clientX;
				const y = e.detail === 0 ? rect.bottom : e.clientY;
				onSelectMember(member.identity, x, y);
			}}
		>
			<span className="relative shrink-0">
				<Avatar
					className="size-5"
					textClass="text-2xs"
					src={member.avatar}
					name={name}
				/>
				<span
					className="border-card bg-success absolute -right-0.5 -bottom-0.5 size-2 rounded-full border"
					aria-hidden="true"
				/>
			</span>
			<span className="flex-1 truncate text-left">{name}</span>
			{(member.is_mic_muted || member.is_muted) && (
				<MicOff size={12} className="text-faint-foreground shrink-0" />
			)}
		</button>
	);
}
