import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	searchMessages: vi.fn(
		async (_room: string, _query: string) => [] as unknown[],
	),
	textRoom: "room-1" as string | null,
}));

vi.mock("@gospeak/api-client/message", () => ({
	searchMessages: mocks.searchMessages,
}));
vi.mock("@/stores/textRoomStore", () => ({
	useTextRoomStore: { getState: () => ({ textRoom: mocks.textRoom }) },
}));

import { useTextRoomUiStore } from "./textRoomUiStore";

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.textRoom = "room-1";
	useTextRoomUiStore.setState({
		query: "",
		searchActive: false,
		searchResults: [],
		searching: false,
		replyTo: null,
		threadParent: null,
	});
});

describe("textRoomUiStore search state", () => {
	it("resets searching when the keyword changes while the request is in flight", async () => {
		const pending = deferred<unknown[]>();
		mocks.searchMessages.mockImplementationOnce(() => pending.promise);

		useTextRoomUiStore.getState().setQuery("alpha");
		const run = useTextRoomUiStore.getState().runSearch();
		expect(useTextRoomUiStore.getState().searching).toBe(true);

		// 请求还没回来，用户改成另一个关键词
		useTextRoomUiStore.getState().setQuery("beta");
		pending.resolve([{ uuid: "stale" }]);
		await run;

		const state = useTextRoomUiStore.getState();
		expect(state.searching).toBe(false);
		expect(state.searchResults).toEqual([]);
		expect(state.searchActive).toBe(false);
	});

	it("keeps loading until the newest search finishes", async () => {
		const first = deferred<unknown[]>();
		const second = deferred<unknown[]>();
		mocks.searchMessages
			.mockImplementationOnce(() => first.promise)
			.mockImplementationOnce(() => second.promise);

		useTextRoomUiStore.getState().setQuery("a");
		const firstRun = useTextRoomUiStore.getState().runSearch();
		useTextRoomUiStore.getState().setQuery("ab");
		const secondRun = useTextRoomUiStore.getState().runSearch();

		first.resolve([{ uuid: "stale" }]);
		await firstRun;
		// 更新的搜索还在跑：旧响应既不能写结果，也不能提前关掉 loading
		expect(useTextRoomUiStore.getState().searching).toBe(true);
		expect(useTextRoomUiStore.getState().searchResults).toEqual([]);

		second.resolve([{ uuid: "fresh" }]);
		await secondRun;
		const state = useTextRoomUiStore.getState();
		expect(state.searching).toBe(false);
		expect(state.searchResults).toEqual([{ uuid: "fresh" }]);
	});

	it("drops an in-flight search when the search box is cleared", async () => {
		const pending = deferred<unknown[]>();
		mocks.searchMessages.mockImplementationOnce(() => pending.promise);

		useTextRoomUiStore.getState().setQuery("alpha");
		const run = useTextRoomUiStore.getState().runSearch();
		useTextRoomUiStore.getState().clearSearch();

		pending.resolve([{ uuid: "stale" }]);
		await run;

		const state = useTextRoomUiStore.getState();
		expect(state.query).toBe("");
		expect(state.searching).toBe(false);
		expect(state.searchResults).toEqual([]);
	});

	it("keeps the loading flag off when the query is empty or whitespace", async () => {
		useTextRoomUiStore.setState({ searching: true, query: "   " });

		await useTextRoomUiStore.getState().runSearch();

		expect(mocks.searchMessages).not.toHaveBeenCalled();
		const state = useTextRoomUiStore.getState();
		expect(state.searching).toBe(false);
		expect(state.searchActive).toBe(false);
		expect(state.searchResults).toEqual([]);
	});

	it("resets searching when no text room is selected", async () => {
		mocks.textRoom = null;
		useTextRoomUiStore.setState({ searching: true, query: "alpha" });

		await useTextRoomUiStore.getState().runSearch();

		expect(useTextRoomUiStore.getState().searching).toBe(false);
	});

	it("clearSearch clears a stuck loading flag", () => {
		useTextRoomUiStore.setState({
			query: "alpha",
			searching: true,
			searchActive: true,
			searchResults: [{ uuid: "m1" } as never],
		});

		useTextRoomUiStore.getState().clearSearch();

		const state = useTextRoomUiStore.getState();
		expect(state.query).toBe("");
		expect(state.searching).toBe(false);
		expect(state.searchActive).toBe(false);
		expect(state.searchResults).toEqual([]);
	});

	it("applies results when the keyword is unchanged", async () => {
		mocks.searchMessages.mockResolvedValueOnce([{ uuid: "m1" }]);

		useTextRoomUiStore.getState().setQuery(" alpha ");
		await useTextRoomUiStore.getState().runSearch();

		expect(mocks.searchMessages).toHaveBeenCalledWith("room-1", "alpha");
		const state = useTextRoomUiStore.getState();
		expect(state.searching).toBe(false);
		expect(state.searchActive).toBe(true);
		expect(state.searchResults).toEqual([{ uuid: "m1" }]);
	});
});
