import { toast } from "@gospeak/components";
import { t } from "@/i18n";

export function showLoginSuccessToast() {
	toast.success(t("登录成功"));
}
