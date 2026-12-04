import { Button } from "@gospeak/components";
import { Search } from "lucide-react";
import type { FormEvent } from "react";

export function UsersSearchBar({
	value,
	page,
	totalPages,
	onValueChange,
	onSubmit,
}: {
	value: string;
	page: number;
	totalPages: number;
	onValueChange: (value: string) => void;
	onSubmit: () => void;
}) {
	const submit = (event: FormEvent) => {
		event.preventDefault();
		onSubmit();
	};
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
			<form
				className="flex min-w-72 flex-1 items-center gap-2"
				onSubmit={submit}
			>
				<label className="border-input bg-card flex h-9 min-w-0 flex-1 items-center gap-2 rounded-sm border px-3">
					<Search size={14} className="text-faint-foreground shrink-0" />
					<input
						type="search"
						className="min-w-0 grow bg-transparent text-sm outline-none"
						placeholder="搜索用户名、显示名、邮箱"
						value={value}
						onChange={(e) => onValueChange(e.currentTarget.value)}
					/>
				</label>
				<Button type="submit" variant="outline">
					搜索
				</Button>
			</form>
			<span className="text-faint-foreground text-xs">
				第 {page} / {totalPages} 页
			</span>
		</div>
	);
}

export function UsersPagination({
	page,
	totalPages,
	total,
	onPageChange,
}: {
	page: number;
	totalPages: number;
	total: number;
	onPageChange: (page: number) => void;
}) {
	return (
		<div className="border-border flex items-center justify-between gap-3 border-t px-4 py-3">
			<span className="text-faint-foreground text-xs">共 {total} 人</span>
			<div className="flex items-center gap-1.5">
				<button
					type="button"
					className="hover:bg-muted inline-flex h-7 cursor-pointer items-center rounded-sm px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
					disabled={page <= 1}
					onClick={() => onPageChange(Math.max(1, page - 1))}
				>
					上一页
				</button>
				<button
					type="button"
					className="hover:bg-muted inline-flex h-7 cursor-pointer items-center rounded-sm px-2 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
					disabled={page >= totalPages}
					onClick={() => onPageChange(page + 1)}
				>
					下一页
				</button>
			</div>
		</div>
	);
}
