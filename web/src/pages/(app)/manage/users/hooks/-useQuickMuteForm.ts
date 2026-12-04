import type { QuickMuteValue } from "@/components/manage/users/QuickMuteForm";
import { useState } from "react";

const INITIAL: QuickMuteValue = {
	userId: "",
	duration: 3600,
	permanent: false,
	reason: "",
};

/** 快速禁言表单的客户端状态；提交编排仍留在页面。 */
export function useQuickMuteForm() {
	const [value, setValue] = useState<QuickMuteValue>(INITIAL);
	return {
		value,
		change: (patch: Partial<QuickMuteValue>) =>
			setValue((prev) => ({ ...prev, ...patch })),
		reset: () => setValue(INITIAL),
	};
}
