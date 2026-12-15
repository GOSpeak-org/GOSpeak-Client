import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OverlayPreview } from "./OverlayPreview";

afterEach(cleanup);

describe("OverlayPreview", () => {
	it("渲染 3 个示例成员，发言者排前且高亮、静音者显示静音图标", () => {
		render(<OverlayPreview enabled opacity={1} scale={0} />);
		const names = screen.getAllByTestId("overlay-member-name");
		expect(names).toHaveLength(3);
		expect(names[0].textContent).toBe("阿星");
		expect(names[0].className).toContain("font-bold");
		expect(screen.getAllByTestId("overlay-muted-icon")).toHaveLength(1);
	});

	it("渲染 GOSPEAK 字标、房间名与人数（对齐原生 HUD 头部）", () => {
		render(<OverlayPreview enabled opacity={1} scale={0} />);
		expect(screen.getByText("GOSPEAK")).toBeTruthy();
		expect(screen.getByText("开黑小队")).toBeTruthy();
		expect(screen.getAllByText("3 人").length).toBeGreaterThan(0);
	});

	it("enabled=false 时显示已关闭并灰掉预览", () => {
		render(<OverlayPreview enabled={false} opacity={1} scale={0} />);
		expect(screen.getByText(/覆盖层已关闭/)).toBeTruthy();
		expect(screen.getByTestId("overlay-preview").className).toContain(
			"opacity-40",
		);
	});

	it("opacity 反映到容器 style", () => {
		render(<OverlayPreview enabled opacity={0.5} scale={0} />);
		expect(
			(screen.getByTestId("overlay-preview-content") as HTMLElement).style
				.opacity,
		).toBe("0.5");
	});

	it("scale 反映到内容 transform，0 视为 1 倍", () => {
		const { rerender } = render(
			<OverlayPreview enabled opacity={1} scale={0} />,
		);
		expect(
			(screen.getByTestId("overlay-preview-content") as HTMLElement).style
				.transform,
		).toContain("scale(1)");
		rerender(<OverlayPreview enabled opacity={1} scale={1.5} />);
		expect(
			(screen.getByTestId("overlay-preview-content") as HTMLElement).style
				.transform,
		).toContain("scale(1.5)");
	});

	it("深/浅背景切换按钮可切换", () => {
		render(<OverlayPreview enabled opacity={1} scale={0} />);
		const btn = screen.getByRole("button", { name: /切换背景/ });
		const before = screen.getByTestId("overlay-preview-stage").className;
		fireEvent.click(btn);
		expect(screen.getByTestId("overlay-preview-stage").className).not.toBe(
			before,
		);
	});
});
