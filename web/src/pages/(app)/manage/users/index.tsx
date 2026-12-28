import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { denyAccess } from "@/utils/accessDenied";
import { hasPermission } from "@/access/permissions";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/manage/users/")({
	beforeLoad: () => {
		if (!hasPermission("user:read")) {
			denyAccess();
		}
	},
	component: lazyRouteComponent(() => import("./-usersPage"), "UsersPage"),
	staticData: {
		title: t("用户管理"),
	},
});
