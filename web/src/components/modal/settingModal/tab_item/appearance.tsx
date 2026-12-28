import {
	useThemeStore,
	darkThemes,
	lightThemes,
	setDarkMode,
	switchDarkTheme,
	switchLightTheme,
	type ThemeOption,
} from "@/stores/themeStore";
import BackgroundSection from "./BackgroundSection";
import { Page, Section, Toggle } from "./shared";
import type { SettingTabConfig } from "./types";
import { LOCALE_OPTIONS, setLocale, t, useLocaleStore } from "@gospeak/i18n";

function ThemeCard({
	option,
	active,
	onSelect,
}: {
	option: ThemeOption;
	active: boolean;
	onSelect: () => void;
}) {
	return (
		<button
			type="button"
			className={`cursor-pointer rounded-lg border p-3 text-left transition ${
				active
					? "border-foreground/50 bg-selected ring-2 ring-primary"
					: "border-border hover:border-foreground/25"
			}`}
			onClick={onSelect}
			data-theme={option.name}
		>
			<div className="mb-2 flex gap-1">
				<span className="bg-primary size-3 rounded-full" />
				<span className="bg-secondary size-3 rounded-full" />
				<span className="bg-accent size-3 rounded-full" />
				<span className="bg-neutral size-3 rounded-full" />
			</div>
			<div className="text-foreground text-sm font-medium">{option.label}</div>
			<div className="text-muted-foreground text-2xs">{option.name}</div>
		</button>
	);
}

function AppearanceForm() {
	const isDark = useThemeStore((s) => s.isDark);
	const darkTheme = useThemeStore((s) => s.darkTheme);
	const lightTheme = useThemeStore((s) => s.lightTheme);
	const themes = isDark ? darkThemes : lightThemes;
	const activeTheme = isDark ? darkTheme : lightTheme;
	const locale = useLocaleStore((s) => s.locale);

	return (
		<Page
			title={t("外观")}
			desc={t(
				"浅色与深色主题分开保存。打开深色模式后，下方列表切换为深色主题配置；关闭则配置浅色主题。",
			)}
		>
			<Section title={t("语言")} desc={t("选择界面显示语言")}>
				<div
					role="radiogroup"
					aria-label={t("界面语言")}
					className="grid grid-cols-2 gap-2 @md:max-w-md"
				>
					{LOCALE_OPTIONS.map((option) => {
						const active = locale === option.value;
						return (
							<button
								key={option.value}
								type="button"
								role="radio"
								aria-checked={active}
								className={`cursor-pointer rounded-lg border p-3 text-left transition ${
									active
										? "border-foreground/50 bg-selected ring-primary ring-2"
										: "border-border hover:border-foreground/25"
								}`}
								onClick={() => setLocale(option.value)}
							>
								<div className="text-foreground text-sm font-medium">
									{option.label}
								</div>
								<div className="text-muted-foreground text-2xs">
									{option.value}
								</div>
							</button>
						);
					})}
				</div>
			</Section>

			<Section title={t("显示模式")}>
				<Toggle
					label={t("深色模式")}
					desc={t(
						"关闭时配置浅色主题；开启时切换到深色模式，并配置深色主题。两种选择会分别记住。",
					)}
					checked={isDark}
					onChange={setDarkMode}
				/>
			</Section>

			<Section title={isDark ? t("深色主题") : t("浅色主题")}>
				<p className="text-muted-foreground -mt-1 mb-1 text-xs leading-relaxed">
					{t("当前正在配置")}
					<span className="text-muted-foreground mx-1 font-medium">
						{isDark ? t("深色") : t("浅色")}
					</span>
					{t("模式主题。已选：")}
					<span className="text-muted-foreground mx-1 font-medium">
						{activeTheme}
					</span>
				</p>
				<div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-4">
					{themes.map((option) => (
						<ThemeCard
							key={option.name}
							option={option}
							active={activeTheme === option.name}
							onSelect={() =>
								isDark
									? switchDarkTheme(option.name)
									: switchLightTheme(option.name)
							}
						/>
					))}
				</div>
			</Section>

			<BackgroundSection />
		</Page>
	);
}

const appearance: SettingTabConfig = {
	id: "appearance",
	label: t("外观"),
	icon: "palette",
	component: AppearanceForm,
};

export default appearance;
