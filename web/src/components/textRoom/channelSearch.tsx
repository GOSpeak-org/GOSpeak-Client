/**
 * 频道消息搜索胶囊（标题栏内）—— 暂时停用（2026-12-26）。
 *
 * 只负责把输入接到 textRoomUiStore：查询词、是否命中、结果都在 store 里，
 * 结果列表由 TextRoomPanel / MessageList 渲染。输入回车执行，Esc 或叉号清空。
 * 恢复时移除 return null 并取消下方注释（含顶部 import）。
 */
export default function ChannelSearch() {
	return null;
	/*
	import { Loader2, Search, X } from "lucide-react";
	import { useTextRoomUiStore } from "@/stores/textRoomUiStore";
	import { t } from "@gospeak/i18n";

	const query = useTextRoomUiStore((s) => s.query);
	const setQuery = useTextRoomUiStore((s) => s.setQuery);
	const runSearch = useTextRoomUiStore((s) => s.runSearch);
	const clearSearch = useTextRoomUiStore((s) => s.clearSearch);
	const searching = useTextRoomUiStore((s) => s.searching);
	const searchActive = useTextRoomUiStore((s) => s.searchActive);

	return (
		<form
			role="search"
			className="relative hidden w-44 shrink-0 md:block"
			onSubmit={(event) => {
				event.preventDefault();
				void runSearch();
			}}
		>
			<Search
				size={14}
				className="text-faint-foreground pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
			/>
			<input
				value={query}
				onChange={(event) => {
					const next = event.target.value;
					setQuery(next);
					if (next === "" && searchActive) clearSearch();
				}}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						clearSearch();
						event.currentTarget.blur();
					}
				}}
				placeholder={t("搜索")}
				aria-label={t("搜索频道消息")}
				className="bg-sunken border-border text-foreground placeholder:text-faint-foreground focus:border-primary h-8 w-full rounded-full border pr-7 pl-8 text-xs outline-none transition-colors"
			/>
			{(searching || searchActive) && (
				<button
					type="button"
					className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 flex size-4 -translate-y-1/2 cursor-pointer items-center justify-center transition-colors"
					onClick={() => clearSearch()}
					aria-label={t("清除搜索")}
				>
					{searching ? (
						<Loader2 className="size-3 animate-spin" />
					) : (
						<X size={12} />
					)}
				</button>
			)}
		</form>
	);
	*/
}
