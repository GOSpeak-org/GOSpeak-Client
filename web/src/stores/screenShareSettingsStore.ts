import { create } from "zustand";
import {
	DEFAULT_SCREEN_SHARE_QUALITY,
	normalizeScreenShareQuality,
	type ScreenShareQuality,
} from "@gospeak/sfu-client";
import { createPersistedSlice, idbPersistStorage } from "./persist";

interface PersistedScreenShareSettings {
	quality?: unknown;
}

interface ScreenShareSettingsState {
	quality: ScreenShareQuality;
}

const STORAGE_KEY = "screenShareSettingsStore";

const initialState: ScreenShareSettingsState = {
	quality: DEFAULT_SCREEN_SHARE_QUALITY,
};

export const useScreenShareSettingsStore = create<ScreenShareSettingsState>(
	() => ({ ...initialState }),
);

const persisted = createPersistedSlice<ScreenShareSettingsState>({
	storage: idbPersistStorage,
	key: STORAGE_KEY,
	initial: initialState,
	sanitize: (raw) => {
		if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
			return undefined;
		}
		const saved = raw as PersistedScreenShareSettings;
		return { quality: normalizeScreenShareQuality(saved.quality) };
	},
	debounceMs: 200,
});

export const screenShareSettingsHydrated: Promise<void> = persisted.hydrated;

persisted.subscribePersist(useScreenShareSettingsStore);

const ScreenShareSettingsStore = {
	get state() {
		return useScreenShareSettingsStore.getState();
	},
	setQuality: (quality: ScreenShareQuality) => {
		useScreenShareSettingsStore.setState({
			quality: normalizeScreenShareQuality(quality),
		});
	},
};

export default ScreenShareSettingsStore;
