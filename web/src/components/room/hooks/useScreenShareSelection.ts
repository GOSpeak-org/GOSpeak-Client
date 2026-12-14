import type { RemoteVideoTrackLike } from "@gospeak/sfu-client/types";
import { toast } from "@gospeak/components";
import { useCallback, useMemo, useState } from "react";
import { useScreenShareStore } from "@/stores/screenShareStore";
import { useWatchScreenShare } from "../useWatchScreenShare";
import { t } from "@gospeak/i18n";

export interface ShareEntry {
	key: string;
	identity: string;
	track: RemoteVideoTrackLike;
	isLocal: boolean;
}

/**
 * 屏幕共享的「看谁的」选择状态：观看条与成员卡片的共享角标共用这一份。
 *
 * activeKey 与 pendingIdentity 必须同处一室：切换共享要先订阅成功再换主画面，
 * 订阅期间主画面仍是旧共享，而 pendingIdentity 让切换条把目标按钮标成「正在订阅」。
 * 拆开就会允许连点，或在订阅失败时留下错误的选中项。
 *
 * 选中项由 shareEntries 派生而不是单独存 track：共享者离开后该项从候选里消失，
 * 主画面自动回落到成员网格，不需要额外的清理逻辑。
 */
export function useScreenShareSelection(myName: string | undefined) {
	const remoteVideos = useScreenShareStore((s) => s.remote);
	const remotePublications = useScreenShareStore((s) => s.remotePublications);
	const localSharing = useScreenShareStore((s) => s.localSharing);
	const localTrack = useScreenShareStore((s) => s.localTrack);
	const { watchScreenShare, stopWatchingScreenShare } = useWatchScreenShare();

	// 「可观看」与「已有 track」是两回事：角标跟 publication 走，主画面跟 track 走，
	// 首次观看必须先订阅，等 track 到达才有画面。
	const sharingIdentities = useMemo(() => {
		const ids = new Set(remotePublications.map((item) => item.identity));
		if (localSharing && localTrack && myName) ids.add(myName);
		return ids;
	}, [remotePublications, localSharing, localTrack, myName]);

	const shareEntries = useMemo<ShareEntry[]>(() => {
		const entries = remoteVideos
			.filter((item) => item.source === "screen")
			.map((item) => ({
				key: `remote:${item.identity}`,
				identity: item.identity,
				track: item.track,
				isLocal: false,
			}));
		if (localSharing && localTrack) {
			// 自预览排在首位，与成员网格里自己排第一保持一致
			entries.unshift({
				key: "local",
				identity: myName ?? "",
				track: localTrack,
				isLocal: true,
			});
		}
		return entries;
	}, [remoteVideos, localSharing, localTrack, myName]);

	const [activeKey, setActiveKey] = useState<string | null>(null);
	const [pendingIdentity, setPendingIdentity] = useState<string | null>(null);

	const activeEntry =
		shareEntries.find((entry) => entry.key === activeKey) ?? null;

	const switchToShare = useCallback(
		async (identity: string, key: string) => {
			if (key === activeKey) return;
			// 自预览不需要远端订阅，直接换主画面
			if (key === "local") {
				setActiveKey("local");
				return;
			}
			setPendingIdentity(identity);
			try {
				await Promise.resolve(watchScreenShare(identity));
				setActiveKey(key);
			} catch {
				toast.error(t("观看共享失败，请稍后重试"));
			} finally {
				setPendingIdentity(null);
			}
		},
		[activeKey, watchScreenShare],
	);

	const handleWatchShare = useCallback(
		(identity: string) => {
			const key = identity === myName ? "local" : `remote:${identity}`;
			void switchToShare(identity, key);
		},
		[myName, switchToShare],
	);

	const exitShareView = useCallback(() => {
		// 退出预览只清本地选中项；远端共享必须让 provider 退订，否则 track 会继续下发
		if (activeEntry?.isLocal) {
			setActiveKey(null);
			return;
		}
		void Promise.resolve(stopWatchingScreenShare()).catch(() => {
			toast.error(t("退出共享失败，请稍后重试"));
		});
		setActiveKey(null);
	}, [activeEntry, stopWatchingScreenShare]);

	return {
		sharingIdentities,
		shareEntries,
		activeEntry,
		pendingIdentity,
		switchToShare,
		handleWatchShare,
		exitShareView,
	};
}
