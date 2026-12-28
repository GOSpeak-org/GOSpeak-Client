import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/chat")({
	component: lazyRouteComponent(() => import("./-chatPage"), "ChatPage"),
	staticData: { title: t("聊天") },
});
