import { t } from "@gospeak/i18n";

/**
 * 角色名展示文案：后端下发的是原始角色值（user / admin / ban），
 * 界面统一走本地化，不直接把英文原值露给用户。
 */
export function roleLabel(role: string | undefined | null): string {
	if (!role) return "";
	if (role === "admin") return t("管理员");
	if (role === "ban") return t("封禁");
	if (role === "user") return t("用户");
	// 未知 / 自定义角色保留原值，方便管理员识别。
	return role;
}
