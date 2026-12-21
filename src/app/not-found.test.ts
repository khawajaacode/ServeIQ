import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: vi.fn() }));

const { default: NotFound, metadata } = await import("./not-found");

const collectText = (node: unknown): string[] => {
	if (typeof node === "string" || typeof node === "number") return [String(node)];
	if (Array.isArray(node)) return node.flatMap(collectText);
	if (!node || typeof node !== "object" || !("props" in node)) return [];
	return collectText((node as { props?: Record<string, unknown> }).props?.children);
};

const collectHrefs = (node: unknown): string[] => {
	if (Array.isArray(node)) return node.flatMap(collectHrefs);
	if (!node || typeof node !== "object" || !("props" in node)) return [];
	const props = (node as { props?: Record<string, unknown> }).props ?? {};
	return [...(typeof props.href === "string" ? [props.href] : []), ...collectHrefs(props.children)];
};

describe("not found page", () => {
	it("renders a branded 404 with recovery links", () => {
		const element = NotFound();
		const text = collectText(element).join(" ");

		expect(metadata.title).toBe("Page not found");
		expect(text).toContain("ServeIQ");
		expect(text).toContain("404");
		expect(collectHrefs(element)).toEqual(["/", "/scan"]);
	});
});
