import { create } from "zustand";
import { searchMessages } from "@gospeak/api-client/message";
import { useTextRoomStore } from "@/stores/textRoomStore";
import type { MessageDTO } from "@/types/message";

/**
 * 文字频道的视图状态。
 *
 * Discord 把搜索框放在频道标题栏，而结果呈现在下方消息区，两者分属不同组件，
 * 因此搜索 / 线程 / 回复状态放在共享 store 里，避免 props 穿透。
 */
interface TextRoomUiState {
	query: string;
	searchActive: boolean;
	searchResults: MessageDTO[];
	searching: boolean;
	replyTo: string | null;
	threadParent: string | null;
	setQuery: (query: string) => void;
	runSearch: () => Promise<void>;
	clearSearch: () => void;
	setReplyTo: (uuid: string | null) => void;
	openThread: (uuid: string) => void;
	exitThread: () => void;
	resetForRoom: () => void;
}

const EMPTY = {
	query: "",
	searchActive: false,
	searchResults: [] as MessageDTO[],
	searching: false,
	replyTo: null,
	threadParent: null,
};

// 搜索请求的代次：只有最新一次搜索能写结果 / 复位 searching。
let searchSeq = 0;

export const useTextRoomUiStore = create<TextRoomUiState>((set, get) => ({
	...EMPTY,
	setQuery: (query) => set({ query }),
	runSearch: async () => {
		const q = get().query.trim();
		const room = useTextRoomStore.getState().textRoom;
		if (!room || !q) {
			// 空查询也要让在途搜索作废，否则它回来时没人管 loading
			searchSeq += 1;
			set({ searching: false, searchActive: false, searchResults: [] });
			return;
		}
		searchSeq += 1;
		const seq = searchSeq;
		set({ searching: true });
		try {
			const results = await searchMessages(room, q);
			// 已经有更新的搜索在跑：交给它收尾，别抢着关 loading
			if (seq !== searchSeq) return;
			// 请求期间用户改了关键词又没重新搜：丢弃过期结果，但 loading 必须复位，
			// 否则提前 return 会让搜索框的 spinner 永久转下去。
			if (get().query.trim() !== q) {
				set({ searching: false });
				return;
			}
			set({ searchResults: results, searchActive: true, searching: false });
		} catch {
			if (seq !== searchSeq) return;
			set({ searchResults: [], searchActive: true, searching: false });
		}
	},
	clearSearch: () => {
		// 清空搜索框等于放弃在途请求，晚到的结果不得再写 state
		searchSeq += 1;
		set({
			query: "",
			searching: false,
			searchActive: false,
			searchResults: [],
		});
	},
	setReplyTo: (uuid) => set({ replyTo: uuid }),
	openThread: (uuid) =>
		set({ threadParent: uuid, replyTo: null, searchActive: false }),
	exitThread: () => set({ threadParent: null, replyTo: null }),
	resetForRoom: () => set({ ...EMPTY }),
}));
