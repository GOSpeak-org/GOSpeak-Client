import { bridge, command } from "../bridge";
import { isDesktop } from "../runtime";

/** Read whether GOSpeak launches on OS login. Changing it is done in OS settings. */
export interface AutoStart {
	isEnabled(): Promise<boolean>;
}

const webFallback: AutoStart = {
	async isEnabled() {
		return false;
	},
};

const native: AutoStart = {
	isEnabled: () => bridge.invoke<boolean>(command("AutoStart", "IsEnabled")),
};

/** Returns native auto-start control inside the desktop host, web fallback otherwise. */
export function createAutoStart(): AutoStart {
	return isDesktop() ? native : webFallback;
}
