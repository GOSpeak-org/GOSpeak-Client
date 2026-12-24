import type { RemoteVideoTrackLike } from "@gospeak/sfu-client/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScreenSharePlayer from "./ScreenSharePlayer";

function makeTrack(): RemoteVideoTrackLike {
	return { attach: vi.fn(), detach: vi.fn(() => []) };
}

const requestFullscreen = vi.fn(() => Promise.resolve());

beforeEach(() => {
	vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
	// jsdom 不实现全屏 API：补上能力才能验证「全屏挂在容器上」
	Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
		configurable: true,
		value: requestFullscreen,
	});
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	requestFullscreen.mockClear();
	Reflect.deleteProperty(HTMLElement.prototype, "requestFullscreen");
});

describe("ScreenSharePlayer / 自绘控件", () => {
	it("画面不带原生 controls，控件层含共享者标签与全屏按钮", () => {
		const { container } = render(
			<ScreenSharePlayer track={makeTrack()} label="Artem 正在共享屏幕" />,
		);

		expect(container.querySelector("video")?.hasAttribute("controls")).toBe(
			false,
		);
		expect(screen.getByText("Artem 正在共享屏幕")).toBeTruthy();
		expect(screen.getByRole("button", { name: "全屏观看" })).toBeTruthy();
	});

	it("传了 onExit 时控件层渲染退出按钮，点击触发退出（全屏时也在这一层）", () => {
		const onExit = vi.fn();
		render(
			<ScreenSharePlayer
				track={makeTrack()}
				label="共享中"
				onExit={onExit}
				exitLabel="退出共享"
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "退出共享" }));
		expect(onExit).toHaveBeenCalledTimes(1);
	});

	it("全屏请求发给播放器容器，而不是 video 本身", () => {
		const { container } = render(
			<ScreenSharePlayer track={makeTrack()} label="共享中" />,
		);

		fireEvent.click(screen.getByRole("button", { name: "全屏观看" }));

		const wrapper = container.firstElementChild as HTMLElement;
		expect(requestFullscreen).toHaveBeenCalledTimes(1);
		expect(requestFullscreen.mock.contexts[0]).toBe(wrapper);
	});
});
