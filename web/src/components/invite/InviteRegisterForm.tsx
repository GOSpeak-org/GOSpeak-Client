import { Button, Input } from "@gospeak/components";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import PasswordInput from "@/components/common/passwordInput";
import { t } from "@gospeak/i18n";

export interface InviteRegisterSubmit {
	username: string;
	password: string;
	nickname: string;
	email: string;
	emailCode: string;
}

export interface InviteRegisterFormProps {
	domainName: string;
	requiresApproval: boolean;
	submitting: boolean;
	error: string;
	emailRequired: boolean;
	codeSending: boolean;
	codeCountdown: number;
	onSubmit: (values: InviteRegisterSubmit) => void;
	onSendEmailCode: (email: string) => void;
}

export function InviteRegisterForm(props: InviteRegisterFormProps) {
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [nickname, setNickname] = useState("");
	const [email, setEmail] = useState("");
	const [emailCode, setEmailCode] = useState("");
	const [touched, setTouched] = useState({
		username: false,
		password: false,
		email: false,
		emailCode: false,
	});

	const touch = (field: keyof typeof touched) =>
		setTouched((state) => (state[field] ? state : { ...state, [field]: true }));

	const usernameError =
		touched.username && !username.trim() ? t("用户名 是必填项") : "";
	// 密码少于 8 位原先被 submit 静默拦截（只有 placeholder 提示），
	// 这里补成可见错误，blur/change 后立即反馈。
	const passwordError = !touched.password
		? ""
		: !password
			? t("密码 是必填项")
			: password.length < 8
				? t("密码至少 8 位")
				: "";
	const emailError =
		props.emailRequired && touched.email && !email.trim()
			? t("邮箱 是必填项")
			: "";
	const emailCodeError =
		props.emailRequired &&
		email.trim() &&
		touched.emailCode &&
		!emailCode.trim()
			? t("验证码 是必填项")
			: "";

	const submitLabel = props.requiresApproval
		? t("注册并提交申请")
		: t("注册并加入");

	function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		// 提交时把所有相关字段标成 touched，校验结果直接可见，不再静默 return。
		setTouched({
			username: true,
			password: true,
			email: props.emailRequired,
			emailCode: props.emailRequired,
		});
		if (!username.trim()) return;
		if (password.length < 8) return;
		if (props.emailRequired && (!email.trim() || !emailCode.trim())) return;
		props.onSubmit({
			username: username.trim(),
			password,
			nickname: nickname.trim(),
			email: email.trim(),
			emailCode: emailCode.trim(),
		});
	}

	return (
		<form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
			<p className="text-muted-foreground text-sm leading-6">
				{t("注册后")}
				{props.requiresApproval
					? t("提交加入申请，管理员通过后即可进入")
					: t("立即加入")}
				「{props.domainName}」。
			</p>

			<label className="block">
				<span className="text-muted-foreground mb-1 block text-xs font-medium">
					{t("用户名")}
				</span>
				<Input
					value={username}
					autoComplete="username"
					onChange={(e) => {
						setUsername(e.currentTarget.value);
						if (e.currentTarget.value.trim())
							setTouched((t) => ({ ...t, username: false }));
					}}
					onBlur={() => touch("username")}
				/>
				{usernameError && (
					<span role="alert" className="text-destructive mt-1 block text-xs">
						{usernameError}
					</span>
				)}
			</label>

			<label className="block">
				<span className="text-muted-foreground mb-1 block text-xs font-medium">
					{t("密码")}
				</span>
				<PasswordInput
					value={password}
					autoComplete="new-password"
					placeholder={t("至少 8 位")}
					aria-invalid={Boolean(passwordError)}
					onChange={(e) => setPassword(e.currentTarget.value)}
					onBlur={() => touch("password")}
				/>
				{passwordError && (
					<span role="alert" className="text-destructive mt-1 block text-xs">
						{passwordError}
					</span>
				)}
			</label>

			<label className="block">
				<span className="text-muted-foreground mb-1 block text-xs font-medium">
					{t("昵称（选填）")}
				</span>
				<Input
					value={nickname}
					maxLength={32}
					placeholder={t("不填则使用用户名")}
					onChange={(e) => setNickname(e.currentTarget.value)}
				/>
			</label>

			<label className="block">
				<span className="text-muted-foreground mb-1 block text-xs font-medium">
					{t("邮箱")}
					{props.emailRequired ? "" : t("（选填）")}
				</span>
				<Input
					type="email"
					value={email}
					autoComplete="email"
					aria-invalid={Boolean(emailError)}
					onChange={(e) => setEmail(e.currentTarget.value)}
					onBlur={() => touch("email")}
				/>
				{emailError && (
					<span role="alert" className="text-destructive mt-1 block text-xs">
						{emailError}
					</span>
				)}
			</label>

			{email.trim() && (
				<div className="flex gap-2">
					<Input
						value={emailCode}
						placeholder={t("验证码")}
						aria-invalid={Boolean(emailCodeError)}
						onChange={(e) => setEmailCode(e.currentTarget.value)}
						onBlur={() => touch("emailCode")}
					/>
					<Button
						type="button"
						variant="outline"
						disabled={props.codeSending || props.codeCountdown > 0}
						onClick={() => props.onSendEmailCode(email.trim())}
					>
						{props.codeSending
							? t("发送中...")
							: props.codeCountdown > 0
								? t("{{p0}}s 后重发", { p0: props.codeCountdown })
								: t("发送验证码")}
					</Button>
				</div>
			)}
			{email.trim() && emailCodeError && (
				<span role="alert" className="text-destructive block text-xs">
					{emailCodeError}
				</span>
			)}

			{props.error && (
				<p
					role="alert"
					className="border-destructive/50 bg-destructive/10 text-destructive rounded-sm border px-3 py-2 text-sm"
				>
					{props.error}
				</p>
			)}

			<Button type="submit" size="lg" disabled={props.submitting}>
				{props.submitting ? (
					<Loader2 className="size-4 animate-spin" />
				) : (
					submitLabel
				)}
			</Button>
		</form>
	);
}
