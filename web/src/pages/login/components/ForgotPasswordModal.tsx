import {
	Button,
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	Input,
	toast,
} from "@gospeak/components";
import { useState } from "react";
import { localizedApiMessage } from "@gospeak/api-client";
import { resetPassword } from "@gospeak/api-client/auth";
import PasswordInput from "@/components/common/passwordInput";
import { sendEmailCode } from "@gospeak/api-client/email";
import { t } from "@gospeak/i18n";

export interface ForgotPasswordModalProps {
	open: boolean;
	onClose: () => void;
}

export default function ForgotPasswordModal({
	open,
	onClose,
}: ForgotPasswordModalProps) {
	const [email, setEmail] = useState("");
	const [code, setCode] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [step, setStep] = useState<"email" | "code">("email");
	const [codeSending, setCodeSending] = useState(false);
	const [error, setError] = useState("");

	async function handleSendCode(e: React.FormEvent) {
		e.preventDefault();
		setError("");
		setCodeSending(true);
		try {
			await sendEmailCode(
				{ email: email.trim(), scene: "reset_password" },
				{ skipErrorToast: true },
			);
			setStep("code");
			toast.success(t("验证码已发送"));
		} catch (err) {
			// 后端未配置邮箱验证时会返回英文 503，这里走统一词表转中文并在弹窗内展示
			setError(localizedApiMessage(err, t("验证码发送失败，请稍后重试")));
		} finally {
			setCodeSending(false);
		}
	}

	async function handleReset(e: React.FormEvent) {
		e.preventDefault();
		setError("");
		const pwd = newPassword;
		try {
			await resetPassword(email, code, pwd, { skipErrorToast: true });
			onClose();
			toast.success(t("密码已重置，请登录"));
		} catch (err) {
			setError(localizedApiMessage(err, t("密码重置失败")));
		}
	}

	if (!open) return null;

	return (
		<Dialog open onOpenChange={(v) => !v && onClose()}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("重置密码")}</DialogTitle>
				</DialogHeader>
				{step === "email" ? (
					<form onSubmit={handleSendCode}>
						<label className="mb-3 block">
							<span className="mb-1 block text-sm">{t("邮箱")}</span>
							<Input
								type="email"
								required
								placeholder={t("请输入注册邮箱")}
								value={email}
								onChange={(e) => setEmail(e.target.value)}
							/>
						</label>
						{error && (
							<p role="alert" className="text-destructive mb-3 text-xs">
								{error}
							</p>
						)}
						<Button type="submit" className="w-full" disabled={codeSending}>
							{codeSending ? t("发送中...") : t("发送验证码")}
						</Button>
					</form>
				) : (
					<form onSubmit={handleReset}>
						<label className="mb-3 block">
							<span className="mb-1 block text-sm">{t("邮箱")}</span>
							<Input type="email" value={email} disabled />
						</label>
						<label className="mb-3 block">
							<span className="mb-1 block text-sm">{t("验证码")}</span>
							<Input
								type="text"
								placeholder={t("请输入邮箱验证码")}
								value={code}
								onChange={(e) => setCode(e.target.value)}
							/>
						</label>
						<label className="mb-3 block">
							<span className="mb-1 block text-sm">{t("新密码")}</span>
							<PasswordInput
								name="newPassword"
								placeholder={t("请输入新密码")}
								value={newPassword}
								onChange={(e) => setNewPassword(e.target.value)}
							/>
						</label>
						{error && (
							<p role="alert" className="text-destructive mb-3 text-xs">
								{error}
							</p>
						)}
						<Button type="submit" className="w-full">
							{t("重置密码")}
						</Button>
					</form>
				)}
				<div className="flex justify-end">
					<Button variant="outline" onClick={onClose}>
						{t("取消")}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
