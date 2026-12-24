import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import StageControlBar from "./StageControlBar";

const handleManualLeave = vi.fn(() => Promise.resolve());

// 胶囊只消费上下文的「离开」动作；共享按钮在无 sfuClient 时自我隐藏。
vi.mock("./VoiceSessionProvider", () => ({
	useVoiceSessionContext: () => ({ handleManualLeave }),
}));

afterEach(() => {
	handleManualLeave.mockClear();
	cleanup();
});

describe("StageControlBar / 悬浮控制胶囊", () => {
	it("只剩房间级动作：不再重复顶栏的成员列表开关", () => {
		render(<StageControlBar />);

		expect(screen.queryByRole("button", { name: "成员列表" })).toBeNull();
		expect(screen.getByRole("button", { name: "断开连接" })).toBeTruthy();
	});

	it("观看共享时贴右下渲染，避免与舞台底部切换条重叠", () => {
		const { container } = render(<StageControlBar side="right" />);

		const pill = container.firstElementChild as HTMLElement;
		expect(pill.className).toContain("right-3");
		expect(pill.className).not.toContain("-translate-x-1/2");
	});

	it("观看他人共享时胶囊里多一个音量入口", () => {
		render(
			<StageControlBar
				volumeTarget={{ identity: "artem", displayName: "Artem" }}
			/>,
		);

		expect(
			screen.getByRole("button", { name: "调整 Artem 的音量" }),
		).toBeTruthy();
	});

	it("没人共享时胶囊里没有音量入口", () => {
		render(<StageControlBar />);

		expect(screen.queryByRole("button", { name: /的音量/ })).toBeNull();
	});

	it("断开连接走语音会话的离开动作", () => {
		render(<StageControlBar />);

		fireEvent.click(screen.getByRole("button", { name: "断开连接" }));
		expect(handleManualLeave).toHaveBeenCalledTimes(1);
	});
});
