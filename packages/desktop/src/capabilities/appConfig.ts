import { bridge, command } from "../bridge";
import { isDesktop } from "../runtime";

/**
 * What closing the main window does.
 *
 * - `ask` shows the close dialog (hide to tray, or quit) every time;
 * - `tray` hides the window and keeps the app running in the tray;
 * - `quit` ends the app.
 *
 * The choice is persisted by the host in `app-config.json` (see
 * app/desktop/app_config.go), which is the single source of truth: the dialog's
 * "don't ask again" checkbox and this settings control write the same value.
 */
export type CloseAction = "ask" | "tray" | "quit";

/** Desktop-wide preferences that belong to neither the server nor the overlay. */
export interface AppConfig {
	getCloseAction(): Promise<CloseAction>;
	/** Persists the choice; rejects for a value the host does not know. */
	setCloseAction(action: CloseAction): Promise<void>;
}

const webFallback: AppConfig = {
	async getCloseAction() {
		// A browser tab has no tray and no app to quit: the question never comes up.
		return "ask";
	},
	async setCloseAction() {},
};

const native: AppConfig = {
	async getCloseAction() {
		const action = await bridge.invoke<string>(
			command("AppConfig", "GetCloseAction"),
		);
		return action === "tray" || action === "quit" ? action : "ask";
	},
	setCloseAction: (action) =>
		bridge.invoke(command("AppConfig", "SetCloseAction"), action),
};

/** Returns the app-wide preferences inside the desktop host, inert fallbacks otherwise. */
export function createAppConfig(): AppConfig {
	return isDesktop() ? native : webFallback;
}
