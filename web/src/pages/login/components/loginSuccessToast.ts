import { toast } from "@gospeak/components";
import { t } from "@gospeak/i18n";

export function showLoginSuccessToast() {
	toast.success(t("登录成功"));
}
