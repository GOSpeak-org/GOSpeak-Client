import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@gospeak/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@gospeak/platform")>()),
	onDeepLink: vi.fn(() => () => {}),
	getInitialDeepLink: vi.fn(async () => null),
	createDeepLink: vi.fn(() => ({
		onLink: () => () => {},
		initial: async () => null,
	})),
}));
vi.mock("@tanstack/react-router", () => ({
	useRouter: () => ({ navigate: vi.fn() }),
}));

import { bindDeepLinkSource, navigateByPath } from "./useDeepLinkNavigation";

function createSource() {
	let handler: ((path: string) => void) | null = null;
	let resolveInitial: (value: string | null) => void = () => {};
	const offLink = vi.fn();
	const initial = new Promise<string | null>((resolve) => {
		resolveInitial = resolve;
	});
	return {
		source: {
			onLink: (next: (path: string) => void) => {
				handler = next;
				return offLink;
			},
			initial: () => initial,
		},
		emitLink: (path: string) => handler?.(path),
		resolveInitial: (value: string | null) => resolveInitial(value),
		offLink,
	};
}

async function flush() {
	await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("bindDeepLinkSource", () => {
	it("navigates for runtime links and for the cold-start link", async () => {
		const { source, emitLink, resolveInitial } = createSource();
		const go = vi.fn();
		bindDeepLinkSource(source, go, vi.fn());

		emitLink("/invite/d/RUNTIME");
		expect(go).toHaveBeenCalledWith("/invite/d/RUNTIME");

		resolveInitial("/invite/d/COLDSTART");
		await flush();
		expect(go).toHaveBeenCalledWith("/invite/d/COLDSTART");
	});

	it("ignores a null cold-start link", async () => {
		const { source, resolveInitial } = createSource();
		const go = vi.fn();
		bindDeepLinkSource(source, go, vi.fn());

		resolveInitial(null);
		await flush();
		expect(go).not.toHaveBeenCalled();
	});

	it("stops navigating and unsubscribes once disposed", async () => {
		const { source, emitLink, resolveInitial, offLink } = createSource();
		const go = vi.fn();
		const dispose = bindDeepLinkSource(source, go, vi.fn());

		dispose();
		expect(offLink).toHaveBeenCalledTimes(1);

		// 卸载后才到达的运行期链接 / 冷启动链接：一律不得导航
		emitLink("/invite/d/LATE");
		resolveInitial("/invite/d/LATENT");
		await flush();
		expect(go).not.toHaveBeenCalled();
	});

	it("reports a failing initial() read to the error hook", async () => {
		const onError = vi.fn();
		const go = vi.fn();
		const error = new Error("bridge missing");
		bindDeepLinkSource(
			{
				onLink: () => () => {},
				initial: async () => {
					throw error;
				},
			},
			go,
			onError,
		);

		await flush();
		expect(onError).toHaveBeenCalledWith(error);
		expect(go).not.toHaveBeenCalled();
	});
});
describe("navigateByPath", () => {
	beforeEach(() => {
		window.history.replaceState({}, "", "/current");
	});

	it("navigates to a same-origin station path", () => {
		const router = { navigate: vi.fn() };

		navigateByPath(router, "/chat");

		expect(router.navigate).toHaveBeenCalledWith({ to: "/chat" });
	});

	it("ignores protocol-relative //host targets from the host", () => {
		const router = { navigate: vi.fn() };

		navigateByPath(router, "//evil.com");

		expect(router.navigate).not.toHaveBeenCalled();
	});

	it("ignores absolute external URLs from the host", () => {
		const router = { navigate: vi.fn() };

		navigateByPath(router, "https://evil.com/login");

		expect(router.navigate).not.toHaveBeenCalled();
	});

	it("keeps the existing no-op when the target is the current path", () => {
		window.history.replaceState({}, "", "/chat");
		const router = { navigate: vi.fn() };

		navigateByPath(router, "/chat");

		expect(router.navigate).not.toHaveBeenCalled();
	});

	it("ignores non-string targets", () => {
		const router = { navigate: vi.fn() };

		navigateByPath(router, undefined);
		navigateByPath(router, 42);
		navigateByPath(router, { to: "/chat" });

		expect(router.navigate).not.toHaveBeenCalled();
	});
});
