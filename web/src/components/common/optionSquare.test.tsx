import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OptionSquare from "./optionSquare";

afterEach(() => {
	cleanup();
});

describe("OptionSquare", () => {
	it("tooltip 与按钮垂直居中", () => {
		const rect = {
			top: 120,
			height: 48,
			left: 8,
			right: 56,
		} as DOMRect;
		const rectSpy = vi
			.spyOn(HTMLElement.prototype, "getBoundingClientRect")
			.mockReturnValue(rect);
		try {
			render(
				<OptionSquare label="测试域">
					<span>测</span>
				</OptionSquare>,
			);
			fireEvent.mouseEnter(screen.getByRole("button", { name: "测试域" }));
			const tooltip = document.querySelector('[aria-hidden="true"]');
			expect(tooltip).not.toBeNull();
			expect((tooltip as HTMLElement).style.top).toBe("144px");
			expect((tooltip as HTMLElement).style.left).toBe("64px");
			expect((tooltip as HTMLElement).style.transform).toBe("translateY(-50%)");
		} finally {
			rectSpy.mockRestore();
		}
	});

	it("activates a double-click-only item with the Enter key", () => {
		const onDoubleClick = vi.fn();
		render(
			<OptionSquare
				label="测试域"
				requiresDoubleClick
				onDoubleClick={onDoubleClick}
			>
				<span>测</span>
			</OptionSquare>,
		);
		fireEvent.keyDown(screen.getByRole("button", { name: "测试域" }), {
			key: "Enter",
		});
		expect(onDoubleClick).toHaveBeenCalledTimes(1);
	});

	it("按钮用超椭圆连续曲率圆角，半径取 --radius-3xl", () => {
		render(
			<OptionSquare label="测试域">
				<span>测</span>
			</OptionSquare>,
		);
		// jsdom 的 CSSOM 不认 corner-shape（会折叠成 corner: 简写），这里只断言半径；
		// 超椭圆曲线本身由无头浏览器实测确认（computed corner-shape = superellipse(2)）。
		const button = screen.getByRole("button", { name: "测试域" });
		expect(button.style.borderRadius).toBe("var(--radius-3xl)");
	});

	it("选中态走边缘高亮呼吸光晕，未选中不带动效", () => {
		const { rerender } = render(
			<OptionSquare label="测试域">
				<span>测</span>
			</OptionSquare>,
		);
		const button = screen.getByRole("button", { name: "测试域" });
		expect(button.style.animation).toBe("");
		expect(button.getAttribute("aria-current")).toBeNull();

		rerender(
			<OptionSquare label="测试域" active>
				<span>测</span>
			</OptionSquare>,
		);
		expect(button.style.animation).toContain("sidebar-tile-breathe");
		expect(button.getAttribute("aria-current")).toBe("true");
	});

	it("纯展示态不渲染按钮，但与按钮共用超椭圆圆角与主题色", () => {
		const { container } = render(
			<OptionSquare interactive={false}>
				<span>测</span>
			</OptionSquare>,
		);
		expect(container.querySelector("button")).toBeNull();
		const tile = container.firstElementChild as HTMLElement;
		expect(tile.style.borderRadius).toBe("var(--radius-3xl)");
		expect(tile.className).toContain("bg-accent");
		expect(tile.className).toContain("size-12");
	});

	it("className 可覆盖方块尺寸", () => {
		const { container } = render(
			<OptionSquare interactive={false} className="size-16">
				<span>测</span>
			</OptionSquare>,
		);
		const tile = container.firstElementChild as HTMLElement;
		expect(tile.className).toContain("size-16");
		expect(tile.className).not.toContain("size-12");
	});
});
