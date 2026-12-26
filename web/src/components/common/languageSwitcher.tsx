import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@gospeak/components";
import { Check, Languages } from "lucide-react";
import {
	setLocale,
	useTranslation,
	useLocaleStore,
	type Locale,
} from "@gospeak/i18n";

const LOCALE_OPTIONS: { value: Locale; label: string }[] = [
	{ value: "zh-CN", label: "简体中文" },
	{ value: "en-US", label: "English" },
];

export default function LanguageSwitcher() {
	const locale = useLocaleStore((s) => s.locale);
	const { t } = useTranslation();

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					className="hover:bg-muted flex min-h-8 min-w-8 max-md:min-h-11 max-md:min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-1.5 py-1 text-xs transition-colors"
					aria-label={t("language.switch")}
				>
					<span className="text-muted-foreground inline-flex w-5 items-center justify-center text-xs">
						{locale === "zh-CN" ? "中" : "EN"}
					</span>
					<Languages className="size-4" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuLabel>{t("language.switch")}</DropdownMenuLabel>
				<DropdownMenuSeparator />
				{LOCALE_OPTIONS.map((option) => (
					<DropdownMenuItem
						key={option.value}
						onClick={() => setLocale(option.value)}
					>
						<span className="flex-1">{option.label}</span>
						{locale === option.value && <Check className="size-4" />}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
