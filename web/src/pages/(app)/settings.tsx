import { createFileRoute } from "@tanstack/react-router";
import SettingsPage from "@/components/mobile/settingsPage";
import { t } from "@gospeak/i18n";

export const Route = createFileRoute("/(app)/settings")({
	staticData: { title: t("设置") },
	component: SettingsPage,
});
