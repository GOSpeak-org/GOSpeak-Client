import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/chat/micControl", () => ({ default: () => null }));
vi.mock("@/components/chat/speakerControl", () => ({ default: () => null }));
vi.mock("@/handler_audio", () => ({
	setMasterMuted: vi.fn(),
	setMasterVolume: vi.fn(),
}));
vi.mock("@/stores/userStore", () => ({
	useUserStore: (selector: (state: unknown) => unknown) =>
		selector({
			user: {
				id: 1,
				uuid: "u-admin",
				name: "admin",
				display_name: "管理员",
				role: "admin",
			},
		}),
}));
vi.mock("@/stores/socketStore", () => ({
	useSocketStore: (selector: (state: unknown) => unknown) =>
		selector({ speechRestricted: false, speechRestrictionInfo: null }),
	socketStore: { currentRoom: () => null, emitMicState: vi.fn() },
}));
vi.mock("@/stores/voiceChatStore", () => ({
	useVoiceChatStore: (selector: (state: unknown) => unknown) =>
		selector({
			outputVolume: 50,
			inputVolume: 50,
			isOutMute: false,
			isInputMute: false,
		}),
	useVoiceChatActions: () => ({
		setOutputVolume: vi.fn(),
		setInputVolume: vi.fn(),
		setIsInputMute: vi.fn(),
		setIsOutMute: vi.fn(),
	}),
}));
// 卡片内容不是本测试对象；这里只关心 userBar 提供的 dialog 语义与焦点管理
vi.mock("@/components/modal/userCard", () => ({
	default: ({ onClose }: { onClose: () => void }) => (
		<div>
			<span>用户卡片内容</span>
			<button type="button" onClick={onClose}>
				关闭卡片
			</button>
		</div>
	),
}));

import UserBar from "./userBar";

afterEach(cleanup);

function openCard() {
	render(<UserBar />);
	const trigger = screen.getByRole("button", { name: "打开用户卡片：管理员" });
	return { trigger };
}

describe("UserBar 用户卡片 a11y", () => {
	it("触发按钮带 dialog 语义，打开后焦点进入卡片", () => {
		const { trigger } = openCard();
		expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("dialog")).toBeNull();

		fireEvent.click(trigger);

		const card = screen.getByRole("dialog", { name: "用户卡片" });
		expect(trigger.getAttribute("aria-expanded")).toBe("true");
		expect(card.getAttribute("tabindex")).toBe("-1");
		expect(document.activeElement).toBe(card);
	});

	it("Esc 关闭卡片，并把焦点还原到触发按钮", () => {
		const { trigger } = openCard();
		fireEvent.click(trigger);
		const card = screen.getByRole("dialog", { name: "用户卡片" });
		expect(document.activeElement).toBe(card);

		fireEvent.keyDown(document, { key: "Escape" });

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		expect(document.activeElement).toBe(trigger);
	});

	it("卡片内关闭按钮同样还原焦点", () => {
		const { trigger } = openCard();
		fireEvent.click(trigger);

		fireEvent.click(screen.getByRole("button", { name: "关闭卡片" }));

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(trigger);
	});
});
