import clsx from "clsx";
import { ChevronDown } from "lucide-react";

export default function RoomGroupHeader({
	name,
	count,
	collapsed,
	onToggle,
}: {
	name: string;
	count: number;
	collapsed: boolean;
	onToggle: () => void;
}) {
	return (
		<button
			type="button"
			aria-expanded={!collapsed}
			onClick={onToggle}
			className="group hover:bg-muted text-muted-foreground focus-visible:ring-ring flex w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none"
		>
			<ChevronDown
				size={14}
				className={clsx(
					"text-faint-foreground group-hover:text-foreground shrink-0 transition-transform",
					collapsed && "-rotate-90",
				)}
			/>
			<span className="min-w-0 flex-1 truncate">{name}</span>
			<span className="bg-muted text-faint-foreground group-hover:bg-card rounded-full px-1.5 py-0.5 text-2xs tabular-nums transition-colors">
				{count}
			</span>
		</button>
	);
}
