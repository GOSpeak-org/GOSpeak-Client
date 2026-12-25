import { toast } from "@gospeak/components";
import {
	checkScreenRecording,
	guideScreenRecording,
	inDesktop,
} from "@gospeak/platform";
import { MonitorUp } from "lucide-react";
import {
	preflightBlockMessage,
	shareFailureMessage,
} from "./screenSharePermission";
import { useScreenShareStore } from "@/stores/screenShareStore";
import { useVoiceSessionContext } from "./VoiceSessionProvider";
import { t } from "@gospeak/i18n";

/**
 * 共享 / 停止共享按钮。
 *
 * 桌面 WebView 的 getDisplayMedia 没有系统选择器，必须先由宿主检查并引导屏幕录制
 * 权限，否则会被静默拒绝 —— 这套 preflight 只在这里实现一次，舞台胶囊与左下状态条
 * 都复用它，避免两条入口的失败提示各自漂移。
 */
export default function ScreenShareButton({
	className,
}: {
	className?: string;
}) {
	const { sfuClient } = useVoiceSessionContext();
	const localSharing = useScreenShareStore((s) => s.localSharing);
	const setScreenShareEnabled = sfuClient?.setScreenShareEnabled;
	if (!setScreenShareEnabled) return null;

	const toggle = () => {
		const enable = !localSharing;
		void (async () => {
			if (enable && inDesktop()) {
				let status = await checkScreenRecording();
				if (status === "denied" || status === "unknown") {
					status = await guideScreenRecording();
				}
				const blocked = preflightBlockMessage(status);
				if (blocked) {
					toast.error(blocked);
					return;
				}
			}
			try {
				await setScreenShareEnabled.call(sfuClient, enable);
			} catch (error) {
				const message = shareFailureMessage(error, inDesktop());
				if (message) toast.error(message);
			}
		})();
	};

	return (
		<button
			type="button"
			className={className}
			onClick={toggle}
			title={localSharing ? t("停止共享屏幕") : t("共享屏幕")}
			aria-label={localSharing ? t("停止共享屏幕") : t("共享屏幕")}
			aria-pressed={localSharing}
			data-active={localSharing}
		>
			<MonitorUp size={20} />
		</button>
	);
}
