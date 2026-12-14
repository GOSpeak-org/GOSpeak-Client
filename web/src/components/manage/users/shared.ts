import { t } from "@gospeak/i18n";

// 用户管理页共享常量与文案，页面与下沉组件同源于此。
export const ROLES = ["user", "admin", "ban"];
export const USER_PAGE_SIZE = 20;
export const NONE_USER = "__none__";

export function roleLabel(role: string) {
	if (role === "admin") return t("管理员");
	if (role === "ban") return t("封禁");
	return t("用户");
}

export const selectClass =
	"h-8 w-auto gap-1 px-2 text-xs disabled:cursor-not-allowed disabled:opacity-50";

export const iconBtnClass =
	"text-muted-foreground hover:bg-muted inline-flex size-11 min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-sm text-xs transition-colors disabled:pointer-events-none disabled:opacity-50";
