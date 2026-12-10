import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOnline, setTransportProbe } from "./connectivity";

function mockOnLine(value: boolean): void {
	vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);
}

beforeEach(() => {
	setTransportProbe(null);
});

afterEach(() => {
	vi.restoreAllMocks();
	setTransportProbe(null);
});

describe("isOnline", () => {
	it("follows the network interface when no transport is injected", () => {
		mockOnLine(true);
		expect(isOnline()).toBe(true);

		mockOnLine(false);
		expect(isOnline()).toBe(false);
	});

	it("reports offline when the signalling transport is down", () => {
		// 典型场景：WiFi 连上但没外网，navigator.onLine 仍然是 true
		mockOnLine(true);
		setTransportProbe(() => false);

		expect(isOnline()).toBe(false);
	});

	it("reports online when both layers agree", () => {
		mockOnLine(true);
		setTransportProbe(() => true);

		expect(isOnline()).toBe(true);
	});

	it("keeps the network interface as the hard gate", () => {
		mockOnLine(false);
		setTransportProbe(() => true);

		expect(isOnline()).toBe(false);
	});

	it("can revoke the injected probe", () => {
		mockOnLine(true);
		setTransportProbe(() => false);
		setTransportProbe(null);

		expect(isOnline()).toBe(true);
	});
});
