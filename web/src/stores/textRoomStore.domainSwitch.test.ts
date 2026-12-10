import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 切域自动离开文字房（F1）的行为回归。
 *
 * 这段副作用原先挂在 chatStore 里，t5 删门面时被一并删掉且没搬到 textRoomStore，
 * 导致用户切域后仍停留在旧域文字房、send() 继续带旧 domain_uuid 发包。
 * 这里用「行为探针」锁定：改域 → textRoom 归零 → 且确实走的是 leaveTextRoom
 * （sendMachine.generation 自增），而不只是把 state 清空。
 */

const mocks = vi.hoisted(() => {
	type Listener = () => void;
	const listeners: Listener[] = [];
	const domainState = {
		currentDomainUUID: "domain-A" as string | null,
	};
	return {
		listeners,
		domainState,
		setMessageCreatedHandler: vi.fn(),
		toastError: vi.fn(),
		listMessages: vi.fn(async () => ({
			items: [] as unknown[],
			has_more: false,
			next_before: "",
		})),
	};
});

vi.mock("@gospeak/api-client/message", () => ({
	listMessages: mocks.listMessages,
	listMessagesSince: mocks.listMessages,
}));
vi.mock("@gospeak/api-client/unread", () => ({
	markRoomReadRemote: vi.fn(async () => undefined),
}));
vi.mock("@gospeak/components", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/stores/socketStore", () => ({
	socketStore: {
		getSocket: () => null,
		currentDomainUUID: () => mocks.domainState.currentDomainUUID,
		joinRoom: vi.fn(async () => undefined),
	},
	setMessageCreatedHandler: mocks.setMessageCreatedHandler,
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: {
		getState: () => ({
			user: { uuid: "u-me", name: "alice", display_name: "Alice", avatar: "" },
		}),
	},
}));
// domainStore 用可控替身：setCurrentDomain 会同步触发订阅者，
// 与真实 zustand subscribe 的同步语义一致。
vi.mock("@/stores/domainStore", () => {
	const useDomainStore = {
		getState: () => ({
			currentDomainUUID: mocks.domainState.currentDomainUUID,
		}),
		subscribe: (fn: () => void) => {
			mocks.listeners.push(fn);
			return () => {
				const i = mocks.listeners.indexOf(fn);
				if (i >= 0) mocks.listeners.splice(i, 1);
			};
		},
	};
	return {
		useDomainStore,
		domainStore: {
			setCurrentDomain: (uuid: string | null) => {
				mocks.domainState.currentDomainUUID = uuid;
				for (const fn of mocks.listeners) fn();
			},
			currentDomainUUID: () => mocks.domainState.currentDomainUUID,
		},
	};
});

import { domainStore } from "@/stores/domainStore";
import { sendMachineDiagnostics, useTextRoomStore } from "./textRoomStore";

beforeEach(() => {
	vi.clearAllMocks();
	mocks.domainState.currentDomainUUID = "domain-A";
	useTextRoomStore.setState({
		textRoom: null,
		textRoomName: null,
		textRoomDomainUUID: null,
		textRoomPassword: null,
		textRoomError: "",
		textRoomNeedsPassword: false,
		messages: [],
		hasMore: false,
		nextBefore: null,
		isAtBottom: true,
		loading: false,
		reactions: {},
	});
});

describe("textRoomStore 切域自动离开文字房", () => {
	it("域变化后 textRoom 与 textRoomDomainUUID 归零", () => {
		useTextRoomStore.setState({
			textRoom: "room-a",
			textRoomName: "room-a",
			textRoomDomainUUID: "domain-A",
			messages: [
				{
					uuid: "m1",
					room_uuid: "room-a",
					author_id: "alice",
					author_uuid: "u-alice",
					author_name: "Alice",
					author_avatar: "",
					content: "hi",
					deleted: false,
					created_at: "2026-12-01T00:00:00Z",
				} as never,
			],
		});

		domainStore.setCurrentDomain("domain-B");

		const state = useTextRoomStore.getState();
		expect(state.textRoom).toBeNull();
		expect(state.textRoomDomainUUID).toBeNull();
		expect(state.messages).toEqual([]);
	});

	it("域变化确实走 leaveTextRoom：sendMachine.generation 自增", () => {
		useTextRoomStore.setState({
			textRoom: "room-a",
			textRoomName: "room-a",
			textRoomDomainUUID: "domain-A",
		});
		const before = sendMachineDiagnostics.generation();

		domainStore.setCurrentDomain("domain-B");

		const after = sendMachineDiagnostics.generation();
		expect(after).toBe(before + 1);
	});

	it("textRoomDomainUUID 为 null 时不误触发（首次加载 / 未进房）", () => {
		useTextRoomStore.setState({
			textRoom: null,
			textRoomName: null,
			textRoomDomainUUID: null,
		});
		const before = sendMachineDiagnostics.generation();

		domainStore.setCurrentDomain("domain-C");

		// 未进房时不应调用 leaveTextRoom，generation 保持不变
		expect(sendMachineDiagnostics.generation()).toBe(before);
		expect(useTextRoomStore.getState().textRoom).toBeNull();
	});

	it("域未变化时不触发离开", () => {
		useTextRoomStore.setState({
			textRoom: "room-a",
			textRoomName: "room-a",
			textRoomDomainUUID: "domain-A",
		});
		const before = sendMachineDiagnostics.generation();

		// 同域重设：roomDomain === domain，守卫短路
		domainStore.setCurrentDomain("domain-A");

		expect(useTextRoomStore.getState().textRoom).toBe("room-a");
		expect(sendMachineDiagnostics.generation()).toBe(before);
	});
});
