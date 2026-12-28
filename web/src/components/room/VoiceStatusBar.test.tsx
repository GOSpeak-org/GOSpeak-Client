import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	session: {
		phase: "ready",
		isJoined: true,
		isReconnecting: false,
		isLoading: false,
		phaseLabel: "",
		handleManualLeave: vi.fn(),
		sfuClient: {
			setScreenShareEnabled: vi.fn(),
			setScreenShareQuality: vi.fn(() => Promise.resolve()),
		},
	},
}));

vi.mock("./VoiceSessionProvider", () => ({
	useVoiceSessionContext: () => mocks.session,
}));
vi.mock("@/stores/socketStore", () => ({
	useSocketStore: (selector: (s: unknown) => unknown) =>
		selector({
			selectedRoomInfo: { name: "开黑一号房", domain_uuid: "dom-1" },
			currentRoom: "开黑一号房",
			rooms: [],
		}),
	socketStore: { currentDomainUUID: () => "dom-1" },
}));
vi.mock("@/stores/domainStore", () => ({
	useDomainStore: (selector: (s: unknown) => unknown) =>
		selector({ domainCache: {} }),
}));
vi.mock("@/stores/screenShareSettingsStore", () => ({
	default: { setQuality: vi.fn() },
	useScreenShareSettingsStore: (selector: (s: unknown) => unknown) =>
		selector({ quality: "1080p" }),
}));
vi.mock("@/stores/workspaceUiStore", () => ({
	useWorkspaceUiStore: (selector: (s: unknown) => unknown) =>
		selector({ requestVoiceView: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
	useRouter: () => ({ state: { location: { pathname: "/domain/dom-1" } } }),
	useNavigate: () => vi.fn(),
}));
vi.mock("./ScreenShareButton", () => ({
	default: () => <button type="button" aria-label="共享屏幕" />,
}));
vi.mock("@gospeak/components", () => ({
	Select: ({ children }: { children?: React.ReactNode }) => (
		<div>{children}</div>
	),
	SelectTrigger: ({ children }: { children?: React.ReactNode }) => (
		<button type="button" aria-label="共享画质">
			{children}
		</button>
	),
	SelectValue: () => null,
	SelectContent: () => null,
	SelectItem: () => null,
}));

import VoiceStatusBar from "./VoiceStatusBar";

afterEach(cleanup);

describe("VoiceStatusBar / 域房间页的共享与断开入口", () => {
	it("已连接时共享屏幕和断开连接仍显示在左下语音状态条里", () => {
		render(<VoiceStatusBar />);

		expect(screen.getByRole("button", { name: "共享屏幕" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "断开连接" })).toBeTruthy();
		expect(screen.getByText("语音已连接")).toBeTruthy();
	});
});
