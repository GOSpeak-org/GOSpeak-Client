import { connect } from "@/hooks/useConnection";
import { useSocketStore } from "@/stores/socketStore";
import { t } from "@gospeak/i18n";

/**
 * 顶栏常驻的信令连接指示（实时连接 / socket）。
 *
 * 语义约定：
 * - socket 按需建立（进聊天 / 域 / 房间才连），尚未开始连接（"new"）时不渲染，
 *   避免发现域、资料、管理页看到误导性的红色「已断开」。
 * - 已开始连接后：连接中（黄）/ 已连接（绿）/ 已断开（红，可点击重连）。
 * - 房内语音连接状态由 VoiceStatusBar 单独表达，两者不是一回事。
 */
export default function ConnectionIndicator() {
	const connected = useSocketStore((s) => s.connected);
	const connecting = useSocketStore((s) => s.connecting);
	const socketState = useSocketStore((s) => s.socketState);

	// 按需连接尚未发起：不显示任何告警。
	if (socketState === "new" && !connected && !connecting) return null;

	const state =
		connected || socketState === "open"
			? "online"
			: connecting || socketState === "connecting" || socketState === "closing"
				? "connecting"
				: "offline";
	const label =
		state === "online"
			? t("已连接")
			: state === "connecting"
				? t("连接中")
				: t("已断开");
	const dot =
		state === "online"
			? "bg-success"
			: state === "connecting"
				? "bg-warning animate-pulse"
				: "bg-destructive";
	const text =
		state === "online"
			? "text-faint-foreground"
			: state === "connecting"
				? "text-warning"
				: "text-destructive";

	return (
		<button
			type="button"
			className={`flex min-h-8 min-w-8 max-md:min-h-11 max-md:min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2 py-1 text-xs transition-colors ${
				state === "offline" ? "hover:bg-muted" : "cursor-default"
			}`}
			title={
				state === "offline"
					? t("实时连接已断开，点击重新连接")
					: t("实时连接：{{label}}", { label })
			}
			aria-label={
				state === "offline"
					? t("实时连接已断开，点击重新连接")
					: t("实时连接：{{label}}", { label })
			}
			onClick={() => {
				if (state === "offline") connect();
			}}
			disabled={state !== "offline"}
		>
			<span className={`size-1.5 shrink-0 rounded-full ${dot}`} />
			<span className={`hidden md:inline ${text}`}>{label}</span>
		</button>
	);
}
