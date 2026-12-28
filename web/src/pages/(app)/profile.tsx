import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/profile")({
	component: lazyRouteComponent(() => import("./-profilePage"), "ProfilePage"),
	staticData: {
		title: t("个人资料"),
	},
});
