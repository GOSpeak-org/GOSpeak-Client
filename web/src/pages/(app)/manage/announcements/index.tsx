import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { denyAccess } from "@/utils/accessDenied";
import { hasPermission } from "@/access/permissions";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/manage/announcements/")({
	beforeLoad: () => {
		if (
			!hasPermission("announcement:manage") &&
			!hasPermission("domain:manage")
		) {
			denyAccess();
		}
	},
	component: lazyRouteComponent(() => import("./-announcementsPage")),
	staticData: { title: t("公告") },
});
