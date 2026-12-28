import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { denyAccess } from "@/utils/accessDenied";
import { hasPermission } from "@/access/permissions";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/manage/mute/")({
	beforeLoad: () => {
		if (!hasPermission("mute:manage")) {
			denyAccess();
		}
	},
	component: lazyRouteComponent(() => import("./-mutePage")),
	staticData: {
		title: t("禁言"),
	},
});
