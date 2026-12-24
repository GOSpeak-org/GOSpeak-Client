import type { RemoteVideoTrackLike } from "@gospeak/sfu-client/types";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ScreenShareStage from "./ScreenShareStage";

function makeTrack(): RemoteVideoTrackLike {
	return { attach: vi.fn(), detach: vi.fn(() => []) };
}

const active = {
	key: "remote:artem",
	isLocal: false,
	track: makeTrack(),
	displayName: "Artem",
};

const targets = [
	{ key: "remote:artem", identity: "artem", displayName: "Artem" },
	{ key: "remote:bob", identity: "bob", displayName: "Bob" },
];

beforeEach(() => {
	vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("ScreenShareStage / 观看共享时的排布", () => {
	it("成员列与共享画面同屏渲染，不再整块替换成员网格", () => {
		render(
			<ScreenShareStage
				active={active}
				targets={targets}
				pendingIdentity={null}
				onSwitch={vi.fn()}
				onExit={vi.fn()}
				rail={<div data-testid="member-rail">成员卡</div>}
			/>,
		);

		expect(screen.getByTestId("member-rail")).toBeTruthy();
		expect(screen.getByText("Artem 正在共享屏幕")).toBeTruthy();
	});

	it("退出按钮走 onExit", () => {
		const onExit = vi.fn();
		render(
			<ScreenShareStage
				active={active}
				targets={targets}
				pendingIdentity={null}
				onSwitch={vi.fn()}
				onExit={onExit}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "退出共享" }));
		expect(onExit).toHaveBeenCalledTimes(1);
	});

	it("多人共享时切换条可切到另一个共享", () => {
		const onSwitch = vi.fn();
		render(
			<ScreenShareStage
				active={active}
				targets={targets}
				pendingIdentity={null}
				onSwitch={onSwitch}
				onExit={vi.fn()}
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "切换到 Bob 的共享" }));
		expect(onSwitch).toHaveBeenCalledWith("bob", "remote:bob");
	});

	it("订阅中禁用整条切换，避免并发切换互相覆盖", () => {
		render(
			<ScreenShareStage
				active={active}
				targets={targets}
				pendingIdentity="bob"
				onSwitch={vi.fn()}
				onExit={vi.fn()}
			/>,
		);

		const switchers = screen.getAllByRole("button", { name: /切换到/ });
		expect(switchers).toHaveLength(2);
		for (const button of switchers) {
			expect((button as HTMLButtonElement).disabled).toBe(true);
		}
	});

	it("只有一路共享时不渲染切换条", () => {
		render(
			<ScreenShareStage
				active={active}
				targets={[targets[0]]}
				pendingIdentity={null}
				onSwitch={vi.fn()}
				onExit={vi.fn()}
			/>,
		);

		expect(screen.queryByRole("button", { name: /切换到/ })).toBeNull();
	});
});
