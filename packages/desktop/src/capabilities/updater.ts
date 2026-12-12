import { bridge, command } from "../bridge";
import { desktopEvents } from "../events";
import { isDesktop } from "../runtime";

/** Info about the newest GitHub release and the installer for this platform. */
export interface ReleaseInfo {
	available: boolean;
	version: string;
	notes: string;
	current: string;
	assetName: string;
	url: string;
}

export interface Updater {
	/** Fires as download progress goes 0..1. */
	onProgress(handler: (fraction: number) => void): () => void;
	/** Open the GitHub releases page in the system browser when no installer matches. */
	openReleasePage(): Promise<void>;
	/**
	 * The host build version injected at compile time, without any network call.
	 * Use this — not the web bundle version — for anything the updater compares
	 * against, so the version shown in the UI is the one being compared.
	 */
	currentVersion(): Promise<string>;
	/** Check GitHub Releases for a newer desktop release and its matching installer. */
	checkRelease(): Promise<ReleaseInfo>;
	/** Download the chosen installer to ~/Downloads, reporting progress on updater.progress. */
	downloadRelease(url: string): Promise<void>;
}

const webFallback: Updater = {
	onProgress() {
		return () => {};
	},
	async openReleasePage() {},
	async currentVersion() {
		return "";
	},
	async checkRelease() {
		return {
			available: false,
			version: "",
			notes: "",
			current: "dev",
			assetName: "",
			url: "",
		};
	},
	async downloadRelease() {},
};

const native: Updater = {
	onProgress: (handler) =>
		bridge.listen(desktopEvents.updaterProgress, (p) => handler(p as number)),
	openReleasePage: () => bridge.invoke(command("Updater", "OpenReleasePage")),
	currentVersion: () =>
		bridge.invoke<string>(command("Updater", "CurrentVersion")),
	checkRelease: () =>
		bridge.invoke<ReleaseInfo>(command("Updater", "CheckRelease")),
	downloadRelease: (url) =>
		bridge.invoke(command("Updater", "DownloadRelease"), url),
};

/** Returns native updater inside the desktop host, web fallback otherwise. */
export function createUpdater(): Updater {
	return isDesktop() ? native : webFallback;
}
