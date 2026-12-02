import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	InviteRegisterForm,
	type InviteRegisterFormProps,
} from "./InviteRegisterForm";

function renderForm(overrides: Partial<InviteRegisterFormProps> = {}) {
	const onSubmit = vi.fn();
	const props: InviteRegisterFormProps = {
		domainName: "测试域",
		requiresApproval: false,
		submitting: false,
		error: "",
		emailRequired: true,
		codeSending: false,
		codeCountdown: 0,
		onSendEmailCode: vi.fn(),
		onSubmit,
		...overrides,
	};
	render(<InviteRegisterForm {...props} />);
	return { onSubmit, props };
}

function form(): HTMLFormElement {
	const element = document.querySelector("form");
	if (!element) throw new Error("表单未渲染");
	return element;
}

const usernameInput = () =>
	screen.getByLabelText(/^用户名/) as HTMLInputElement;
const passwordInput = () =>
	screen.getByPlaceholderText("至少 8 位") as HTMLInputElement;
const emailInput = () => screen.getByLabelText(/^邮箱/) as HTMLInputElement;
const emailCodeInput = () =>
	screen.getByPlaceholderText("验证码") as HTMLInputElement;

afterEach(cleanup);

describe("InviteRegisterForm 校验反馈", () => {
	it("密码少于 8 位时显示「密码至少 8 位」并标记 aria-invalid", () => {
		renderForm();
		const password = passwordInput();
		fireEvent.change(password, { target: { value: "1234567" } });
		fireEvent.blur(password);

		expect(screen.getByText("密码至少 8 位")).toBeTruthy();
		expect(password.getAttribute("aria-invalid")).toBe("true");
	});

	it("提交时先标 touched：空表单直接显示必填错误，不再静默 return", () => {
		const { onSubmit } = renderForm();

		fireEvent.submit(form());

		expect(onSubmit).not.toHaveBeenCalled();
		expect(screen.getByText("用户名 是必填项")).toBeTruthy();
		expect(screen.getByText("密码 是必填项")).toBeTruthy();
		expect(screen.getByText("邮箱 是必填项")).toBeTruthy();
	});

	it("缺验证码时提交显示「验证码 是必填项」", () => {
		const { onSubmit } = renderForm();
		fireEvent.change(usernameInput(), { target: { value: "alice" } });
		fireEvent.change(passwordInput(), { target: { value: "password123" } });
		fireEvent.change(emailInput(), {
			target: { value: "alice@example.com" },
		});

		fireEvent.submit(form());

		expect(onSubmit).not.toHaveBeenCalled();
		expect(screen.getByText("验证码 是必填项")).toBeTruthy();
	});

	it("合法表单提交时回调收到裁剪后的字段", () => {
		const { onSubmit } = renderForm();
		fireEvent.change(usernameInput(), { target: { value: "  alice  " } });
		fireEvent.change(passwordInput(), { target: { value: "password123" } });
		fireEvent.change(emailInput(), {
			target: { value: " alice@example.com " },
		});
		fireEvent.change(emailCodeInput(), { target: { value: " 123456 " } });

		fireEvent.submit(form());

		expect(onSubmit).toHaveBeenCalledWith({
			username: "alice",
			password: "password123",
			nickname: "",
			email: "alice@example.com",
			emailCode: "123456",
		});
	});

	it("emailRequired=false 时不强制邮箱与验证码", () => {
		const { onSubmit } = renderForm({ emailRequired: false });
		fireEvent.change(usernameInput(), { target: { value: "bob" } });
		fireEvent.change(passwordInput(), { target: { value: "password123" } });

		fireEvent.submit(form());

		expect(onSubmit).toHaveBeenCalledWith({
			username: "bob",
			password: "password123",
			nickname: "",
			email: "",
			emailCode: "",
		});
		expect(screen.queryByText("邮箱 是必填项")).toBeNull();
	});

	it("填写邮箱后出现发送验证码按钮，并用当前邮箱回调", () => {
		const onSendEmailCode = vi.fn();
		renderForm({ onSendEmailCode });
		fireEvent.change(emailInput(), { target: { value: "bob@example.com" } });

		fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));

		expect(onSendEmailCode).toHaveBeenCalledWith("bob@example.com");
	});
});
