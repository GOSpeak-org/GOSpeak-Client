import { bridge, command } from "../bridge";
import { inDesktop } from "../conditional";

/**
 * Cross-platform clipboard capability.
 *
 * - Desktop build / desktop host: routes to the host `Clipboard` binding so the
 *   WebView never shows its own clipboard permission prompt;
 * - Browser / mobile WebView: uses `navigator.clipboard` (no native mobile
 *   clipboard bridge yet).
 */
export interface Clipboard {
	/** Text from the OS/browser clipboard. Rejects if access is unavailable. */
	readText(): Promise<string>;
	/** Writes text to the OS/browser clipboard. Rejects on failure. */
	writeText(text: string): Promise<void>;
}

type WebClipboard = NonNullable<Navigator["clipboard"]>;

function requireWebClipboard(): WebClipboard {
	if (typeof navigator === "undefined") {
		throw new Error("[gospeak-desktop] navigator is unavailable (SSR/node)");
	}
	const api = navigator.clipboard;
	if (
		!api ||
		typeof api.readText !== "function" ||
		typeof api.writeText !== "function"
	) {
		throw new Error(
			"[gospeak-desktop] navigator.clipboard is unavailable (insecure context or unsupported browser)",
		);
	}
	return api;
}

/** Reports and rethrows, so callers see the original error instead of silence. */
function reportFailure(operation: string, error: unknown): never {
	console.warn(`[gospeak-desktop] clipboard.${operation} failed:`, error);
	throw error;
}

const web: Clipboard = {
	async readText() {
		try {
			return await requireWebClipboard().readText();
		} catch (error) {
			reportFailure("readText", error);
		}
	},
	async writeText(text) {
		try {
			await requireWebClipboard().writeText(text);
		} catch (error) {
			reportFailure("writeText", error);
		}
	},
};

// 命令名与 app/desktop/clipboard.go 的 mygo 绑定逐字一致。
const native: Clipboard = {
	readText: () => bridge.invoke<string>(command("Clipboard", "ReadText")),
	async writeText(text) {
		await bridge.invoke<unknown>(command("Clipboard", "WriteText"), text);
	},
};

/**
 * Returns the native clipboard inside a desktop build/host, Web API otherwise.
 * 桌面构建（DESKTOP_BUILD）优先走宿主绑定；Web 构建被桌面宿主打开时由
 * 运行期 isMyGo() 兜底。
 */
export function createClipboard(): Clipboard {
	return inDesktop() ? native : web;
}
