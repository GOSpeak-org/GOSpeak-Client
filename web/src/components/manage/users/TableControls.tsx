import { Button } from "@gospeak/components";
import { Search } from "lucide-react";
import type { FormEvent } from "react";
import { t } from "@gospeak/i18n";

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
				className="flex min-w-72 max-md:min-w-0 flex-1 items-center gap-2"
				onSubmit={submit}
			>
				<label className="border-input bg-card flex h-9 max-md:min-h-11 min-w-0 flex-1 items-center gap-2 rounded-sm border px-3">
					<Search size={14} className="text-faint-foreground shrink-0" />
					<input
						type="search"
						className="min-w-0 grow bg-transparent text-sm outline-none"
						placeholder={t("搜索用户名、显示名、邮箱")}
						value={value}
						onChange={(e) => onValueChange(e.currentTarget.value)}
					/>
				</label>
				<Button type="submit" variant="outline">
					{t("搜索")}
				</Button>
			</form>
			<span className="text-faint-foreground text-xs">
				{t("第")}
				{page} / {totalPages} {t("页")}
			</span>
		</div>
	);
}
