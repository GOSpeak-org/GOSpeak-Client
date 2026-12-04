import { describe, expect, it } from "vitest";
import { createAppConfig } from "./appConfig";

// In a browser (no MyGo runtime) the capability must stay callable and inert:
// a tab has no tray to hide to and no app to quit.
describe("app config capability browser fallback", () => {
	it("reports asking, the only meaningful answer in a tab", async () => {
		expect(await createAppConfig().getCloseAction()).toBe("ask");
	});

	it("accepts a write without touching anything", async () => {
		await expect(
			createAppConfig().setCloseAction("tray"),
		).resolves.toBeUndefined();
		// The fallback is inert: reading back still reports the browser default.
		expect(await createAppConfig().getCloseAction()).toBe("ask");
	});
});
