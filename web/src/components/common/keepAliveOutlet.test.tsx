import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const routerState = vi.hoisted(() => ({ pathname: "/a" }));

vi.mock("@tanstack/react-router", () => ({
	useLocation: () => ({ pathname: routerState.pathname }),
	Outlet: () => <div data-testid="outlet" />,
}));

import { KeepAliveOutlet, useKeepAlivePath } from "./keepAliveOutlet";

function PageA() {
	const [count, setCount] = useState(0);
	return (
		<button type="button" onClick={() => setCount((v) => v + 1)}>
			A:{count}
		</button>
	);
}

function PageB() {
	return <div>B</div>;
}

function PathReader() {
	return <div>path:{useKeepAlivePath()}</div>;
}

const pages: Record<string, ReactNode> = { "/a": <PageA />, "/b": <PageB /> };
const resolvePage = (path: string) => pages[path] ?? null;

/** 取某个页面所在的外壳（保活容器用 data-keep-alive 标记 pathname）。 */
function shellOf(text: string): HTMLElement {
	const shell = screen.getByText(text).closest("[data-keep-alive]");
	if (!(shell instanceof HTMLElement)) throw new Error("shell not found");
	return shell;
}

afterEach(() => {
	cleanup();
	routerState.pathname = "/a";
});

describe("KeepAliveOutlet", () => {
	it("首次进入只渲染当前页", () => {
		render(<KeepAliveOutlet resolvePage={resolvePage} />);
		expect(screen.getByText("A:0")).toBeTruthy();
		expect(screen.queryByText("B")).toBeNull();
		expect(screen.queryByTestId("outlet")).toBeNull();
	});

	it("切到另一页后旧页仍留在 DOM，只是被隐藏", () => {
		const { rerender } = render(<KeepAliveOutlet resolvePage={resolvePage} />);
		routerState.pathname = "/b";
		rerender(<KeepAliveOutlet resolvePage={resolvePage} />);

		expect(shellOf("B").style.visibility).toBe("visible");
		expect(shellOf("A:0").style.visibility).toBe("hidden");
		expect(shellOf("A:0").getAttribute("aria-hidden")).toBe("true");
	});

	it("切回后组件状态不丢（没有被重新挂载）", () => {
		const { rerender } = render(<KeepAliveOutlet resolvePage={resolvePage} />);
		fireEvent.click(screen.getByText("A:0"));
		expect(screen.getByText("A:1")).toBeTruthy();

		routerState.pathname = "/b";
		rerender(<KeepAliveOutlet resolvePage={resolvePage} />);
		routerState.pathname = "/a";
		rerender(<KeepAliveOutlet resolvePage={resolvePage} />);

		expect(screen.getByText("A:1")).toBeTruthy();
		expect(shellOf("A:1").style.visibility).toBe("visible");
	});

	it("非保活路由走 Outlet，已挂载的页面继续保持隐藏", () => {
		const { rerender } = render(<KeepAliveOutlet resolvePage={resolvePage} />);
		routerState.pathname = "/other";
		rerender(<KeepAliveOutlet resolvePage={resolvePage} />);

		expect(screen.getByTestId("outlet")).toBeTruthy();
		expect(shellOf("A:0").style.visibility).toBe("hidden");
	});

	it("从没进过保活页时直接用 Outlet，不额外套容器", () => {
		routerState.pathname = "/other";
		const { container } = render(<KeepAliveOutlet resolvePage={resolvePage} />);
		expect(screen.getByTestId("outlet")).toBeTruthy();
		expect(container.querySelector("[data-keep-alive]")).toBeNull();
	});

	it("动态 pathname 由解析器按需提供，各实例独立保活", () => {
		const resolve = (path: string) =>
			path.startsWith("/domains/") ? <PageA /> : null;
		routerState.pathname = "/domains/one";
		const { rerender } = render(<KeepAliveOutlet resolvePage={resolve} />);
		fireEvent.click(screen.getByText("A:0"));

		routerState.pathname = "/domains/two";
		rerender(<KeepAliveOutlet resolvePage={resolve} />);
		expect(screen.getByText("A:0")).toBeTruthy();

		routerState.pathname = "/domains/one";
		rerender(<KeepAliveOutlet resolvePage={resolve} />);
		expect(screen.getByText("A:1")).toBeTruthy();
		expect(shellOf("A:1").getAttribute("data-keep-alive")).toBe("/domains/one");
	});

	it("保活页读到自己的 pathname，不随全局 location 漂移", () => {
		const resolve = (path: string) =>
			path.startsWith("/domains/") ? <PathReader /> : null;
		routerState.pathname = "/domains/one";
		const { rerender } = render(<KeepAliveOutlet resolvePage={resolve} />);
		expect(screen.getByText("path:/domains/one")).toBeTruthy();

		routerState.pathname = "/domains/two";
		rerender(<KeepAliveOutlet resolvePage={resolve} />);
		expect(shellOf("path:/domains/one").style.visibility).toBe("hidden");
		expect(shellOf("path:/domains/two").style.visibility).toBe("visible");
	});
});
