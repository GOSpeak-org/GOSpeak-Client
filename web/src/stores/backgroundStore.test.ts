import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getBackground: vi.fn(),
	putBackground: vi.fn(),
	deleteBackground: vi.fn(),
	compressImage: vi.fn(),
	toastActionError: vi.fn((_error: unknown, fallback: string) => fallback),
}));

vi.mock("@/utils/backgroundDb", () => ({
	getBackground: mocks.getBackground,
	putBackground: mocks.putBackground,
	deleteBackground: mocks.deleteBackground,
}));
vi.mock("@/utils/backgroundImage", () => ({
	compressImage: mocks.compressImage,
}));
vi.mock("@/utils/toast", () => ({
	toastActionError: mocks.toastActionError,
}));

import {
	activePreset,
	backgroundStore,
	createBackgroundStore,
	useBackgroundStore,
} from "./backgroundStore";

const imageBlob = new Blob(["image"], { type: "image/webp" });
const compressedBlob = new Blob(["compressed"], { type: "image/webp" });

let storedBlob: Blob | null = null;
let urlCounter = 0;

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

beforeEach(() => {
	urlCounter = 0;
	localStorage.clear();
	vi.stubGlobal("indexedDB", { open: vi.fn() });
	vi.clearAllMocks();
	storedBlob = null;
	mocks.getBackground.mockImplementation(async () => storedBlob);
	mocks.putBackground.mockImplementation(async (blob: Blob) => {
		storedBlob = blob;
	});
	mocks.deleteBackground.mockImplementation(async () => {
		storedBlob = null;
	});
	URL.createObjectURL = vi.fn(() => `blob:mock-${urlCounter++}`);
	URL.revokeObjectURL = vi.fn();
	document.documentElement.className = "";
	document.documentElement.style.cssText = "";
	document.body.style.backgroundImage = "";
	createBackgroundStore();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("backgroundStore", () => {
	it("init loads the shared image and applies glass variables", async () => {
		storedBlob = imageBlob;
		await backgroundStore.init();
		// 一次 IndexedDB 读取同时决定 hasImage 与要应用的 blob，不再重复读第二遍
		expect(mocks.getBackground).toHaveBeenCalledTimes(1);
		const state = useBackgroundStore.getState();
		expect(state.hasImage).toBe(true);
		expect(state.activeUrl).toBe("blob:mock-0");
		expect(document.documentElement.classList.contains("bg-custom")).toBe(true);
		expect(document.documentElement.style.getPropertyValue("--bg-blur")).toBe(
			"14px",
		);
		expect(
			document.documentElement.style.getPropertyValue("--bg-card-alpha"),
		).toBe("68%");
		expect(
			document.documentElement.style.getPropertyValue("--bg-muted-alpha"),
		).toBe("51%");
		expect(document.body.style.backgroundImage).toBe('url("blob:mock-0")');
	});

	it("init marks the feature unavailable when IndexedDB fails", async () => {
		mocks.getBackground.mockRejectedValue(new Error("boom"));
		await backgroundStore.init();
		expect(useBackgroundStore.getState().available).toBe(false);
		expect(document.documentElement.classList.contains("bg-custom")).toBe(
			false,
		);
	});

	it("setImage compresses, stores and refreshes", async () => {
		mocks.compressImage.mockResolvedValue(compressedBlob);
		const file = new File(["raw"], "bg.png", { type: "image/png" });
		await backgroundStore.setImage(file);
		expect(mocks.compressImage).toHaveBeenCalledWith(file);
		expect(storedBlob).toBe(compressedBlob);
		expect(useBackgroundStore.getState().hasImage).toBe(true);
		expect(useBackgroundStore.getState().activeUrl).toBe("blob:mock-0");
	});

	it("setImage rejects non-image files without storing", async () => {
		const file = new File(["x"], "notes.txt", { type: "text/plain" });
		await backgroundStore.setImage(file);
		expect(mocks.compressImage).not.toHaveBeenCalled();
		expect(mocks.toastActionError).toHaveBeenCalled();
		expect(storedBlob).toBeNull();
	});

	it("removeImage clears storage and DOM state", async () => {
		storedBlob = imageBlob;
		await backgroundStore.init();
		expect(useBackgroundStore.getState().activeUrl).not.toBeNull();
		await backgroundStore.removeImage();
		expect(useBackgroundStore.getState().hasImage).toBe(false);
		expect(useBackgroundStore.getState().activeUrl).toBeNull();
		expect(document.documentElement.classList.contains("bg-custom")).toBe(
			false,
		);
		expect(document.documentElement.style.getPropertyValue("--bg-blur")).toBe(
			"",
		);
		expect(document.body.style.backgroundImage).toBe("");
	});

	it("setGlass clamps, persists and updates the DOM variables", async () => {
		storedBlob = imageBlob;
		await backgroundStore.init();
		backgroundStore.setGlass({ strength: 150, opacity: -20 });
		expect(useBackgroundStore.getState().glass).toEqual({
			strength: 100,
			opacity: 0,
		});
		expect(
			JSON.parse(localStorage.getItem("background-glass") ?? "{}"),
		).toEqual({ strength: 100, opacity: 0 });
		expect(document.documentElement.style.getPropertyValue("--bg-blur")).toBe(
			"24px",
		);
		expect(
			document.documentElement.style.getPropertyValue("--bg-card-alpha"),
		).toBe("0%");
		expect(activePreset(useBackgroundStore.getState().glass)).toBe("custom");
	});

	it("applyPreset persists and restores both sliders", async () => {
		storedBlob = imageBlob;
		await backgroundStore.init();
		backgroundStore.applyPreset("immersive");
		expect(useBackgroundStore.getState().glass).toEqual({
			strength: 83,
			opacity: 40,
		});
		expect(
			JSON.parse(localStorage.getItem("background-glass") ?? "{}"),
		).toEqual({ strength: 83, opacity: 40 });
		expect(document.documentElement.style.getPropertyValue("--bg-blur")).toBe(
			"20px",
		);
	});

	it("does not revive a deleted image when a stale read resolves late", async () => {
		storedBlob = imageBlob;
		const stale = deferred<Blob | null>();
		// init 只有一次读取：挂起它，模拟慢盘
		mocks.getBackground.mockImplementationOnce(() => stale.promise);

		const init = backgroundStore.init();
		await vi.waitFor(() =>
			expect(mocks.getBackground).toHaveBeenCalledTimes(1),
		);

		await backgroundStore.removeImage();
		expect(useBackgroundStore.getState().activeUrl).toBeNull();
		expect(useBackgroundStore.getState().hasImage).toBe(false);

		// 删除之后，早先发出的读才带着旧 blob 返回：不得把背景贴回来
		stale.resolve(imageBlob);
		await init;

		expect(useBackgroundStore.getState().activeUrl).toBeNull();
		expect(useBackgroundStore.getState().hasImage).toBe(false);
		expect(document.documentElement.classList.contains("bg-custom")).toBe(
			false,
		);
		expect(document.body.style.backgroundImage).toBe("");
	});

	it("keeps the newest image when an older refresh resolves last", async () => {
		const stale = deferred<Blob | null>();
		const firstBlob = new Blob(["one"], { type: "image/webp" });
		const secondBlob = new Blob(["two"], { type: "image/webp" });
		mocks.compressImage
			.mockResolvedValueOnce(firstBlob)
			.mockResolvedValueOnce(secondBlob);
		mocks.getBackground
			.mockImplementationOnce(() => stale.promise)
			.mockImplementation(async () => storedBlob);

		const firstSet = backgroundStore.setImage(
			new File(["a"], "a.png", { type: "image/png" }),
		);
		await vi.waitFor(() =>
			expect(mocks.getBackground).toHaveBeenCalledTimes(1),
		);

		await backgroundStore.setImage(
			new File(["b"], "b.png", { type: "image/png" }),
		);
		expect(useBackgroundStore.getState().activeUrl).toBe("blob:mock-0");

		stale.resolve(firstBlob);
		await firstSet;

		// 旧响应的 blob 已被 token 作废：DOM 仍是新图
		expect(useBackgroundStore.getState().activeUrl).toBe("blob:mock-0");
		expect(document.body.style.backgroundImage).toBe('url("blob:mock-0")');
	});

	it("migrates a legacy tier preference into slider values", () => {
		localStorage.setItem("background-tier-light", "subtle");
		createBackgroundStore();
		expect(useBackgroundStore.getState().glass).toEqual({
			strength: 25,
			opacity: 85,
		});
	});
});
