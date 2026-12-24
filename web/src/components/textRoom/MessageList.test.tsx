import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageDTO } from "@/types/message";

interface VirtualizerOptions {
	count: number;
	getItemKey: (index: number) => string | number;
}

const harness = vi.hoisted(() => ({
	options: null as unknown as VirtualizerOptions,
	setStateSpy: vi.fn(),
}));

// 用可控的假 virtualizer 渲染全部行：jsdom 没有布局高度，真实 virtualizer 不吐 item。
// 这样既能拿到组件传给 useVirtualizer 的 getItemKey，也能断言真实渲染结果。
vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: (options: VirtualizerOptions) => {
		harness.options = options;
		return {
			getVirtualItems: () =>
				Array.from({ length: options.count }, (_, index) => ({
					index,
					key: options.getItemKey(index),
					start: index * 76,
					size: 76,
				})),
			getTotalSize: () => options.count * 76,
			measureElement: () => {},
			scrollToIndex: () => {},
		};
	},
}));

const chatState = vi.hoisted(() => ({
	messages: [] as MessageDTO[],
	isAtBottom: false,
	hasMore: false,
	loading: false,
	textRoomError: "",
	textRoomNeedsPassword: false,
	setIsAtBottom: vi.fn(),
}));

vi.mock("@/stores/textRoomStore", () => ({
	useTextRoomStore: Object.assign(
		(selector: (state: typeof chatState) => unknown) => selector(chatState),
		{
			getState: () => chatState,
			setState: (patch: unknown) => {
				harness.setStateSpy(patch);
				const next =
					typeof patch === "function"
						? (patch as (state: typeof chatState) => object)(chatState)
						: patch;
				Object.assign(chatState, next);
			},
		},
	),
	textRoomStore: {
		messages: () => chatState.messages,
		loadMore: async () => {},
		loadInitial: async () => {},
		retryMessage: () => {},
		deleteMessage: () => {},
	},
}));

import { textRoomStore } from "@/stores/textRoomStore";
// MessageList 用例只关心行复用与引用解析，ReactionBar 的内部 store 形状由它自己的用例覆盖。
vi.mock("./ReactionBar", () => ({ default: () => null }));
import MessageList from "./MessageList";

function message(uuid: string, content: string, createdAt: string): MessageDTO {
	return {
		uuid,
		room_uuid: "room-1",
		author_id: "alice",
		author_uuid: "u-alice",
		author_name: "Alice",
		author_avatar: "",
		content,
		deleted: false,
		created_at: createdAt,
	};
}

const first = message("m-1", "第一条", "2026-01-02T09:00:00.000Z");
const second = message("m-2", "第二条", "2026-01-02T10:00:00.000Z");
const third = message("m-3", "第三条", "2026-01-02T11:00:00.000Z");

function currentKeys(): (string | number)[] {
	const options = harness.options;
	if (!options) throw new Error("MessageList 未调用 useVirtualizer");
	return Array.from({ length: options.count }, (_, index) =>
		options.getItemKey(index),
	);
}

/** 从 React fiber 上读回元素渲染时用的 key（DOM 属性里不暴露 key）。 */
function renderedKeyOf(el: Element): string | number | null {
	const prop = Object.getOwnPropertyNames(el).find((name) =>
		name.startsWith("__reactFiber$"),
	);
	if (!prop) throw new Error("元素上没有 React fiber，读不到渲染 key");
	const fiber = (el as unknown as Record<string, { key: string | null }>)[prop];
	return fiber.key;
}

/** 取出虚拟列表实际渲染出来的每一行的 key（外层容器才是带 key 的那个节点）。 */
function renderedRowKeys(): (string | number)[] {
	return Array.from(document.querySelectorAll("[data-index]")).map((el) => {
		const wrapper = el.parentElement;
		if (!wrapper) throw new Error("虚拟行缺少外层容器");
		const key = renderedKeyOf(wrapper);
		if (key === null) throw new Error("虚拟行没有 key");
		return key;
	});
}

