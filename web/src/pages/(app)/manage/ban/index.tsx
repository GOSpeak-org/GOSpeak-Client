import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { denyAccess } from "@/utils/accessDenied";
import { hasPermission } from "@/access/permissions";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/manage/ban/")({
	beforeLoad: () => {
		if (!hasPermission("user:update")) {
			denyAccess();
		}
	},
	component: lazyRouteComponent(() => import("./-banPage")),
	staticData: {
		title: t("封禁管理"),
	},
});
