import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDomainStore } from "@/stores/domainStore";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/socket/lifecycle", () => ({ connect: vi.fn() }));

import DiscoverHero from "./DiscoverHero";

afterEach(cleanup);

describe("DiscoverHero 移动端文案（M4）", () => {
	it("副标题使用平衡断行，搜索 placeholder 改为短文案", () => {
		useDomainStore.setState({ myDomainUUIDs: [], currentDomainUUID: null });
		render(<DiscoverHero value="" onChange={vi.fn()} onSubmit={vi.fn()} />);
		const subtitle = screen.getByText(
			"搜索公开语音域，或粘贴好友的邀请码即刻加入",
		);
		expect(subtitle.className).toContain("text-balance");
		expect(screen.getByPlaceholderText("搜索公开域或粘贴邀请码…")).toBeTruthy();
	});
});
