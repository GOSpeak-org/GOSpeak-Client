import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MuteRecord } from "@/api/mute";

interface VirtualOptions {
	count: number;
	estimateSize: (index: number) => number;
	getScrollElement: () => unknown;
	getItemKey?: (index: number) => string | number;
}

const harness = vi.hoisted(() => ({
	options: null as VirtualOptions | null,
}));

// jsdom 没有布局高度，用可控假 virtualizer 只吐可视窗口内的 10 行。
vi.mock("@tanstack/react-virtual", () => ({
	useVirtualizer: (options: VirtualOptions) => {
		harness.options = options;
		const size = options.estimateSize(0);
		const visible = Math.min(options.count, 10);
		const items = Array.from({ length: visible }, (_, index) => ({
			index,
			key: options.getItemKey?.(index) ?? index,
			start: index * size,
			end: (index + 1) * size,
			size,
		}));
		return {
			getVirtualItems: () => items,
			getTotalSize: () => options.count * size,
			measureElement: () => {},
			scrollToIndex: () => {},
			scrollToOffset: () => {},
		};
	},
}));

import { ActiveMutesTable } from "./index";

function mute(i: number): MuteRecord {
	return {
		id: i + 1,
		uuid: `mute-${i}`,
		user_uuid: `u-${i}`,
		muter_uuid: "u-admin",
		duration: 3600,
		permanent: false,
		expires_at: null,
		reason: `原因${i}`,
		created_at: "2026-01-01T00:00:00.000Z",
		updated_at: "2026-01-01T00:00:00.000Z",
	};
}

afterEach(() => {
	cleanup();
	harness.options = null;
});

describe("用户管理 / 活跃禁言大列表", () => {
	it("按全量条数接虚拟滚动，只渲染可视窗口内的行", () => {
		const mutes = Array.from({ length: 200 }, (_, i) => mute(i));
		render(
			<ActiveMutesTable
				mutes={mutes}
				userMap={new Map()}
				cancellingId={null}
				onCancel={vi.fn()}
			/>,
		);

		expect(harness.options).not.toBeNull();
		expect(harness.options?.count).toBe(200);
		expect(harness.options?.estimateSize(0)).toBeGreaterThan(0);
		// 表头 1 + 数据 10 + 最多 2 条上下 padding 占位，远小于 200
		expect(screen.getAllByRole("row").length).toBeLessThanOrEqual(13);
		expect(screen.getByText("原因0")).toBeTruthy();
		expect(screen.queryByText("原因199")).toBeNull();
	});

	it("解除按钮仍按 user_uuid 回调，用户映射命中时显示用户名", () => {
		const onCancel = vi.fn();
		render(
			<ActiveMutesTable
				mutes={[mute(0), mute(1)]}
				userMap={new Map([["u-0", "张三"]])}
				cancellingId={null}
				onCancel={onCancel}
			/>,
		);

		expect(screen.getByText("张三")).toBeTruthy();
		expect(screen.getByText("#u-1")).toBeTruthy();
		const buttons = screen.getAllByRole("button", { name: "解除" });
		expect(buttons).toHaveLength(2);
		fireEvent.click(buttons[1]);
		expect(onCancel).toHaveBeenCalledWith("u-1");
	});
});
