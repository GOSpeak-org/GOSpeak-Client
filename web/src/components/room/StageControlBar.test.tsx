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

	it("舞台居中时胶囊随成员卡成组并吸底，避免单人时与卡片隔出大段空白", () => {
		const { container } = render(<StageControlBar side="center" />);

		const pill = container.firstElementChild as HTMLElement;
		expect(pill.className).toContain("sticky");
		expect(pill.className).toContain("bottom-2");
		expect(pill.className).not.toContain("absolute");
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

	it("胶囊容器用超椭圆连续曲率端头（K=2），仍保留 rounded-full 尺寸", () => {
		const { container } = render(<StageControlBar />);

		const pill = container.firstElementChild as HTMLElement;
		// jsdom 的 CSSOM 不认 corner-shape，会折叠成 corner: 简写；断言原始 style 属性即可
		expect(pill.getAttribute("style")).toContain("superellipse(2)");
		expect(pill.className).toContain("rounded-full");
	});
});
