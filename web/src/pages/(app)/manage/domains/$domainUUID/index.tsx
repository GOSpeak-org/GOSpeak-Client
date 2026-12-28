import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/manage/domains/$domainUUID/")({
	component: lazyRouteComponent(
		() => import("./-domainDetailPage"),
		"DomainDetailPage",
	),
	staticData: {
		title: t("域管理"),
	},
});
