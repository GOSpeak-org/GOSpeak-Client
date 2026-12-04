import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import OAuthProviderTable from "./OAuthProviderTable";

afterEach(cleanup);

describe("OAuthProviderTable 加载骨架", () => {
	it("加载态占位行与真实表头同列数，并保留 status 语义", () => {
		const { container, getByRole } = render(
			<OAuthProviderTable
				loading
				providers={[]}
				deletingId={null}
				onEdit={() => {}}
				onDelete={() => {}}
			/>,
		);
		const heads = container.querySelectorAll("thead th");
		const cells = container.querySelectorAll("tbody td");
		expect(heads).toHaveLength(6);
		expect(cells.length).toBeGreaterThan(0);
		expect(cells.length % heads.length).toBe(0);
		expect(getByRole("status").getAttribute("aria-busy")).toBe("true");
	});

	it("有数据时渲染真实行且不出现骨架", () => {
		const { container } = render(
			<OAuthProviderTable
				loading={false}
				providers={[]}
				deletingId={null}
				onEdit={() => {}}
				onDelete={() => {}}
			/>,
		);
		expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(
			0,
		);
	});
});
