import { Button } from "@gospeak/components";
import { useNavigate } from "@tanstack/react-router";
import {
	ArrowLeft,
	ChevronDown,
	LogOut,
	Palette,
	UserRound,
} from "lucide-react";
import { useState } from "react";
import { inMobile } from "@gospeak/platform";
import ServerUrlField from "@/components/common/serverUrlField";
import { AudioPanel } from "@/components/modal/settingModal/tab_item/audio";
import {
	OAuthBindingPanel,
	PasswordSection,
} from "@/components/modal/settingModal/tab_item/account";
import { VoicePanel } from "@/components/modal/settingModal/tab_item/voice";
import { clearSessionForServerSwitch } from "@/components/mobile/serverSwitch";
import AppSettingsSection from "@/components/mobile/appSettingsSection";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
import { useUserStore } from "@/stores/userStore";
import { roleLabel } from "@/utils/roleLabel";
import { t } from "@gospeak/i18n";

/**
 * 窄视口 / 移动端设置页（`/settings`）：Layout 在 isMobile 时导航到这里而不是弹窗，
 * 因此桌面 App 缩窄窗口同样会进入本页。账号安全相关面板与设置弹窗共用同一份组件。
 */
export default function SettingsPage() {
	const navigate = useNavigate();
	const user = useUserStore((s) => s.user);
	const logout = useUserStore((s) => s.logout);
	const [loggingOut, setLoggingOut] = useState(false);
	const mobile = inMobile();

	const doLogout = async () => {
		setLoggingOut(true);
		try {
			await logout();
		} finally {
			setLoggingOut(false);
			navigate({ to: "/login", replace: true });
		}
	};

	return (
		<div className="flex h-full flex-col overflow-y-auto pb-[env(safe-area-inset-bottom)]">
			<header
				className={`${cardHeaderClass} bg-card sticky top-0 z-10 gap-2 px-2`}
			>
				<button
					type="button"
					aria-label={t("返回")}
					className="hover:bg-muted flex size-9 max-md:size-11 cursor-pointer items-center justify-center rounded-sm transition-colors"
					onClick={() => navigate({ to: "/discover" })}
				>
					<ArrowLeft size={20} />
				</button>
				<h1>{t("设置")}</h1>
			</header>

			<div className="flex flex-col gap-3 p-3">
				<section className="bg-card border-border rounded-xl border shadow-sm p-4">
					<h2 className="mb-3 text-sm font-semibold">{t("外观")}</h2>
					<div className="text-muted-foreground flex items-center gap-2 text-sm">
						<Palette size={16} />
						<span>{t("主题")}</span>
						<span className="text-muted-foreground ml-auto text-xs">
							{t("跟随系统")}
						</span>
					</div>
				</section>

				<details className="bg-card border-border rounded-xl border shadow-sm">
					<summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold select-none [&::-webkit-details-marker]:hidden">
						<span>{t("音频设备")}</span>
						<ChevronDown
							size={16}
							className="text-muted-foreground shrink-0 transition-transform group-open:rotate-180"
						/>
					</summary>
					<div className="border-border border-t p-4">
						<AudioPanel />
					</div>
				</details>

				<details className="bg-card border-border rounded-xl border shadow-sm">
					<summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold select-none [&::-webkit-details-marker]:hidden">
						<span>{t("语音行为")}</span>
						<ChevronDown
							size={16}
							className="text-muted-foreground shrink-0 transition-transform group-open:rotate-180"
						/>
					</summary>
					<div className="border-border border-t p-4">
						<VoicePanel />
					</div>
				</details>

				<section className="bg-card border-border rounded-xl border shadow-sm p-4">
					<h2 className="mb-3 text-sm font-semibold">{t("账号")}</h2>
					<div className="flex items-center gap-3">
						<UserRound className="text-muted-foreground" size={32} />
						<div className="min-w-0 flex-1">
							<div className="truncate text-sm font-medium">
								{user?.display_name || user?.name || t("未登录")}
							</div>
							<div className="text-muted-foreground text-xs">
								{roleLabel(user?.role)}
							</div>
						</div>
						<Button
							variant="outline"
							size="sm"
							className="shrink-0"
							disabled={loggingOut || !user}
							onClick={() => void doLogout()}
						>
							<LogOut size={16} />
							{loggingOut ? t("退出中…") : t("退出登录")}
						</Button>
					</div>
					<PasswordSection />
					<OAuthBindingPanel />
				</section>

				{/* 服务器切换是低频高风险操作，放在账号卡之后，避免首屏误导（R2-7） */}
				<section className="bg-card border-border rounded-xl border shadow-sm p-4">
					<h2 className="mb-3 text-sm font-semibold">{t("服务器")}</h2>
					<ServerUrlField
						mobile={mobile}
						onBeforeSwitch={clearSessionForServerSwitch}
					/>
					<p className="text-muted-foreground mt-3 text-xs">
						{t(
							"切换服务器会清除当前登录会话并重新加载客户端，请使用新服务器的账号重新登录。",
						)}
					</p>
				</section>

				<AppSettingsSection />
			</div>
		</div>
	);
}
