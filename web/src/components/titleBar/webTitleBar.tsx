import { useUserStore } from "@/stores/userStore";
import AppTitleBar from "./appTitleBar";

/** Web 构建复用桌面 AppTitleBar：标题、状态区与交互与桌面端完全一致。 */
export default function WebTitleBar() {
	const loggedIn = useUserStore((s) => !!s.user);
	return <AppTitleBar showConnection={loggedIn} />;
}
