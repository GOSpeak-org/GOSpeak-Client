import { describe, expect, it } from "vitest";
import {
	PLUGIN_IFRAME_SANDBOX,
	PLUGIN_MESSAGE_TYPES,
	PLUGIN_POST_TARGET_ORIGIN,
	SANDBOXED_IFRAME_ORIGIN,
	isAllowedPluginOrigin,
	isTrustedPluginMessage,
	resolvePluginEntrySrc,
} from "./-pluginIframe";

const HOST = "https://gospeak.example.com";

/** sandbox 无 allow-same-origin 的 iframe：contentWindow 是不透明源文档的窗口。 */
const makeIframe = () => {
	const contentWindow = { name: "plugin-frame" };
	return {
		iframe: { contentWindow } as unknown as HTMLIFrameElement,
		contentWindow: contentWindow as unknown as MessageEventSource,
	};
};

const message = (
	overrides: {
		origin?: string;
		source?: MessageEventSource | null;
		data?: unknown;
	} = {},
) => ({
	origin: SANDBOXED_IFRAME_ORIGIN,
	source: null as MessageEventSource | null,
	data: { type: "gospeak:ready" },
	...overrides,
});

describe("plugin iframe sandbox", () => {
	it("keeps the iframe sandboxed without allow-same-origin", () => {
		expect(PLUGIN_IFRAME_SANDBOX).toContain("allow-scripts");
		expect(PLUGIN_IFRAME_SANDBOX).not.toContain("allow-same-origin");
	});

	it("posts with a wildcard targetOrigin because the frame origin is opaque", () => {
		expect(PLUGIN_POST_TARGET_ORIGIN).toBe("*");
		expect(SANDBOXED_IFRAME_ORIGIN).toBe("null");
	});
});

describe("isTrustedPluginMessage", () => {
	it("accepts messages from the sandboxed frame whose origin serializes as null", () => {
		const { iframe, contentWindow } = makeIframe();
		for (const type of PLUGIN_MESSAGE_TYPES) {
			const event = message({ source: contentWindow, data: { type } });
			expect(isTrustedPluginMessage(event, iframe, HOST)).toBe(true);
		}
	});

	it("accepts the host origin too when the frame is not sandboxed opaquely", () => {
		const { iframe, contentWindow } = makeIframe();
		const event = message({
			origin: HOST,
			source: contentWindow,
			data: { type: "gospeak:browser-call" },
		});
		expect(isTrustedPluginMessage(event, iframe, HOST)).toBe(true);
	});

	it("rejects a foreign origin even for the same frame", () => {
		const { iframe, contentWindow } = makeIframe();
		const event = message({
			origin: "https://evil.example",
			source: contentWindow,
		});
		expect(isTrustedPluginMessage(event, iframe, HOST)).toBe(false);
	});

	it("rejects messages that do not come from our iframe window", () => {
		const { iframe } = makeIframe();
		expect(
			isTrustedPluginMessage(
				message({
					source: { name: "other-frame" } as unknown as MessageEventSource,
				}),
				iframe,
				HOST,
			),
		).toBe(false);
		expect(isTrustedPluginMessage(message(), null, HOST)).toBe(false);
	});

	it("rejects unknown message types and non-object payloads", () => {
		const { iframe, contentWindow } = makeIframe();
		expect(
			isTrustedPluginMessage(
				message({ source: contentWindow, data: { type: "gospeak:evil" } }),
				iframe,
				HOST,
			),
		).toBe(false);
		expect(
			isTrustedPluginMessage(
				message({ source: contentWindow, data: "gospeak:ready" }),
				iframe,
				HOST,
			),
		).toBe(false);
		expect(
			isTrustedPluginMessage(
				message({ source: contentWindow, data: null }),
				iframe,
				HOST,
			),
		).toBe(false);
	});
});

describe("isAllowedPluginOrigin", () => {
	it("allows the opaque sandbox origin and the host origin only", () => {
		expect(isAllowedPluginOrigin("null", HOST)).toBe(true);
		expect(isAllowedPluginOrigin(HOST, HOST)).toBe(true);
		expect(isAllowedPluginOrigin("https://evil.example", HOST)).toBe(false);
	});
});

describe("resolvePluginEntrySrc", () => {
	const fallback = "/plugins/demo/";

	it("keeps same-origin absolute paths", () => {
		expect(resolvePluginEntrySrc("/plugins/demo/home", fallback, HOST)).toBe(
			"/plugins/demo/home",
		);
	});

	it("keeps query strings and hashes", () => {
		expect(
			resolvePluginEntrySrc("/plugins/demo?tab=1#/deep", fallback, HOST),
		).toBe("/plugins/demo?tab=1#/deep");
	});

	it("rejects protocol-relative URLs such as //evil.com", () => {
		expect(resolvePluginEntrySrc("//evil.com/x", fallback, HOST)).toBe(
			fallback,
		);
		// 浏览器把反斜杠当作斜杠处理，同样的协议相对地址也要拒绝
		expect(resolvePluginEntrySrc("/\\evil.com/x", fallback, HOST)).toBe(
			fallback,
		);
	});

	it("rejects absolute cross-origin URLs and dangerous schemes", () => {
		expect(resolvePluginEntrySrc("https://evil.com/x", fallback, HOST)).toBe(
			fallback,
		);
		expect(resolvePluginEntrySrc("javascript:alert(1)", fallback, HOST)).toBe(
			fallback,
		);
		expect(
			resolvePluginEntrySrc("data:text/html,<script></script>", fallback, HOST),
		).toBe(fallback);
	});

	it("falls back for missing or empty entry urls", () => {
		expect(resolvePluginEntrySrc(undefined, fallback, HOST)).toBe(fallback);
		expect(resolvePluginEntrySrc("", fallback, HOST)).toBe(fallback);
		expect(resolvePluginEntrySrc("   ", fallback, HOST)).toBe(fallback);
	});
});
