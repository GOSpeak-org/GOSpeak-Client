import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eventToAccelerator, HotkeyCapture } from "./HotkeyCapture";

afterEach(cleanup);

const key = (
	k: string,
	mods: Partial<{
		ctrlKey: boolean;
		metaKey: boolean;
		altKey: boolean;
		shiftKey: boolean;
	}> = {},
) => ({
	key: k,
	ctrlKey: false,
	metaKey: false,
	altKey: false,
	shiftKey: false,
	...mods,
});

describe("eventToAccelerator", () => {
	it("Ctrl+Shift+O 生成 Ctrl+Shift+O", () => {
		expect(
			eventToAccelerator(key("O", { ctrlKey: true, shiftKey: true })),
		).toBe("Ctrl+Shift+O");
	});

	it("macOS 的 metaKey 映射为 Super，顺序固定 Super→Ctrl→Alt→Shift", () => {
		expect(
			eventToAccelerator(
				key("o", {
					metaKey: true,
					ctrlKey: true,
					altKey: true,
					shiftKey: true,
				}),
			),
		).toBe("Super+Ctrl+Alt+Shift+O");
	});

	it("命名键 F5 / Space / Escape 映射正确", () => {
		expect(eventToAccelerator(key("F5"))).toBe("F5");
		expect(eventToAccelerator(key(" "))).toBe("Space");
		expect(eventToAccelerator(key("Escape"))).toBe("Escape");
	});

	it("加号键本身生成 +", () => {
		expect(eventToAccelerator(key("+", { ctrlKey: true }))).toBe("Ctrl++");
	});

	it("数字键原样", () => {
		expect(eventToAccelerator(key("7", { shiftKey: true }))).toBe("Shift+7");
	});

	it("纯修饰键返回 null", () => {
		expect(eventToAccelerator(key("Control", { ctrlKey: true }))).toBeNull();
		expect(eventToAccelerator(key("Shift", { shiftKey: true }))).toBeNull();
		expect(eventToAccelerator(key("Meta", { metaKey: true }))).toBeNull();
		expect(eventToAccelerator(key("Alt", { altKey: true }))).toBeNull();
	});

	it("Tab 允许单独作为快捷键", () => {
		expect(eventToAccelerator(key("Tab"))).toBe("Tab");
	});
});

describe("HotkeyCapture", () => {
	it("渲染初始值，点击后进入捕获态", () => {
		render(
			<HotkeyCapture
				value="Ctrl+Shift+O"
				placeholder="Ctrl+Shift+O"
				onCommit={() => {}}
			/>,
		);
		const input = screen.getByRole("textbox");
		expect((input as HTMLInputElement).value).toBe("Ctrl+Shift+O");
		fireEvent.click(input);
		expect((input as HTMLInputElement).value).toBe("按下组合键…");
	});

	it("捕获组合键时提交新值并退出捕获态", () => {
		const onCommit = vi.fn();
		render(
			<HotkeyCapture value="" placeholder="Ctrl+Shift+O" onCommit={onCommit} />,
		);
		const input = screen.getByRole("textbox") as HTMLInputElement;
		fireEvent.click(input);
		fireEvent.keyDown(input, { key: "o", ctrlKey: true, shiftKey: true });
		expect(onCommit).toHaveBeenCalledWith("Ctrl+Shift+O");
		expect(input.value).toBe("Ctrl+Shift+O");
	});

	it("Esc 取消，不提交并恢复原值", () => {
		const onCommit = vi.fn();
		render(
			<HotkeyCapture value="Ctrl+L" placeholder="Ctrl+L" onCommit={onCommit} />,
		);
		const input = screen.getByRole("textbox") as HTMLInputElement;
		fireEvent.click(input);
		fireEvent.keyDown(input, { key: "Escape" });
		expect(onCommit).not.toHaveBeenCalled();
		expect(input.value).toBe("Ctrl+L");
	});

	it("无修饰的 Backspace 清空并提交空值", () => {
		const onCommit = vi.fn();
		render(
			<HotkeyCapture value="Ctrl+L" placeholder="Ctrl+L" onCommit={onCommit} />,
		);
		const input = screen.getByRole("textbox") as HTMLInputElement;
		fireEvent.click(input);
		fireEvent.keyDown(input, { key: "Backspace" });
		expect(onCommit).toHaveBeenCalledWith("");
		expect(input.value).toBe("");
	});

	it("blur 退出捕获态不提交", () => {
		const onCommit = vi.fn();
		render(
			<HotkeyCapture value="Ctrl+L" placeholder="Ctrl+L" onCommit={onCommit} />,
		);
		const input = screen.getByRole("textbox") as HTMLInputElement;
		fireEvent.click(input);
		fireEvent.blur(input);
		expect(onCommit).not.toHaveBeenCalled();
		expect(input.value).toBe("Ctrl+L");
	});

	it("外部 value 变化时同步显示", () => {
		const { rerender } = render(
			<HotkeyCapture value="" placeholder="P" onCommit={() => {}} />,
		);
		rerender(
			<HotkeyCapture value="Ctrl+K" placeholder="P" onCommit={() => {}} />,
		);
		expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(
			"Ctrl+K",
		);
	});
});
