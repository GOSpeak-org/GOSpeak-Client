import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PasswordInput from "./passwordInput";

afterEach(cleanup);

describe("PasswordInput 移动端命中区（M3）", () => {
	it("显示密码按钮用伪元素补足命中区，并可切换明文", () => {
		render(<PasswordInput placeholder="密码" />);
		const toggle = screen.getByRole("button", { name: "显示密码" });
		expect(toggle.className).toContain("after:-inset-2");
		const input = screen.getByPlaceholderText("密码") as HTMLInputElement;
		expect(input.type).toBe("password");
		fireEvent.click(toggle);
		expect(input.type).toBe("text");
		expect(screen.getByRole("button", { name: "隐藏密码" })).toBeTruthy();
	});
});
