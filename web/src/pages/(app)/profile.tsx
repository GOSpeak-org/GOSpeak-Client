import { createFileRoute } from "@tanstack/react-router";
import ProfileForm from "@/components/profile/profileForm";
import { cardHeaderClass } from "@/layouts/common/cardHeaderClass";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/profile")({
	component: ProfilePage,
	staticData: {
		title: t("个人资料"),
	},
});

export function ProfilePage() {
	return (
		<div className="border-border bg-card flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-xl border shadow-sm">
			<header
				className={`${cardHeaderClass} px-4 md:px-5`}
				title={t("管理头像与显示昵称。用户名与角色由系统分配，不可自行修改。")}
			>
				<h1>{t("个人资料")}</h1>
			</header>
			<div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
				<ProfileForm variant="page" initialMode="view" />
			</div>
		</div>
	);
}
