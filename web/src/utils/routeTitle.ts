import { t } from "@gospeak/i18n";

/** 只取 TanStack Router 匹配结果里用得到的部分，staticData 在各页面自行声明。 */
export interface RouteMatchLike {
	staticData?: unknown;
}

// 兜底映射：只在路由未配置 staticData.title、且路径段不是动态参数时使用
export const SEGMENT_TITLES: Record<string, string> = {
	discover: t("发现域"),
	chat: t("聊天"),
	link: t("分享链接"),
	profile: t("个人资料"),
	guest: t("访客访问"),
	login: t("登录"),
	register: t("注册"),
	manage: t("管理"),
	domain: t("语音域"),
	domains: t("域管理"),
	users: t("用户管理"),
	roles: t("角色权限"),
	mute: t("禁言"),
	ban: t("封禁"),
	sfu: t("SFU 管理"),
	storage: t("存储"),
	email: t("邮箱"),
	oauth: "OAuth",
	monitor: t("服务监控"),
};

/**
 * 推导窗口标题：优先取路由链上最近一级的 staticData.title（各页面已配置中文名），
 * 避免把 /manage/domains 的末段原样显示成 "domains"；动态段（UUID / 数字 ID）
 * 不作为标题，回退到父级路径段；都没有时回退 GOSpeak。
 */
export function resolveRouteTitle(
	matches: readonly RouteMatchLike[],
	pathname: string,
): string {
	for (let i = matches.length - 1; i >= 0; i--) {
		const data = matches[i].staticData as { title?: string } | undefined;
		if (data?.title) return data.title;
	}
	const segments = pathname.split("/").filter(Boolean);
	const last = segments.at(-1);
	const fallback =
		last && /^[0-9a-f-]{8,}$/i.test(last) ? segments.at(-2) : last;
	return (fallback ? SEGMENT_TITLES[fallback] : undefined) ?? "GOSpeak";
}
