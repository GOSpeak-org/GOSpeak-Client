import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiClient } from "@gospeak/api-client";
import { hasPermission } from "@/access/permissions";
import { useThemeStore } from "@/stores/themeStore";
import { denyAccess } from "@/utils/accessDenied";
import {
	PLUGIN_IFRAME_SANDBOX,
	PLUGIN_POST_TARGET_ORIGIN,
	isTrustedPluginMessage,
	resolvePluginEntrySrc,
} from "../-pluginIframe";
import { t } from "@gospeak/i18n";

interface PluginPageInfo {
	plugin_id: string;
	route_path: string;
	mode: string;
	entry_url?: string;
}

export const Route = createFileRoute("/(app)/plugins/$pluginId/$")({
	// 登录态由 (app)/route.tsx 统一守卫；这里补插件级入口权限。
	// 插件页面没有独立的权限码：插件安装、启停与页面挂载全部由平台管理员控制
	// （服务端 /api/v1/plugin/* 管理路由要求 admin），因此复用管理插件页的
	// role:manage 作为入口门禁。
	// TODO(plugin-authz): /api/v1/plugin/pages 与 /api/v1/plugin/browser/* 目前只校验
	// JWT + BanCheck，没有逐插件鉴权；在服务端补上插件级授权前，这个前端守卫只能
	// 收敛入口，不能当作安全边界。服务端落地后改为读取插件声明的可见范围。
	beforeLoad: () => {
		if (!hasPermission("role:manage")) {
			denyAccess(t("你没有访问插件页面的权限"));
		}
	},
	component: PluginPageHost,
	staticData: { title: t("插件页面") },
});

function PluginPageHost() {
	const { pluginId, _splat } = Route.useParams();
	const [pages, setPages] = useState<PluginPageInfo[] | null>(null);
	const [loadError, setLoadError] = useState("");
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const theme = useThemeStore((state) => state.theme);
	const isDark = useThemeStore((state) => state.isDark);

	useEffect(() => {
		let cancelled = false;
		setPages(null);
		setLoadError("");
		void (async () => {
			try {
				const data = await apiClient.get<PluginPageInfo[]>({
					url: `/api/v1/plugin/pages/${encodeURIComponent(pluginId)}`,
					silentError: true,
				});
				if (!cancelled) setPages(Array.isArray(data) ? data : []);
			} catch {
				if (!cancelled) {
					setPages([]);
					setLoadError(t("插件页面不可用或尚未被管理员确认"));
				}
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [pluginId]);

	const splatPath = useMemo(() => (_splat ?? "").replace(/^\/+/, ""), [_splat]);
	const page = useMemo(() => {
		if (!pages) return null;
		return pages.find((entry) => entry.plugin_id === pluginId) ?? null;
	}, [pages, pluginId]);

	// 插件文档处于不透明源（sandbox 无 allow-same-origin），targetOrigin 只能是 "*"，
	// 传具体 origin 会让浏览器静默丢弃消息；安全性由 source + 类型白名单保证。
	const postToPlugin = useCallback((message: unknown) => {
		iframeRef.current?.contentWindow?.postMessage(
			message,
			PLUGIN_POST_TARGET_ORIGIN,
		);
	}, []);

	const sendTheme = useCallback(() => {
		postToPlugin({ type: "gospeak:theme", theme, isDark });
	}, [postToPlugin, theme, isDark]);

	useEffect(() => {
		sendTheme();
	}, [sendTheme]);

	useEffect(() => {
		const onMessage = (event: MessageEvent) => {
			if (
				!isTrustedPluginMessage(
					event,
					iframeRef.current,
					window.location.origin,
				)
			)
				return;
			const payload = event.data as {
				type: string;
				request_id?: string;
				payload?: unknown;
			};
			if (payload.type === "gospeak:theme-request") {
				sendTheme();
				return;
			}
			const endpoint =
				payload.type === "gospeak:browser-refresh" ? "refresh" : "call";
			const routePath = `/plugins/${pluginId}/${splatPath}`;
			void apiClient
				.post({
					url: `/api/v1/plugin/browser/${endpoint}`,
					data: {
						plugin_id: pluginId,
						route_path: routePath,
						kind: endpoint,
						payload: payload.payload ?? {},
					},
					silentError: true,
				})
				.then((result) => {
					postToPlugin({
						type: "gospeak:browser-result",
						request_id: payload.request_id,
						data: result,
					});
				})
				.catch(() => {
					postToPlugin({
						type: "gospeak:browser-result",
						request_id: payload.request_id,
						error: "failed",
					});
				});
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, [pluginId, postToPlugin, sendTheme, splatPath]);

	if (pages === null)
		return (
			<div className="p-4 text-sm text-muted-foreground">
				{t("正在加载插件页面…")}
			</div>
		);
	if (!page)
		return (
			<div className="p-4 text-sm text-destructive">
				{loadError || t("插件页面未确认")}
			</div>
		);
	if (page.plugin_id !== pluginId)
		return (
			<div className="p-4 text-sm text-destructive">
				{t("插件页面标识不匹配")}
			</div>
		);

	const fallbackSrc = `/plugins/${encodeURIComponent(pluginId)}/${splatPath}`;
	// 只放行同源入口：//evil.com 这类协议相对地址会被 URL 解析成外部 origin 并被拒绝
	const src = resolvePluginEntrySrc(
		page.entry_url,
		fallbackSrc,
		window.location.origin,
	);
	return (
		<div className="h-full w-full min-h-0 min-w-0">
			<iframe
				ref={iframeRef}
				title={t("插件页面：{{pluginId}}", { pluginId: pluginId })}
				src={src}
				sandbox={PLUGIN_IFRAME_SANDBOX}
				referrerPolicy="no-referrer"
				className="h-full w-full border-0"
				onLoad={sendTheme}
			/>
		</div>
	);
}
