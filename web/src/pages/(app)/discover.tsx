import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/discover")({
	component: lazyRouteComponent(
		() => import("./-discoverPage"),
		"DiscoverPage",
	),
	staticData: {
		title: t("发现域"),
	},
});
