import { beforeEach, describe, expect, it } from "vitest";
import {
	COLD_START_SNAPSHOT_KEY,
	SESSION_EXPIRES_KEY,
	USER_STORAGE_KEY,
	clearSessionCache,
} from "./sessionCache";

describe("clearSessionCache", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("clears the cached user, session expiry and cold-start snapshot", () => {
		localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({ id: 1 }));
		localStorage.setItem(SESSION_EXPIRES_KEY, "123456");
		localStorage.setItem(COLD_START_SNAPSHOT_KEY, "{}");

		clearSessionCache();

		expect(localStorage.getItem(USER_STORAGE_KEY)).toBeNull();
		expect(localStorage.getItem(SESSION_EXPIRES_KEY)).toBeNull();
		expect(localStorage.getItem(COLD_START_SNAPSHOT_KEY)).toBeNull();
	});

	it("is safe to call when there is nothing cached", () => {
		expect(() => clearSessionCache()).not.toThrow();
	});
});