beforeEach(() => {
	chatState.messages = [];
	chatState.isAtBottom = false;
	chatState.hasMore = false;
	chatState.loading = false;
	chatState.textRoomError = "";
	chatState.textRoomNeedsPassword = false;
	harness.setStateSpy.mockClear();
	chatState.setIsAtBottom.mockClear();
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("MessageList 虚拟列表 key", () => {
	it("加载更早消息插入头部后，同一条消息的 key 不变（key 取自 row.key 而非索引）", () => {
		chatState.messages = [second, third];
		const { rerender } = render(<MessageList />);

		const before = currentKeys();
		const indexBefore = before.indexOf("m-2");
		expect(indexBefore).toBeGreaterThanOrEqual(0);
		// 记下 m-2 现在所在的 DOM 节点：渲染 key 若用索引，插入更早消息后
		// 这个节点会被复用给别的消息，身份就变了
		const secondNodeBefore = screen.getByText("第二条");

		// 上滑加载更早的消息：新消息插到列表头部，后面所有行索引整体位移
		chatState.messages = [first, second, third];
		rerender(<MessageList />);

		expect(screen.getByText("第二条")).toBe(secondNodeBefore);

		const after = currentKeys();
		const indexAfter = after.indexOf("m-2");

		// 索引确实变了：若 getItemKey 用索引，m-2 的 key 会变成另一个数字
		expect(indexAfter).toBe(indexBefore + 1);
		expect(after[indexAfter]).toBe("m-2");
		expect(after[after.indexOf("m-3")]).toBe("m-3");
		// 所有 key 都是稳定字符串（消息 uuid / date-…），没有一个是索引数字
		expect(after.every((key) => typeof key === "string")).toBe(true);
		expect(new Set(after).size).toBe(after.length);
		// 新插入的消息确实渲染出来了
		expect(screen.getByText("第一条")).toBeTruthy();
	});

	it("日期分隔条同样用稳定 key，不随消息数量变化", () => {
		chatState.messages = [second];
		const { rerender } = render(<MessageList />);

		const dateKey = currentKeys().find((key) =>
			String(key).startsWith("date-"),
		);
		expect(dateKey).toBeDefined();

		chatState.messages = [first, second, third];
		rerender(<MessageList />);

		expect(currentKeys()).toContain(dateKey);
	});

	it("渲染到 DOM 上的行 key 是消息 uuid / 日期 key，不是索引", () => {
		chatState.messages = [second, third];
		render(<MessageList />);

		const keys = renderedRowKeys();
		// 一行日期分隔条 + 两条消息
		expect(keys).toEqual(["date-2026-01-02", "m-2", "m-3"]);
		for (const [index, key] of keys.entries()) {
			// 索引 key 在 React 里会被规范成字符串 "0"/"1"/"2"，所以数字和数字串都要排除
			expect(typeof key).toBe("string");
			expect(String(key)).not.toBe(String(index));
			expect(String(key)).not.toMatch(/^\d+$/);
		}
	});

	it("头部插入更早消息后，已渲染的 DOM 节点 key 跟着消息走，不会按索引错位", () => {
		chatState.messages = [second, third];
		const { rerender } = render(<MessageList />);
		expect(renderedRowKeys()).toEqual(["date-2026-01-02", "m-2", "m-3"]);

		// 加载更早消息：新消息插到列表头部，后面所有行索引整体 +1
		chatState.messages = [first, second, third];
		rerender(<MessageList />);

		const keys = renderedRowKeys();
		expect(keys).toEqual(["date-2026-01-02", "m-1", "m-2", "m-3"]);
		// m-2 的索引从 1 变成 2，但 key 仍是 "m-2"：索引若当 key，这里会读到 "2"
		expect(keys[keys.indexOf("m-2")]).toBe("m-2");
		expect(keys).not.toContain(2);
	});

	it("删掉一条消息后，剩下的行仍按消息 key 复用，不串节点", () => {
		chatState.messages = [first, second, third];
		const { rerender } = render(<MessageList />);
		const secondNodeBefore = screen.getByText("第二条");

		// 删中间那条：后面所有行索引整体 -1
		chatState.messages = [first, third];
		rerender(<MessageList />);

		expect(renderedRowKeys()).toEqual(["date-2026-01-02", "m-1", "m-3"]);
		// 第二条已被删除，第三条节点的身份不受索引位移影响
		expect(screen.queryByText("第二条")).toBeNull();
		expect(screen.getByText("第三条")).toBeTruthy();
		expect(secondNodeBefore.isConnected).toBe(false);
	});
	it("回复引用由 MessageList 预建的 uuid Map 解析，MessageItem 不逐行查 store", () => {
		const parent = message(
			"m-parent",
			"被回复的内容",
			"2026-01-01T08:00:00.000Z",
		);
		const child = {
			...message("m-child", "这条是回复", "2026-01-02T12:00:00.000Z"),
			reply_to: "m-parent",
		};
		chatState.messages = [parent, child];
		const messagesSpy = vi.spyOn(textRoomStore, "messages");

		render(<MessageList />);

		// 原消息正文 + 子消息的引用预览都会展示这段文本
		expect(screen.getAllByText("被回复的内容").length).toBeGreaterThanOrEqual(
			2,
		);
		expect(messagesSpy).not.toHaveBeenCalled();
	});

	it("滚动只走 store action setIsAtBottom，不再直接 setState", () => {
		chatState.messages = [second];
		render(<MessageList />);

		const scroller = document.querySelector<HTMLElement>(".ds-scroll");
		if (!scroller) throw new Error("找不到滚动容器");
		Object.defineProperty(scroller, "scrollHeight", {
			value: 1000,
			configurable: true,
		});
		Object.defineProperty(scroller, "clientHeight", {
			value: 100,
			configurable: true,
		});
		Object.defineProperty(scroller, "scrollTop", {
			value: 900,
			configurable: true,
			writable: true,
		});

		fireEvent.scroll(scroller);

		expect(chatState.setIsAtBottom).toHaveBeenCalledWith(true);
		expect(harness.setStateSpy).not.toHaveBeenCalled();
	});
});

describe("MessageList 连续同作者消息合并", () => {
	it("同一作者连续消息（不论间隔多久）共享一条头像与名字", () => {
		chatState.messages = [
			message("g-1", "第一句", "2026-01-02T09:00:00.000Z"),
			message("g-2", "第二句", "2026-01-02T09:01:00.000Z"),
			message("g-3", "半小时后再说", "2026-01-02T09:30:00.000Z"),
		];
		render(<MessageList />);

		expect(screen.getByText("第一句")).toBeTruthy();
		expect(screen.getByText("第二句")).toBeTruthy();
		expect(screen.getByText("半小时后再说")).toBeTruthy();
		expect(screen.getAllByText("Alice")).toHaveLength(1);
		expect(screen.getAllByRole("img", { name: "Alice" })).toHaveLength(1);
	});

	it("换了作者就重新显示头像与名字", () => {
		chatState.messages = [
			message("g-1", "Alice 说", "2026-01-02T09:00:00.000Z"),
			{
				...message("g-2", "Bob 说", "2026-01-02T09:01:00.000Z"),
				author_id: "bob",
				author_uuid: "u-bob",
				author_name: "Bob",
			},
			{
				...message("g-3", "Bob 又说", "2026-01-02T09:02:00.000Z"),
				author_id: "bob",
				author_uuid: "u-bob",
				author_name: "Bob",
			},
		];
		render(<MessageList />);

		expect(screen.getAllByText("Alice")).toHaveLength(1);
		expect(screen.getAllByText("Bob")).toHaveLength(1);
	});

	it("跨天：日期分隔后的第一条重新显示头像与名字", () => {
		chatState.messages = [
			message("g-1", "前一天最后一句", "2026-01-02T09:00:00.000Z"),
			message("g-2", "后一天第一句", "2026-01-04T09:00:00.000Z"),
		];
		render(<MessageList />);

		expect(screen.getAllByText("Alice")).toHaveLength(2);
	});
});
